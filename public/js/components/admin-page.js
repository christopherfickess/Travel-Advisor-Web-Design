import { html, link, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { setAccountHint } from "../lib/account-hint.js";
import { callAccountVerified } from "../lib/confirm-identity.js";
import { tripDates } from "../lib/trip-plan.js";
import { AccountView } from "./account-view.js";
import { showSettings } from "./admin-settings.js";
import { showNewTrip, showPreview, showTrip } from "./admin-trip.js";

const TABS = [["requests", "Requests"], ["trips", "Trips"], ["settings", "Site settings"]];
const STATUS = { new: "New", planning: "Planning", closed: "Closed" };
const day = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-US", { dateStyle: "medium" });

// <gta-admin>
// The owner's page: trip requests, the trips they plan, and the site's settings.
// Which view shows is in the address after the #. The server checks who is
// asking every time (worker/admin/owner.js), so nothing here has to be secret.
export class AdminPage extends AccountView {
  static tag = "gta-admin";

  afterRender() {
    this.takeClaimLink();
    super.afterRender();
    window.addEventListener("hashchange", () => {
      this.takeClaimLink();
      this.load().catch((error) => this.say(error.message));
    });
    // Typing that isn't saved: the browser asks before the page closes, and a link inside it needs a second press.
    this.addEventListener("input", ({ target }) => (this.unsaved ||= Boolean(target.closest("[data-keep]"))));
    window.addEventListener("beforeunload", (event) => this.unsaved && event.preventDefault());
    this.addEventListener("click", (event) => {
      if (!this.unsaved || !event.target.closest('a[href^="#"]')) return;
      event.preventDefault();
      this.unsaved = false;
      this.say("You have changes that aren't saved. Save them first, or press the link again to leave without them.");
    });
  }

  // Moves the token out of the address, where the browser's history would keep it.
  takeClaimLink() {
    const [, token] = window.location.hash.match(/^#claim=([\w-]+)$/) || [];
    if (!token) return;
    this.claimToken = token;
    history.replaceState(null, "", window.location.pathname);
  }

  // Shows a view with the menu above it. tab is the menu entry it belongs to.
  showTab(tab, view, options) {
    this.unsaved = false;
    const waiting = { requests: this.data.requests.filter(({ status }) => status === "new").length, trips: this.data.trips.filter((trip) => trip.waiting).length };
    this.show(html`
      <nav class="admin-tabs" aria-label="Admin">
        ${TABS.map(([name, label]) => html`<a href="#${name}"${name === tab ? html` aria-current="page"` : ""}>${label}${waiting[name] ? html` <span class="admin-count">${waiting[name]}<span class="visually-hidden"> waiting</span></span>` : ""}</a>`)}
      </nav>
      ${view}
    `, options);
  }

  // Goes to another view of this page, and says what was done.
  async go(hash, message) {
    this.unsaved = false;
    history.replaceState(null, "", hash);
    await this.load();
    this.say(message);
  }

  get data() {
    return this.overview;
  }

  async load(options) {
    this.overview = await callAccount("/admin");
    if (this.overview.state !== "ok") return this.showClosed(this.overview);
    const [, name, id] = window.location.hash.match(/^#([a-z-]+)(?:=(\d+))?$/) || [];
    if (name === "trip" && id) return showTrip(this, id, options);
    if (name === "preview" && id) return showPreview(this, id);
    if (name === "new-trip") return showNewTrip(this, id);
    if (name === "trips") return this.showTrips(options);
    if (name === "settings") return showSettings(this, options);
    return this.showRequests(options);
  }

  closedPanel(title, text, action = "") {
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="closed-title">
        <h2 id="closed-title" tabindex="-1">${title}</h2>
        <p>${text}</p>
        ${action}
      </section>
    `, { focus: false });
  }

  showClosed({ state, name }) {
    if (state === "signed-out") {
      setAccountHint(null);
      const text = this.claimToken ? "Sign in with the account that asked for the link, and then open the link from the email again." : "This page is for the owner of the site.";
      return this.closedPanel("Sign in first", text, html`<a class="btn" href="${link("account/#sign-in")}">Go to sign in</a>`);
    }
    if (state === "needs-two-steps") {
      return this.closedPanel("One more step", "This page shows other people's details, so a password alone doesn't open it. Set up the authenticator app in your security settings, and then come back.", html`<a class="btn" href="${link("account/security/")}">Open security settings</a>`);
    }
    if (state === "not-owner") {
      return this.closedPanel("Only the owner can open this page", "You are signed in with another account.", html`<a class="btn" href="${link("account/")}">Your account</a>`);
    }
    if (this.claimToken) {
      this.closedPanel("Become the owner", `This makes the account "${name}" the owner of the site.`, html`<button class="btn" type="button" data-action="claim">Make me the owner</button>`);
      this.onClick("claim", async () => {
        const token = this.claimToken;
        await callAccountVerified("/admin/claim", { token });
        this.claimToken = null;
        await this.load();
      });
      return;
    }
    this.closedPanel(
      "This site has no owner yet",
      `If it is yours, we can send a link to the inbox that gets the contact form's messages. Opening that link makes the account "${name}" the owner.`,
      html`<button class="btn" type="button" data-action="ask">Email the link</button>`
    );
    this.onClick("ask", async () => {
      await callAccountVerified("/admin/claim/ask", {});
      this.say("The link is on its way to the site's inbox. Open it in this browser within one hour. Look in the spam folder too.");
    });
  }

  requestCard(request, index) {
    const place = request.destination || "Somewhere, not sure yet";
    const rows = [["When", request.dates], ["Who's going", request.travellers], ["Budget per person", request.budget], ["Pace", request.pace], ["Would like more of", request.interests], ["Call", request.callTime], ["Time zone", request.timeZone], ["Account", request.account]].filter(([, value]) => value);
    return html`
      <li class="portal-panel admin-card">
        <div class="admin-card-head">
          <h3>${request.name}: ${place}</h3>
          <span class="booking-status${request.status === "new" ? " is-waiting" : ""}">${STATUS[request.status]}</span>
        </div>
        <p class="security-when">Sent ${day(request.createdAt)} from ${request.email}</p>
        ${request.message ? html`<p class="trip-notes">${request.message}</p>` : ""}
        <dl class="account-details">${rows.map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>
        <div class="account-actions">
          <a class="btn btn-small" href="#new-trip=${request.id}">Plan this trip</a>
          <a class="btn btn-small btn-ghost" href="mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent("Your trip request")}">Reply by email</a>
          <button class="btn btn-small btn-ghost" type="button" data-action="mark-${index}">${request.status === "closed" ? "Reopen" : "Close"}<span class="visually-hidden"> the request from ${request.name}</span></button>
        </div>
        <details>
          <summary>Delete<span class="visually-hidden"> the request from ${request.name}</span></summary>
          <form data-form="delete-${index}">
            <p>This removes the request from the site for good. The email stays in your inbox.</p>
            <button class="btn btn-small btn-danger" type="submit">Delete request</button>
          </form>
        </details>
      </li>`;
  }

  showRequests(options) {
    const { requests } = this.overview;
    this.showTab("requests", html`
      <h2 class="admin-title" tabindex="-1">Trip requests</h2>
      <p class="account-hint">${requests.length ? "Everything sent with the contact form, newest first. Each one is deleted after 12 months." : "Nothing yet. What visitors send with the contact form shows up here from now on."}</p>
      <ul class="admin-list">${requests.map((request, index) => this.requestCard(request, index))}</ul>
    `, options);
    requests.forEach(({ id, status }, index) => {
      this.onClick(`mark-${index}`, async () => {
        await callAccount("/admin/requests/mark", { id, status: status === "closed" ? "new" : "closed" });
        await this.go("#requests", status === "closed" ? "Request reopened." : "Request closed. It is at the end of the list.");
      });
      this.onSubmit(`delete-${index}`, async () => {
        await callAccount("/admin/requests/delete", { id });
        await this.go("#requests", "Request deleted.");
      });
    });
  }

  showTrips(options) {
    const { trips } = this.overview;
    const places = resolve("destinations");
    this.showTab("trips", html`
      <div class="admin-card-head">
        <h2 class="admin-title" tabindex="-1">Trips</h2>
        <a class="btn btn-small" href="#new-trip">New trip</a>
      </div>
      ${trips.length ? "" : html`<p class="account-hint">No trips yet. Start one here, or from a request.</p>`}
      <ul class="admin-list">
        ${trips.map(
          (trip) => html`
            <li class="portal-panel admin-card">
              <div class="admin-card-head">
                <h3><a href="#trip=${trip.id}">${trip.title}</a></h3>
                <span class="booking-status${trip.shared ? "" : " is-waiting"}">${trip.shared ? "Shared" : "Draft"}</span>
              </div>
              <p class="security-when">${[trip.clientName || "No client yet", places[trip.guide]?.name, trip.startDate && `from ${tripDates(trip.startDate, 1)}`].filter(Boolean).join(" · ")}</p>
              ${trip.waiting ? html`<p class="security-what">New message from the client</p>` : ""}
            </li>`
        )}
      </ul>
    `, options);
  }
}
