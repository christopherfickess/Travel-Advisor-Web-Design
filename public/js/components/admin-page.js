import { html, link, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { tripDates } from "../lib/trip-plan.js";
import { AccountView } from "./account-view.js";
import { showClient, showClients, showSearch } from "./admin-clients.js";
import { showGuide, showGuides } from "./admin-guides.js";
import { showActivity, showCalendar, showOverview } from "./admin-overview.js";
import { replyMenu, showReplies, watchReplyMenu } from "./admin-replies.js";
import { showSettings } from "./admin-settings.js";
import { showNewTrip, showPreview, showTrip } from "./admin-trip.js";

const TABS = [
  ["overview", "Overview"], ["requests", "Requests"], ["trips", "Trips"], ["clients", "Clients"], ["calendar", "Calendar"], ["replies", "Replies"],
  ["guides", "Guides"], ["settings", "Site settings"], ["activity", "Activity"], ["search", "Search"],
];
const STATUS = { new: "New", planning: "Planning", closed: "Closed" };
const readAddress = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
};
const mailLink = (request, text) => `mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent("Your trip request")}${text ? `&body=${encodeURIComponent(text)}` : ""}`;
const day = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-US", { dateStyle: "medium" });

// <gta-admin>
// The admins' page. This file has the menu, the requests and the list of trips, and each other view has a file of its own.
// Which view shows is in the address after the #. The server checks who is
// asking every time (worker/admin/access.js), so nothing here has to be secret.
export class AdminPage extends AccountView {
  static tag = "gta-admin";

  afterRender() {
    super.afterRender();
    window.addEventListener("hashchange", () => this.load().catch((error) => this.say(error.message)));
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
    try {
      this.overview = await callAccount("/admin");
    } catch (error) {
      if (error.message !== "Not found.") throw error;
      return this.showClosed("signed-out");
    }
    if (this.overview.state !== "ok") return this.showClosed(this.overview.state);
    const [, name, value] = window.location.hash.match(/^#([a-z-]+)(?:=(.+))?$/) || [];
    const id = /^\d+$/.test(value) ? value : undefined;
    if (name === "trip" && id) return showTrip(this, id, options);
    if (name === "preview" && id) return showPreview(this, id);
    if (name === "new-trip") return showNewTrip(this, id);
    if (name === "requests") return this.showRequests(options);
    if (name === "trips") return this.showTrips(options);
    if (name === "clients") return showClients(this, options);
    if (name === "client" && value) return showClient(this, readAddress(value), options);
    if (name === "calendar") return showCalendar(this, value, options);
    if (name === "replies") return showReplies(this, options);
    if (name === "guides") return showGuides(this, options);
    if (name === "guide" && value) return showGuide(this, value, options);
    if (name === "settings") return showSettings(this, options);
    if (name === "activity") return showActivity(this, options);
    if (name === "search") return showSearch(this, options);
    return showOverview(this, options);
  }

  // Only an admin gets this page at all (worker/admin/access.js), so these are the two ways it can still be closed.
  showClosed(state) {
    const noSecondStep = state === "needs-two-steps";
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="closed-title">
        <h2 id="closed-title" tabindex="-1">${noSecondStep ? "One more step" : "You're signed out"}</h2>
        <p>${noSecondStep ? "This page shows other people's details, so a password alone doesn't open it. Set up the authenticator app in your security settings, and then come back." : "Sign in again to go on."}</p>
        <a class="btn" href="${link(noSecondStep ? "account/security/" : "account/#sign-in")}">${noSecondStep ? "Open security settings" : "Go to sign in"}</a>
      </section>
    `, { focus: false });
  }

  requestCard(request, index) {
    const place = request.destination || "Somewhere, not sure yet";
    const rows = [["When", request.dates], ["Who's going", request.travellers], ["Budget per person", request.budget], ["Pace", request.pace], ["Would like more of", request.interests], ["Call", request.callTime], ["Time zone", request.timeZone], ["Account", request.account]].filter(([, value]) => value);
    return html`
      <li class="portal-panel admin-card" data-request="${index}">
        <div class="admin-card-head">
          <h3>${request.name}: ${place}</h3>
          <span class="booking-status${request.status === "new" ? " is-waiting" : ""}">${STATUS[request.status]}</span>
        </div>
        <p class="security-when">Sent ${day(request.createdAt)} from ${request.email}</p>
        ${request.message ? html`<p class="trip-notes">${request.message}</p>` : ""}
        <dl class="account-details">${rows.map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>
        ${replyMenu(this.data)}
        <div class="account-actions">
          <a class="btn btn-small" href="#new-trip=${request.id}">Plan this trip</a>
          <a class="btn btn-small btn-ghost" data-mail href="${mailLink(request)}">Reply by email</a>
          <a class="btn btn-small btn-ghost" href="#client=${encodeURIComponent(request.email.toLowerCase())}">Client<span class="visually-hidden"> ${request.name}</span></a>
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
    requests.forEach((request, index) => {
      const { id, status } = request;
      const card = this.view.querySelector(`[data-request="${index}"]`);
      watchReplyMenu(card, this.data, request.name, (text) => (card.querySelector("[data-mail]").href = mailLink(request, text)));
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
    const { trips, templates } = this.overview;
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
      ${templates.length
        ? html`<section class="portal-panel admin-wide" aria-labelledby="templates-title">
            <h2 id="templates-title">Templates</h2>
            <p>Plans to start a new trip from. To change one, make a trip from it and save that as a template.</p>
            <ul class="admin-links">${templates.map(({ name, plan }, index) => html`<li><span>${name}, ${plan.days.length} ${plan.days.length === 1 ? "day" : "days"}</span><button class="btn btn-small btn-ghost" type="button" data-action="delete-template-${index}">Delete<span class="visually-hidden"> ${name}</span></button></li>`)}</ul>
          </section>`
        : ""}
    `, options);
    templates.forEach(({ id }, index) =>
      this.onClick(`delete-template-${index}`, async () => {
        await callAccount("/admin/templates/delete", { id });
        await this.go("#trips", "Template deleted.");
      }));
  }
}
