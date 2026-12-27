// The admin page's views of one trip: starting it, editing it, and seeing it as the client does.
import { html, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { clientsOf } from "../lib/admin-data.js";
import { draftFromGuide, lines, messageView, stopsAsText, stopsFromText, tripView } from "../lib/trip-plan.js";
import { replyMenu, watchReplyMenu } from "./admin-replies.js";
import { messageList, tripPortal, watchPortal } from "./client-portal.js";

const EMPTY_PLAN = { days: [], bookings: [], checklist: [] };

// The fields every trip has, whether it is new or not.
function basics(trip, { photoLabel }) {
  const places = resolve("destinations");
  return html`
    <label class="field"><span>Trip name</span><input name="title" value="${trip.title}" required maxlength="100" autocomplete="off" placeholder="A week in Paris" /></label>
    <div class="field-row">
      <label class="field"><span>Client's name</span><input name="clientName" value="${trip.clientName}" maxlength="200" autocomplete="off" /></label>
      <label class="field"><span>Client's email</span><input type="email" name="clientEmail" value="${trip.clientEmail}" maxlength="254" autocomplete="off" title="Enter a valid email address, or leave it empty." /></label>
    </div>
    <div class="field-row">
      <label class="field"><span>First day</span><input type="date" name="startDate" value="${trip.startDate}" /></label>
      <label class="field"><span>Who's going</span><input name="travellers" value="${trip.travellers}" maxlength="60" autocomplete="off" placeholder="Two travellers" /></label>
    </div>
    <label class="field"><span>${photoLabel}</span>
      <select name="guide">
        <option value="">None</option>
        ${Object.entries(places).map(([slug, place]) => html`<option value="${slug}"${slug === trip.guide ? html` selected` : ""}>${place.name}</option>`)}
      </select>
    </label>`;
}

const typedBasics = ({ title, clientName, clientEmail, startDate, travellers, guide }) =>
  ({ title: title.value, clientName: clientName.value, clientEmail: clientEmail.value, startDate: startDate.value, travellers: travellers.value, guide: guide.value });

// It can start from a contact form request, for a client (by email address), or from a guide.
export function showNewTrip(page, { requestId, email, guide: chosen }) {
  const places = resolve("destinations");
  const { templates } = page.data;
  const request = page.data.requests.find(({ id }) => id === Number(requestId));
  const client = email && clientsOf(page.data).find((other) => other.email === email);
  const wanted = request?.destination.toLowerCase() ?? "";
  const guide = Object.keys(places).find((slug) => slug === chosen || wanted.includes(places[slug].name.toLowerCase())) ?? "";
  const trip = { title: request?.destination ?? places[guide]?.itinerary.title ?? "", clientName: (request ?? client)?.name ?? "", clientEmail: (request ?? client)?.email ?? "", startDate: "", travellers: request?.travellers ?? "", guide };
  page.showTab(requestId ? "requests" : "trips", html`
    <section class="portal-panel" aria-labelledby="new-title">
      <h2 id="new-title" tabindex="-1">New trip</h2>
      <p>${request?.dates ? `They asked for: ${request.dates}. ` : ""}It stays a draft that only you see until you share it.</p>
      <form data-form="new-trip" data-keep>
        ${basics(trip, { photoLabel: templates.length ? "Guide, for its photo and sample plan" : "Start from the sample plan for" })}
        ${templates.length
          ? html`<label class="field"><span>Start from</span>
              <select name="template"><option value="">The guide's sample plan</option>${templates.map((template, index) => html`<option value="${index}">Template: ${template.name}</option>`)}</select>
            </label>`
          : ""}
        <button class="btn" type="submit">Create the draft</button>
      </form>
    </section>
  `);
  page.onSubmit("new-trip", async (fields) => {
    const typed = typedBasics(fields);
    const template = templates[fields.template?.value || -1];
    const plan = template?.plan ?? (typed.guide ? draftFromGuide(places[typed.guide]) : EMPTY_PLAN);
    const { id } = await callAccount("/admin/trips/create", { ...typed, guide: typed.guide || template?.guide, request: request?.id, plan });
    await page.go(`#trip=${id}`, "Draft created.");
  });
}

// Every row needs names of its own, so a problem shows under the right field.
let rows = 0;

function dayRow({ place, items }) {
  const row = ++rows;
  return html`
    <li class="plan-row" data-row="day">
      <p class="security-what" data-row-title></p>
      <label class="field"><span>Place</span><input name="place-${row}" data-part="place" value="${place}" maxlength="100" autocomplete="off" /></label>
      <label class="field"><span>Plan, one thing on each line</span><textarea name="stops-${row}" data-part="stops" rows="4" placeholder="09:30 The Louvre&#10;Dinner in Le Marais">${stopsAsText(items)}</textarea></label>
      <div class="account-actions">
        <button class="btn btn-small btn-ghost" type="button" data-row-action="up">Move up</button>
        <button class="btn btn-small btn-ghost" type="button" data-row-action="remove">Remove day</button>
      </div>
    </li>`;
}

function bookingRow({ what, when, code, status, note }) {
  const row = ++rows;
  return html`
    <li class="plan-row" data-row="booking">
      <label class="field"><span>What is booked</span><input name="what-${row}" data-part="what" value="${what}" required maxlength="150" autocomplete="off" placeholder="Hotel in Le Marais, 3 nights" /></label>
      <div class="field-row">
        <label class="field"><span>When</span><input name="when-${row}" data-part="when" value="${when}" maxlength="100" autocomplete="off" /></label>
        <label class="field"><span>Confirmation code</span><input name="code-${row}" data-part="code" value="${code}" maxlength="60" autocomplete="off" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>Status</span>
          <select data-part="status"><option value="waiting">Waiting</option><option value="confirmed"${status === "confirmed" ? html` selected` : ""}>Confirmed</option></select>
        </label>
        <label class="field"><span>Note</span><input name="note-${row}" data-part="note" value="${note}" maxlength="200" autocomplete="off" placeholder="Free to cancel until June 5" /></label>
      </div>
      <button class="btn btn-small btn-ghost" type="button" data-row-action="remove">Remove booking</button>
    </li>`;
}

const NEW_ROWS = {
  day: () => dayRow({ place: "", items: [] }),
  booking: () => bookingRow({ what: "", when: "", code: "", status: "waiting", note: "" }),
};

const numberDays = (form) => form.querySelectorAll("[data-row-title]").forEach((title, index) => (title.textContent = `Day ${index + 1}`));

function typedPlan(form) {
  const read = (kind, turn) => [...form.querySelectorAll(`[data-row="${kind}"]`)].map((row) => turn((part) => row.querySelector(`[data-part="${part}"]`).value));
  return {
    days: read("day", (part) => ({ place: part("place"), items: stopsFromText(part("stops")) })),
    bookings: read("booking", (part) => ({ what: part("what"), when: part("when"), code: part("code"), status: part("status"), note: part("note") })),
    checklist: lines(form.elements.checklist.value),
  };
}

function whoSees({ shared, account, clientEmail }) {
  if (account) return shared ? `Shared. The account "${account}" can see it.` : `A draft that only you see. Sharing it shows it to the account "${account}".`;
  if (!clientEmail) return "Add the client's email address, so the right person can see the trip.";
  return `${shared ? "Shared, but nobody can see it yet." : "A draft that only you see."} No account has confirmed ${clientEmail}. Once the client signs up with that address and confirms it, a shared trip shows up in their account.`;
}

export async function showTrip(page, id, options) {
  const trip = await callAccount(`/admin/trip?id=${id}`);
  page.showTab("trips", html`
    <section class="portal-panel" aria-labelledby="trip-title">
      <h2 id="trip-title" tabindex="-1">${trip.title}</h2>
      <p>${whoSees(trip)}</p>
      <div class="account-actions">
        <button class="btn btn-small" type="button" data-action="share">${trip.shared ? "Stop sharing" : "Share with the client"}</button>
        <a class="btn btn-small btn-ghost" href="#preview=${trip.id}">See it as the client</a>
        <button class="btn btn-small btn-ghost" type="button" data-action="copy">Copy this trip</button>
        ${trip.clientEmail ? html`<a class="btn btn-small btn-ghost" href="#client=${encodeURIComponent(trip.clientEmail.toLowerCase())}">Client</a>` : ""}
      </div>
      <details>
        <summary>Save as a template</summary>
        <form data-form="template">
          <p>Keeps the days, bookings and things to do for other trips. The client, dates and confirmation codes stay out.</p>
          <label class="field"><span>Template name</span><input name="name" value="${trip.title}" required maxlength="100" autocomplete="off" /></label>
          <button class="btn btn-small" type="submit">Save template</button>
        </form>
      </details>
    </section>
    <form class="plan-form" data-form="trip" data-keep>
      <section class="portal-panel" aria-labelledby="basics-title">
        <h2 id="basics-title">The trip</h2>
        <div class="plan-fields">${basics(trip, { photoLabel: "Photo from the guide to" })}</div>
      </section>
      <section class="portal-panel" aria-labelledby="days-title">
        <h2 id="days-title">Day by day</h2>
        <ol class="plan-rows" data-rows="day">${trip.plan.days.map(dayRow)}</ol>
        <button class="btn btn-small btn-ghost" type="button" data-add="day">Add a day</button>
      </section>
      <section class="portal-panel" aria-labelledby="bookings-title">
        <h2 id="bookings-title">Bookings</h2>
        <ul class="plan-rows" data-rows="booking">${trip.plan.bookings.map(bookingRow)}</ul>
        <button class="btn btn-small btn-ghost" type="button" data-add="booking">Add a booking</button>
      </section>
      <section class="portal-panel" aria-labelledby="todo-title">
        <h2 id="todo-title">Before they go</h2>
        <div class="plan-fields">
          <label class="field"><span>Things to do, one on each line</span><textarea name="checklist" rows="5">${trip.plan.checklist.join("\n")}</textarea></label>
          ${trip.done.length ? html`<p class="account-hint">Ticked by the client: ${trip.done.join(", ")}</p>` : ""}
        </div>
      </section>
      <button class="btn" type="submit">Save trip</button>
    </form>
    <section class="portal-panel" id="trip-messages" aria-labelledby="messages-title">
      <h2 id="messages-title">Messages</h2>
      <ul class="message-list" aria-live="polite">${messageList(messageView(trip.messages, trip.clientName || "The client"))}</ul>
      ${trip.shared
        ? html`<form class="message-form" data-form="message" data-keep>
            ${replyMenu(page.data)}
            <label class="field"><span>Write to the client</span><textarea name="text" rows="3" maxlength="1000" required></textarea></label>
            <button class="btn btn-small" type="submit">Send</button>
          </form>`
        : html`<p class="account-hint">You can write to the client once the trip is shared.</p>`}
      <details>
        <summary>Delete this trip</summary>
        <form data-form="delete">
          <p>This removes the plan and its messages for you and the client. It can't be undone.</p>
          <label class="account-check"><input type="checkbox" required /><span>I want to delete this trip</span></label>
          <button class="btn btn-small btn-danger" type="submit">Delete trip</button>
        </form>
      </details>
    </section>
  `, options);

  const form = page.view.querySelector('[data-form="trip"]');
  numberDays(form);
  form.addEventListener("click", ({ target }) => {
    const kind = target.dataset.add;
    const action = target.dataset.rowAction;
    if (!kind && !action) return;
    if (kind) {
      const list = form.querySelector(`[data-rows="${kind}"]`);
      list.insertAdjacentHTML("beforeend", String(NEW_ROWS[kind]()));
      list.lastElementChild.querySelector("input").focus();
    } else {
      const row = target.closest(".plan-row");
      if (action === "up") {
        row.previousElementSibling?.before(row);
        target.focus();
      } else {
        // The keyboard's place would be lost with the button.
        row.closest("section").querySelector("[data-add]").focus();
        row.remove();
      }
    }
    page.unsaved = true;
    numberDays(form);
  });

  page.onSubmit("trip", async (fields) => {
    try {
      await callAccount("/admin/trips/update", { id: trip.id, version: trip.version, ...typedBasics(fields), plan: typedPlan(form) });
    } catch (error) {
      if (error.code === "changed") throw new Error(`${error.message} Copy what you typed, then reload the page to see the newest version.`);
      throw error;
    }
    await page.go(`#trip=${trip.id}`, trip.shared ? "Trip saved. The client sees the new version." : "Trip saved.");
  });
  page.onClick("share", async () => {
    if (page.unsaved) throw new Error("Save your changes first.");
    await callAccount("/admin/trips/share", { id: trip.id, shared: !trip.shared });
    await page.go(`#trip=${trip.id}`, trip.shared ? "Only you see this trip now." : "The trip is shared.");
  });
  page.onClick("copy", async () => {
    if (page.unsaved) throw new Error("Save your changes first.");
    const { id: copy } = await callAccount("/admin/trips/copy", { trip: trip.id });
    await page.go(`#trip=${copy}`, "Copied. This is the new draft, without a client or dates.");
  });
  page.onSubmit("template", async ({ name }) => {
    if (page.unsaved) throw new Error("Save your changes first.");
    await callAccount("/admin/templates/save", { id: trip.id, name: name.value });
    await page.go("#trips", "Template saved. It is under your trips, and you can pick it for a new trip.");
  });
  if (trip.shared) {
    const messageForm = page.view.querySelector('[data-form="message"]');
    watchReplyMenu(messageForm, page.data, trip.clientName, (text) => {
      if (text) messageForm.elements.text.value = text;
    });
    page.onSubmit("message", async ({ text }) => {
      const { messages } = await callAccount("/admin/trips/message", { id: trip.id, text: text.value });
      page.view.querySelector(".message-list").innerHTML = String(messageList(messageView(messages, trip.clientName || "The client")));
      text.value = "";
      page.say("Message sent.");
    });
  }
  page.onSubmit("delete", async () => {
    await callAccount("/admin/trips/delete", { id: trip.id });
    await page.go("#trips", "Trip deleted.");
  });
}

export async function showPreview(page, id) {
  const trip = await callAccount(`/admin/trip?id=${id}`);
  page.showTab("trips", html`
    <p class="admin-preview-note"><a href="#trip=${trip.id}">Back to editing</a> This is what the client sees.</p>
    <div class="admin-preview">${tripPortal(tripView(trip))}</div>
  `);
  const preview = page.view.querySelector(".admin-preview");
  watchPortal(preview);
  // It is only for looking at, and the page above it has the heading.
  preview.querySelector("h1").outerHTML = String(html`<h2 class="admin-preview-title">${trip.title}</h2>`);
  preview.querySelector(".portal-actions").remove();
  preview.querySelector(".message-form").remove();
  preview.querySelectorAll("input").forEach((input) => (input.disabled = true));
}
