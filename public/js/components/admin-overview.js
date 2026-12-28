// The admin page's first screen, the calendar and the list of what admins did.
import { html, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { addDays, ago, clientsOf, countdown, dayInWords, eventsOf, needsAnswer, needsYou, stageOf, today } from "../lib/admin-data.js";
import { counted, emptyState, filterBar, guidePhoto, icon, tiles, watchFilters } from "./admin-parts.js";

// What makes the page useful, until it has been done once.
const firstSteps = ({ replies, trips, templates, reminders }) => [
  [replies.length, "Add a saved reply", "Ready-made ones are a tap away.", "#replies"],
  [trips.length, "Plan your first trip", "Start from a guide's sample plan and change it.", "#new-trip"],
  [trips.some(({ shared }) => shared), "Share a trip with its client", "They see it in their account and can write to you.", "#trips"],
  [templates.length, "Save a trip as a template", "The next one like it is done in minutes.", "#trips"],
  [reminders.length, "Write yourself a reminder", "It shows up here and on the calendar.", "#reminders"],
];

export function showOverview(page, options) {
  const { data } = page;
  const { requests, trips, reminders, latest } = data;
  const groups = needsYou(data);
  const steps = firstSteps(data);
  const next = trips.filter((trip) => trip.startDate > today()).sort((one, other) => (one.startDate < other.startDate ? -1 : 1)).slice(0, 3);
  page.showTab("overview", html`
    <h2 class="admin-title" tabindex="-1">Overview</h2>
    <p class="account-hint">${dayInWords(today(), { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</p>
    ${tiles([
      [requests.filter(needsAnswer).length, "requests to answer", "#requests"],
      [trips.filter(({ waiting }) => waiting).length, "messages to answer", "#trips"],
      [trips.filter((trip) => ["upcoming", "travelling"].includes(stageOf(trip))).length, "trips ahead or away", "#trips"],
      [clientsOf(data).length, "clients", "#clients"],
    ])}
    <div class="account-actions admin-shortcuts">
      <a class="btn btn-small" href="#new-trip">New trip</a>
      <a class="btn btn-small btn-ghost" href="#search">Find someone</a>
      <a class="btn btn-small btn-ghost" href="#calendar">See the month</a>
    </div>
    <div class="admin-groups">
      ${groups.length
        ? groups.map(({ title, items }, index) => html`
          <section class="portal-panel" aria-labelledby="group-${index}">
            <h3 id="group-${index}">${title} <span class="admin-count">${items.length}</span></h3>
            <ul class="admin-links">${items.map(({ text, note, hash }) => html`<li><a href="${hash}">${text}</a>${note ? html`<span>${note}</span>` : ""}</li>`)}</ul>
          </section>`)
        : html`<section class="portal-panel admin-calm">${icon("done")}<div><h3>All caught up</h3><p>New requests, messages and trips about to start show up here.</p></div></section>`}
      ${steps.every(([done]) => done) ? "" : html`
        <section class="portal-panel" aria-labelledby="steps-title">
          <h3 id="steps-title">First steps <span class="admin-count">${steps.filter(([done]) => done).length} of ${steps.length}</span></h3>
          <ul class="admin-steps">${steps.map(([done, title, text, hash]) => html`<li class="${done ? "is-done" : ""}"><span class="admin-step-mark">${done ? icon("done") : ""}</span><div>${done ? html`<span>${title}<span class="visually-hidden">, done</span></span>` : html`<a href="${hash}">${title}</a><p>${text}</p>`}</div></li>`)}</ul>
        </section>`}
      <section class="portal-panel" aria-labelledby="reminders-title">
        <h3 id="reminders-title" tabindex="-1">Reminders</h3>
        ${reminders.length
          ? html`<ul class="admin-links admin-reminders">${reminders.map(({ id, text, day, trip, title, done }, index) => html`
              <li class="${done ? "is-done" : ""}">
                <label class="account-check"><input type="checkbox" data-tick="${id}"${done ? html` checked` : ""} /><span>${text}</span></label>
                <span>${[day && dayInWords(day)].filter(Boolean).join("")}${trip ? html` <a href="#trip=${trip}">${title}</a>` : ""}</span>
                <button class="link-button" type="button" data-action="delete-reminder-${index}">Delete<span class="visually-hidden"> ${text}</span></button>
              </li>`)}</ul>`
          : html`<p>Nothing to remember yet. Every admin sees the same list.</p>`}
        <form data-form="reminder" data-keep>
          <label class="field"><span>Remind me to</span><input name="text" required maxlength="200" autocomplete="off" placeholder="Check the hotel's cancellation date" /></label>
          <div class="field-row">
            <label class="field"><span>Day (optional)</span><input type="date" name="day" /></label>
            <label class="field"><span>Trip (optional)</span><select name="trip"><option value="">None</option>${trips.map(({ id, title }) => html`<option value="${id}">${title}</option>`)}</select></label>
          </div>
          <p class="account-hint">Pick the trip when it is about a client, so the reminder is deleted together with the trip.</p>
          <button class="btn btn-small" type="submit">Add reminder</button>
        </form>
      </section>
      ${next.length ? html`
        <section class="portal-panel" aria-labelledby="next-title">
          <h3 id="next-title">Next departures</h3>
          <ul class="admin-departures">${next.map((trip) => html`<li>${guidePhoto(trip.guide)}<div><a href="#trip=${trip.id}">${trip.title}</a><p>${[trip.clientName, countdown(trip)].filter(Boolean).join(" · ")}</p></div></li>`)}</ul>
        </section>` : ""}
      ${latest.length ? html`
        <section class="portal-panel" aria-labelledby="latest-title">
          <h3 id="latest-title">Latest changes</h3>
          <ul class="admin-links">${latest.map((entry) => html`<li><span>${whatWasDone(entry)}</span><span>${whoDid(entry)}, ${ago(entry.createdAt)}</span></li>`)}</ul>
          <p><a href="#activity">All activity</a></p>
        </section>` : ""}
    </div>
  `, options);

  page.onSubmit("reminder", async ({ text, day, trip }) => {
    await callAccount("/admin/reminders/add", { text: text.value, day: day.value, trip: trip.value });
    await page.go("#overview", "Reminder added.");
  });
  reminders.forEach(({ id }, index) =>
    page.onClick(`delete-reminder-${index}`, async () => {
      await callAccount("/admin/reminders/delete", { id });
      await page.go("#overview", "Reminder deleted.");
    }));
  for (const box of page.view.querySelectorAll("[data-tick]")) {
    box.addEventListener("change", async () => {
      box.disabled = true;
      try {
        await callAccount("/admin/reminders/tick", { id: Number(box.dataset.tick), done: box.checked });
        box.closest("li").classList.toggle("is-done", box.checked);
        page.say(box.checked ? "Done." : "Back on the list.");
      } catch (error) {
        box.checked = !box.checked;
        page.say(error.message);
      }
      box.disabled = false;
    });
  }
  if (window.location.hash === "#reminders") page.view.querySelector("[data-form=reminder] input").focus();
}

const KINDS = [["leave", "Trip starts"], ["away", "Away"], ["return", "Trip ends"], ["call", "Call"], ["reminder", "Reminder"]];

// month is "2027-06".
export function showCalendar(page, month, options) {
  const now = today();
  const shown = /^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? "") ? month : now.slice(0, 7);
  const first = `${shown}-01`;
  const next = addDays(first, 31).slice(0, 7);
  const length = Number(addDays(`${next}-01`, -1).slice(8));
  const inMonth = eventsOf(page.data, { between: true }).filter(({ day }) => day.startsWith(shown));
  const coming = eventsOf(page.data).filter(({ day }) => day >= now).slice(0, 6);
  const days = Array.from({ length }, (_, index) => addDays(first, index));
  const monthLink = (day) => `#calendar=${day.slice(0, 7)}`;
  page.showTab("calendar", html`
    <div class="admin-card-head is-wide">
      <h2 class="admin-title" tabindex="-1">${dayInWords(first, { month: "long", year: "numeric" })}</h2>
      <div class="account-actions">
        <a class="btn btn-small btn-ghost" href="${monthLink(addDays(first, -1))}">Earlier<span class="visually-hidden"> month</span></a>
        ${shown === now.slice(0, 7) ? "" : html`<a class="btn btn-small btn-ghost" href="${monthLink(now)}">This month</a>`}
        <a class="btn btn-small btn-ghost" href="#calendar=${next}">Later<span class="visually-hidden"> month</span></a>
      </div>
    </div>
    <ul class="calendar-key">${KINDS.map(([kind, label]) => html`<li class="is-${kind}">${label}</li>`)}</ul>
    ${inMonth.length ? "" : html`<p class="account-hint calendar-none">Nothing in this month.</p>`}
    <ol class="calendar starts-${new Date(`${first}T00:00:00Z`).getUTCDay()}">
      ${days.map((day) => {
        const here = inMonth.filter((event) => event.day === day);
        const onlyAway = here.every(({ kind }) => kind === "away");
        return html`<li class="${onlyAway ? "is-empty" : ""}${day === now ? " is-today" : ""}">
          <time datetime="${day}"><span class="calendar-weekday">${dayInWords(day, { weekday: "short" })} </span>${Number(day.slice(8))}${day === now ? html`<span class="visually-hidden">, today</span>` : ""}</time>
          ${here.map(({ kind, text, hash }) => html`<a class="calendar-event is-${kind}" href="${hash}">${text}</a>`)}
        </li>`;
      })}
    </ol>
    <div class="admin-groups">
      <section class="portal-panel" aria-labelledby="coming-title">
        <h3 id="coming-title">Coming up</h3>
        ${coming.length
          ? html`<ul class="admin-links">${coming.map(({ day, text, hash }) => html`<li><a href="${hash}">${text}</a><span>${dayInWords(day)}</span></li>`)}</ul>`
          : html`<p>Nothing is planned from today on. Trips with a first day, calls people ask for, and reminders with a day show up by themselves.</p>`}
        <div class="account-actions">
          <a class="btn btn-small" href="#reminders">Add a reminder</a>
          <a class="btn btn-small btn-ghost" href="#new-trip">New trip</a>
        </div>
      </section>
    </div>
  `, options);
}

