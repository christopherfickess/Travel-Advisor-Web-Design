import { html, link, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { ago, countdown, needsAnswer, stageOf } from "../lib/admin-data.js";
import { tripDates } from "../lib/trip-plan.js";
import { AccountView } from "./account-view.js";
import { showClient, showClients, showSearch } from "./admin-clients.js";
import { showGuide, showGuides } from "./admin-guides.js";
import { conversationView, replyForm, watchReplyForm } from "./admin-conversation.js";
import { showActivity, showCalendar, showOverview } from "./admin-overview.js";
import { counted, emptyState, filterBar, guidePhoto, icon, progress, watchFilters } from "./admin-parts.js";
import { replyMenu, showReplies, watchReplyMenu } from "./admin-replies.js";
import { showSettings } from "./admin-settings.js";
import { showNewTrip, showPreview, showTrip } from "./admin-trip.js";

const TABS = [
  ["overview", "Overview"], ["requests", "Requests"], ["trips", "Trips"], ["clients", "Clients"], ["calendar", "Calendar"], ["replies", "Replies"],
  ["guides", "Guides"], ["settings", "Settings"], ["activity", "Activity"], ["search", "Search"],
];
const STATUS = { new: "New", answered: "Answered", planning: "Planning", closed: "Closed" };
const readAddress = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
};
const mailLink = (request, text) => `mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent("Your trip request")}${text ? `&body=${encodeURIComponent(text)}` : ""}`;
const STAGES = [["draft", "Drafts"], ["planning", "No dates yet"], ["upcoming", "Coming up"], ["travelling", "Travelling"], ["past", "Past"]];
const START_WITH = 4; // guides offered while there are no trips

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
    const waiting = { requests: this.data.requests.filter(needsAnswer).length, trips: this.data.trips.filter((trip) => trip.waiting).length };
    this.show(html`
      <nav class="admin-tabs" aria-label="Admin">
        ${TABS.map(([name, label]) => html`<a href="#${name}"${name === tab ? html` aria-current="page"` : ""}>${icon(name)}<span>${label}</span>${waiting[name] ? html`<span class="admin-count">${waiting[name]}<span class="visually-hidden"> waiting</span></span>` : ""}</a>`)}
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
    if (name === "new-trip") return showNewTrip(this, { requestId: id });
    if (name === "new-trip-for" && value) return showNewTrip(this, { email: readAddress(value) });
    if (name === "new-trip-from" && value) return showNewTrip(this, { guide: value });
    if (name === "requests") return this.showRequests(options, value);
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
      <li class="portal-panel admin-card" id="request-${request.id}" tabindex="-1" data-request="${index}" data-kind="${request.status}">
        <div class="admin-card-head">
          <h3>${request.name}: ${place}</h3>
          <span class="booking-status${needsAnswer(request) ? " is-waiting" : ""}">${request.waiting ? "New reply" : STATUS[request.status]}</span>
        </div>
        <p class="security-when">Sent ${ago(request.createdAt)} from ${request.email}</p>
        ${request.message ? html`<p class="trip-notes">${request.message}</p>` : ""}
        <dl class="account-details">${rows.map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>
        ${conversationView(request)}
        ${this.data.canReply ? replyForm(request, this.data, index) : replyMenu(this.data)}
        <div class="account-actions">
          <a class="btn btn-small" href="#new-trip=${request.id}">Plan this trip</a>
          ${this.data.canReply ? "" : html`<a class="btn btn-small btn-ghost" data-mail href="${mailLink(request)}">Reply by email</a>`}
          ${needsAnswer(request) ? html`<button class="btn btn-small btn-ghost" type="button" data-action="answered-${index}">Mark as answered<span class="visually-hidden"> the request from ${request.name}</span></button>` : ""}
          <a class="btn btn-small btn-ghost" href="#client=${encodeURIComponent(request.email.toLowerCase())}">Client<span class="visually-hidden"> ${request.name}</span></a>
          <button class="btn btn-small btn-ghost" type="button" data-action="mark-${index}">${request.status === "closed" ? "Reopen" : "Close"}<span class="visually-hidden"> the request from ${request.name}</span></button>
        </div>
        <details>
          <summary>Delete<span class="visually-hidden"> the request from ${request.name}</span></summary>
          <form data-form="delete-${index}">
            <p>This removes the request and the emails under it from the site for good. What was emailed to you stays in your inbox.</p>
            <button class="btn btn-small btn-danger" type="submit">Delete request</button>
          </form>
        </details>
      </li>`;
  }

  // chosen is the id of the request to go to, if there is one.
  showRequests(options, chosen) {
    const { requests } = this.overview;
    this.showTab("requests", html`
      <h2 class="admin-title" tabindex="-1">Trip requests</h2>
      <p class="account-hint">Everything sent with the contact form, newest first. Each one is deleted after 12 months.${this.data.canReply ? "" : " To answer from this page, finish “Replies from the admin page” in the repository's README."}</p>
      ${requests.length ? "" : emptyState({
        icon: "requests",
        title: "No requests yet",
        text: "When someone fills in the contact form, you get an email and the request shows up here. From it you can answer, or start their trip with everything they told you filled in.",
        actions: html`<a class="btn btn-small" href="${link("contact/")}">See the contact form</a><a class="btn btn-small btn-ghost" href="#replies">Prepare your answers</a>`,
      })}
      ${filterBar(Object.entries(STATUS), requests.map(({ status }) => status))}
      <ul class="admin-list">${requests.map((request, index) => this.requestCard(request, index))}</ul>
    `, options);
    watchFilters(this.view);
    requests.forEach((request, index) => {
      const { id, status } = request;
      const card = this.view.querySelector(`[data-request="${index}"]`);
      if (this.data.canReply) watchReplyForm(this, request, this.data, index, { path: "requests", done: () => this.go("#requests", `Sent to ${request.name}.`) });
      else watchReplyMenu(card, this.data, request.name, (text) => (card.querySelector("[data-mail]").href = mailLink(request, text)));
      this.onClick(`answered-${index}`, async () => {
        await callAccount("/admin/requests/mark", { id, status: status === "new" ? "answered" : status });
        await this.go("#requests", "Marked as answered.");
      });
      this.onClick(`mark-${index}`, async () => {
        await callAccount("/admin/requests/mark", { id, status: status === "closed" ? "new" : "closed" });
        await this.go("#requests", status === "closed" ? "Request reopened." : "Request closed. It is at the end of the list.");
      });
      this.onSubmit(`delete-${index}`, async () => {
        await callAccount("/admin/requests/delete", { id });
        await this.go("#requests", "Request deleted.");
      });
    });
    if (chosen) this.view.querySelector(`#request-${CSS.escape(chosen)}`)?.focus();
  }

  showTrips(options) {
    const { trips, templates } = this.overview;
    const places = resolve("destinations");
    this.showTab("trips", html`
      <div class="admin-card-head">
        <h2 class="admin-title" tabindex="-1">Trips</h2>
        <a class="btn btn-small" href="#new-trip">New trip</a>
      </div>
      ${trips.length ? "" : html`
        ${emptyState({ icon: "trips", title: "No trips yet", text: "A trip holds the plan for each day, the bookings and a to-do list. You write it as a draft, and share it with the client when it is ready.", actions: html`<a class="btn btn-small" href="#new-trip">Start with an empty trip</a>` })}
        <h3 class="admin-subtitle">Or start from a guide's sample plan</h3>
        <ul class="admin-guides">${resolve("destinationOrder").slice(0, START_WITH).map((slug) => html`<li><a href="#new-trip-from=${slug}">${guidePhoto(slug, "admin-guide-photo")}<strong>${places[slug].name}</strong></a><span>${places[slug].itinerary.title}</span></li>`)}</ul>`}
      ${filterBar(STAGES, trips.map((trip) => stageOf(trip)))}
      <ul class="admin-list">
        ${trips.map(
          (trip) => html`
            <li class="portal-panel admin-card admin-trip" data-kind="${stageOf(trip)}">
              ${guidePhoto(trip.guide)}
              <div>
                <div class="admin-card-head">
                  <h3><a href="#trip=${trip.id}">${trip.title}</a></h3>
                  <span class="booking-status${trip.shared ? "" : " is-waiting"}">${trip.shared ? "Shared" : "Draft"}</span>
                </div>
                <p class="security-when">${[trip.clientName || "No client yet", trip.startDate ? tripDates(trip.startDate, trip.days) : "No dates yet", trip.days && counted(trip.days, "day")].filter(Boolean).join(" · ")}</p>
                ${trip.startDate ? html`<p class="admin-countdown">${countdown(trip)}</p>` : ""}
                ${trip.waiting ? html`<p class="security-what">New message from the client</p>` : ""}
                ${progress("Bookings confirmed", trip.bookings - trip.openBookings, trip.bookings)}
                ${progress("To-dos ticked by the client", trip.tasksDone, trip.tasks)}
              </div>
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
    watchFilters(this.view);
    templates.forEach(({ id }, index) =>
      this.onClick(`delete-template-${index}`, async () => {
        await callAccount("/admin/templates/delete", { id });
        await this.go("#trips", "Template deleted.");
      }));
  }
}
