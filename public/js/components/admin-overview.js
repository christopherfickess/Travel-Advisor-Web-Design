// The admin page's first screen, the calendar and the list of what admins did.
import { html, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { addDays, dayInWords, eventsOf, needsYou, today } from "../lib/admin-data.js";

export function showOverview(page, options) {
  const groups = needsYou(page.data);
  page.showTab("overview", html`
    <h2 class="admin-title" tabindex="-1">Overview</h2>
    <p class="account-hint">${groups.length ? "What needs you now, and who is about to travel." : "Nothing needs you right now. New requests, messages and upcoming trips show up here."}</p>
    <div class="admin-groups">
      ${groups.map(({ title, items }, index) => html`
        <section class="portal-panel" aria-labelledby="group-${index}">
          <h3 id="group-${index}">${title} <span class="admin-count">${items.length}</span></h3>
          <ul class="admin-links">${items.map(({ text, note, hash }) => html`<li><a href="${hash}">${text}</a>${note ? html`<span>${note}</span>` : ""}</li>`)}</ul>
        </section>`)}
    </div>
  `, options);
}

// month is "2027-06".
export function showCalendar(page, month, options) {
  const now = today();
  const shown = /^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? "") ? month : now.slice(0, 7);
  const first = `${shown}-01`;
  const next = addDays(first, 31).slice(0, 7);
  const length = Number(addDays(`${next}-01`, -1).slice(8));
  const events = eventsOf(page.data);
  const inMonth = events.filter(({ day }) => day.startsWith(shown));
  const days = Array.from({ length }, (_, index) => addDays(first, index));
  page.showTab("calendar", html`
    <div class="admin-card-head">
      <h2 class="admin-title" tabindex="-1">${dayInWords(first, { month: "long", year: "numeric" })}</h2>
      <div class="account-actions">
        <a class="btn btn-small btn-ghost" href="#calendar=${addDays(first, -1).slice(0, 7)}">Earlier<span class="visually-hidden"> month</span></a>
        <a class="btn btn-small btn-ghost" href="#calendar=${next}">Later<span class="visually-hidden"> month</span></a>
      </div>
    </div>
    <p class="account-hint">${inMonth.length ? "The days people asked for a call, and when trips start and end." : "Nothing this month. Calls people ask for and trips with a first day show up here."}</p>
    <ol class="calendar starts-${new Date(`${first}T00:00:00Z`).getUTCDay()}">
      ${days.map((day) => {
        const here = inMonth.filter((event) => event.day === day);
        return html`<li class="${here.length ? "" : "is-empty"}${day === now ? " is-today" : ""}">
          <time datetime="${day}"><span class="calendar-weekday">${dayInWords(day, { weekday: "short" })} </span>${Number(day.slice(8))}${day === now ? html`<span class="visually-hidden">, today</span>` : ""}</time>
          ${here.map(({ kind, text, hash }) => html`<a class="calendar-event is-${kind}" href="${hash}">${text}</a>`)}
        </li>`;
      })}
    </ol>
  `, options);
}

const DONE = {
  "request-new": "Reopened the request from", "request-planning": "Started planning for", "request-closed": "Closed the request from", "request-deleted": "Deleted a request",
  "trip-created": "Created the trip", "trip-changed": "Changed the trip", "trip-shared": "Shared the trip", "trip-unshared": "Stopped sharing the trip", "trip-message": "Sent a message about the trip", "trip-deleted": "Deleted a trip",
  "notes-changed": "Changed the notes on a client", "template-saved": "Saved a trip template", "template-deleted": "Deleted a trip template", "reply-saved": "Saved a reply", "reply-deleted": "Deleted a saved reply",
  "guide-changed": "Changed the guide to", "guide-dropped": "Dropped the changes to the guide to", "settings-changed": "Changed the site settings", "list-downloaded": "Downloaded a spreadsheet",
  "admin-added": "An admin was added on GitHub", "admin-removed": "An admin was removed on GitHub",
};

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
  const when = (seconds) => new Date(seconds * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  page.showTab("activity", html`
    <h2 class="admin-title" tabindex="-1">Activity</h2>
    <p class="account-hint">${activity.length ? "What admins changed, newest first. It is kept for 12 months, and the newest 300 show here." : "Nothing yet. What admins change shows up here from now on."}</p>
    <ul class="admin-log">${activity.map((entry) => html`<li><span>${whatWasDone(entry)}</span><span class="security-when">${entry.who ?? (entry.action.startsWith("admin-") ? "GitHub" : "A deleted account")}, ${when(entry.createdAt)}</span></li>`)}</ul>
  `, options);
}