const DONE = {
  "request-new": "Reopened the request from", "request-answered": "Answered the request from", "request-planning": "Started planning for", "request-closed": "Closed the request from", "request-replied": "Replied to", "request-deleted": "Deleted a request",
  "trip-created": "Created the trip", "trip-changed": "Changed the trip", "trip-shared": "Shared the trip", "trip-unshared": "Stopped sharing the trip", "trip-message": "Sent a message about the trip", "trip-deleted": "Deleted a trip",
  "notes-changed": "Changed the notes on a client", "template-saved": "Saved a trip template", "template-deleted": "Deleted a trip template", "reply-saved": "Saved a reply", "reply-deleted": "Deleted a saved reply",
  "reminder-added": "Added a reminder", "reminder-done": "Finished a reminder", "reminder-reopened": "Reopened a reminder", "reminder-deleted": "Deleted a reminder",
  "guide-changed": "Changed the guide to", "guide-dropped": "Dropped the changes to the guide to", "settings-changed": "Changed the site settings", "list-downloaded": "Downloaded a spreadsheet",
  "admin-added": "An admin was added on GitHub", "admin-removed": "An admin was removed on GitHub",
};
// The first word of an action, and the tab it belongs to.
const AREAS = { request: "requests", trip: "trips", template: "trips", notes: "clients", list: "clients", reminder: "calendar", reply: "replies", guide: "guides", settings: "settings", admin: "settings" };
const AREA_NAMES = [["requests", "Requests"], ["trips", "Trips"], ["clients", "Clients"], ["calendar", "Reminders"], ["replies", "Replies"], ["guides", "Guides"], ["settings", "Site and admins"]];
const areaOf = ({ action }) => AREAS[action.split("-")[0]] ?? "settings";
const whoDid = ({ who, action }) => who ?? (action.startsWith("admin-") ? "GitHub" : "A deleted account");

