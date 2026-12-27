// The admin page's clients, and the search over everything with its spreadsheets.
import { html, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { clientsOf, matches, spreadsheet, today } from "../lib/admin-data.js";
import { messageView, tripDates } from "../lib/trip-plan.js";
import { messageList } from "./client-portal.js";

const MOST_REQUESTS = 500; // as many as the server sends (worker/admin/requests.js)
const day = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-US", { dateStyle: "medium" });
const counted = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;
const clientLink = ({ email }) => `#client=${encodeURIComponent(email)}`;

const clientItem = (client) => html`<li><a href="${clientLink(client)}">${client.name || client.email}</a><span>${client.name ? `${client.email} · ` : ""}${counted(client.requests.length, "request")}, ${counted(client.trips.length, "trip")}</span></li>`;
const requestItem = (request) => html`<li><a href="${clientLink({ email: request.email.toLowerCase() })}">${request.name}: ${request.destination || "Somewhere, not sure yet"}</a><span>Request, ${day(request.createdAt)}</span></li>`;
const tripItem = (trip) => html`<li><a href="#trip=${trip.id}">${trip.title}</a><span>${["Trip", trip.clientName, tripDates(trip.startDate, trip.days)].filter(Boolean).join(" · ")}</span></li>`;

export function showClients(page, options) {
  const clients = clientsOf(page.data);
  page.showTab("clients", html`
    <h2 class="admin-title" tabindex="-1">Clients</h2>
    <p class="account-hint">${clients.length ? "Everyone who sent a request or has a trip, the latest first." : "Nobody yet. Whoever sends a request or gets a trip shows up here."}</p>
    ${clients.length ? html`<section class="portal-panel admin-wide" aria-label="Clients"><ul class="admin-links">${clients.map(clientItem)}</ul></section>` : ""}
  `, options);
}

export async function showClient(page, email, options) {
  const client = clientsOf(page.data).find((other) => other.email === email);
  if (!client) {
    showClients(page, options);
    page.say("That client isn't there any more.");
    return;
  }
  const { notes, messages } = await callAccount(`/admin/client?email=${encodeURIComponent(email)}`);
  page.showTab("clients", html`
    <section class="portal-panel" aria-labelledby="client-title">
      <h2 id="client-title" tabindex="-1">${client.name || email}</h2>
      <p>${email}${client.account ? `. Account: ${client.account}` : ". No confirmed account."}</p>
      <div class="account-actions">
        <a class="btn btn-small" href="mailto:${encodeURIComponent(email)}">Write an email</a>
        <a class="btn btn-small btn-ghost" href="#clients">All clients</a>
      </div>
    </section>
    <section class="portal-panel" aria-labelledby="notes-title">
      <h2 id="notes-title">Notes</h2>
      <p>Only admins see these. They are deleted with the client's last request and trip.</p>
      <form data-form="notes" data-keep>
        <label class="field"><span>Notes about this client</span><textarea name="text" rows="5" maxlength="5000">${notes.text}</textarea></label>
        <button class="btn btn-small" type="submit">Save notes</button>
      </form>
    </section>
    <section class="portal-panel" aria-labelledby="client-trips">
      <h2 id="client-trips">Trips</h2>
      ${client.trips.length ? html`<ul class="admin-links">${client.trips.map(tripItem)}</ul>` : html`<p>No trips yet.</p>`}
    </section>
    <section class="portal-panel" aria-labelledby="client-requests">
      <h2 id="client-requests">Requests</h2>
      ${client.requests.length
        ? html`<ul class="admin-links">${client.requests.map((request) => html`<li><a href="#new-trip=${request.id}">Plan ${request.destination || "a trip"}</a><span>${day(request.createdAt)}${request.dates ? `, for ${request.dates}` : ""}</span>${request.message ? html`<p class="trip-notes">${request.message}</p>` : ""}</li>`)}</ul>`
        : html`<p>No requests in the last 12 months.</p>`}
    </section>
    <section class="portal-panel" aria-labelledby="client-messages">
      <h2 id="client-messages">Latest messages</h2>
      ${messages.length ? html`<ul class="message-list">${messageList(messageView(messages.toReversed(), client.name || "The client"))}</ul>` : html`<p>No messages yet. You write to a client on their trip, once it is shared.</p>`}
    </section>
  `, options);
  page.onSubmit("notes", async ({ text }) => {
    try {
      await callAccount("/admin/clients/notes", { email, text: text.value, version: notes.version });
    } catch (error) {
      if (error.code === "changed") throw new Error(`${error.message} Copy what you typed, then reload the page.`);
      throw error;
    }
    await page.go(clientLink(client), "Notes saved.");
  });
}

const FILES = {
  requests: {
    name: "requests",
    columns: { sent: "Sent", status: "Status", name: "Name", email: "Email", destination: "Where to", dates: "When", travellers: "Who's going", budget: "Budget per person", pace: "Pace", interests: "Would like more of", callTime: "Call", timeZone: "Time zone", message: "Message" },
    rows: ({ requests }) => requests.map((request) => ({ ...request, sent: new Date(request.createdAt * 1000).toISOString().slice(0, 10) })),
  },
  trips: {
    name: "trips",
    columns: { title: "Trip", clientName: "Client", clientEmail: "Email", guide: "Guide", startDate: "First day", days: "Days", travellers: "Who's going", sharing: "Status", openBookings: "Bookings still waiting" },
    rows: ({ trips }) => trips.map((trip) => ({ ...trip, guide: resolve("destinations")[trip.guide]?.name ?? "", sharing: trip.shared ? "Shared" : "Draft" })),
  },
  clients: {
    name: "clients",
    columns: { name: "Name", email: "Email", account: "Account", requestCount: "Requests", tripCount: "Trips" },
    rows: (data) => clientsOf(data).map((client) => ({ ...client, requestCount: client.requests.length, tripCount: client.trips.length })),
  },
};

export function showSearch(page, options) {
  const { data } = page;
  page.showTab("search", html`
    <h2 class="admin-title" tabindex="-1">Search</h2>
    <label class="field admin-search"><span>Find a client, a request or a trip</span><input type="search" data-search autocomplete="off" placeholder="A name, an email address or a place" /></label>
    <p class="account-hint" role="status" data-count></p>
    <div data-results></div>
    <section class="portal-panel admin-wide" aria-labelledby="download-title">
      <h2 id="download-title">Download as a spreadsheet</h2>
      <p>The files open in Excel, Google Sheets and Numbers. They hold people's details, so delete them when you're done.${data.requests.length >= MOST_REQUESTS ? ` Only the newest ${MOST_REQUESTS} requests are in them.` : ""}</p>
      <div class="account-actions">${Object.keys(FILES).map((kind) => html`<button class="btn btn-small btn-ghost" type="button" data-action="download-${kind}">${kind[0].toUpperCase() + kind.slice(1)}</button>`)}</div>
    </section>
  `, options);

  const input = page.view.querySelector("[data-search]");
  const results = page.view.querySelector("[data-results]");
  const places = resolve("destinations");
  const find = () => {
    const typed = input.value.trim();
    const found = typed
      ? [
          ...clientsOf(data).filter((client) => matches(typed, [client.name, client.email, client.account])).map(clientItem),
          ...data.trips.filter((trip) => matches(typed, [trip.title, trip.clientName, trip.clientEmail, places[trip.guide]?.name])).map(tripItem),
          ...data.requests.filter((request) => matches(typed, [request.name, request.email, request.destination, request.message, request.interests])).map(requestItem),
        ]
      : [];
    page.view.querySelector("[data-count]").textContent = typed ? `${counted(found.length, "result")}.` : "";
    results.innerHTML = found.length ? String(html`<section class="portal-panel admin-wide" aria-label="Results"><ul class="admin-links">${found}</ul></section>`) : "";
  };
  input.addEventListener("input", find);
  for (const [kind, { name, columns, rows }] of Object.entries(FILES)) {
    page.onClick(`download-${kind}`, async () => {
      await callAccount("/admin/exported", {});
      page.save(`gredin-${name}-${today()}.csv`, "text/csv", spreadsheet(columns, rows(data)));
      page.say("Downloaded.");
    });
  }
}