function whatWasDone({ action, subject, title }) {
  const words = DONE[action] ?? action;
  const place = action.startsWith("guide-") && resolve("destinations")[subject];
  if (place) return html`${words} <a href="#guide=${subject}">${place.name}</a>`;
  if (action.endsWith("-deleted") || !/^(trip|request)-/.test(action)) return words;
  if (!title) return `${words} (deleted since)`;
  return action.startsWith("trip-") ? html`${words} <a href="#trip=${subject}">${title}</a>` : `${words} ${title}`;
}

export async function showActivity(page, options) {
  const { activity } = await callAccount("/admin/activity");
  const time = (seconds) => new Date(seconds * 1000).toLocaleTimeString("en-US", { timeStyle: "short" });
  const byDay = Map.groupBy(activity, ({ createdAt }) => today(new Date(createdAt * 1000)));
  const heading = (day) => (day === today() ? "Today" : day === addDays(today(), -1) ? "Yesterday" : dayInWords(day, { weekday: "long", month: "long", day: "numeric", year: "numeric" }));
  page.showTab("activity", html`
    <h2 class="admin-title" tabindex="-1">Activity</h2>
    <p class="account-hint">What admins changed, newest first. It is kept for 12 months, and the newest 300 show here.</p>
    ${activity.length ? "" : emptyState({ icon: "activity", title: "Nothing has changed yet", text: "Every change an admin makes is listed here, with who did it and when." })}
    ${filterBar(AREA_NAMES, activity.map(areaOf))}
    ${[...byDay].map(([day, entries]) => html`
      <section class="admin-day" data-kind-group aria-label="${heading(day)}">
        <h3>${heading(day)}</h3>
        <ul class="admin-log">${entries.map((entry) => html`<li data-kind="${areaOf(entry)}">${icon(areaOf(entry))}<div><span>${whatWasDone(entry)}</span><p class="security-when">${whoDid(entry)}, ${time(entry.createdAt)}</p></div></li>`)}</ul>
      </section>`)}
    ${activity.length ? html`<p class="account-hint">${counted(activity.length, "change")} in the list.</p>` : ""}
  `, options);
  watchFilters(page.view);
}
