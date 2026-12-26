import { Component, html, link } from "../core.js";
import { Photo } from "../lib/photo.js";

const STATUS_LABELS = { confirmed: "Confirmed", waiting: "Waiting" };

const confirmedCount = (bookings) => bookings.filter((booking) => booking.status === "confirmed").length;

const bookingRow = (booking) => html`
  <li class="booking">
    <div>
      <p class="booking-what">${booking.what}</p>
      <p class="booking-when">${booking.when}${booking.code ? html` <span class="booking-code">${booking.code}</span>` : ""}</p>
      ${booking.note ? html`<p class="booking-note">${booking.note}</p>` : ""}
    </div>
    <span class="booking-status is-${booking.status}">${STATUS_LABELS[booking.status]}</span>
  </li>`;

// <gta-portal data-from="sampleTrip">
// The page a client would open during a trip: the plan by day, every booking,
// things to do before leaving, and messages. It is a demo: ticks and messages
// stay on the page and are gone after a reload.
export class ClientPortal extends Component {
  static tag = "gta-portal";

  render(trip) {
    return html`
      <p class="portal-demo"><strong>This is a demo.</strong> The trip, the travellers and the confirmation codes are made up, and nothing you type here is sent.</p>
      <header class="portal-head has-backdrop">
        ${new Photo(trip.photo).backdrop()}
        <h1>${trip.title}</h1>
        <p>${trip.dates}. ${trip.travellers}.</p>
        <div class="portal-actions">
          <button class="btn btn-light" type="button" data-action="print">Print or save as PDF</button>
          <a class="btn btn-ghost" href="#portal-messages">Message your advisor</a>
        </div>
      </header>
      <div class="portal-body">
        <section class="portal-plan" aria-labelledby="portal-plan-title">
          <h2 id="portal-plan-title">Day by day</h2>
          <ol class="portal-days">
            ${trip.days.map(
              (day) => html`
                <li class="portal-day">
                  <p class="portal-date">Day ${day.day}<span>${day.date}</span></p>
                  <div>
                    <h3>${day.place}</h3>
                    <ul>${day.items.map((item) => html`<li><span class="portal-time">${item.time}</span><span>${item.text}</span></li>`)}</ul>
                  </div>
                </li>`
            )}
          </ol>
        </section>
        <div class="portal-side">
          <section class="portal-panel" aria-labelledby="portal-bookings-title">
            <h2 id="portal-bookings-title">Bookings</h2>
            <p class="portal-count">${confirmedCount(trip.bookings)} of ${trip.bookings.length} confirmed</p>
            <ul class="booking-list">${trip.bookings.map(bookingRow)}</ul>
          </section>
          <section class="portal-panel portal-todo" aria-labelledby="portal-todo-title">
            <h2 id="portal-todo-title">Before you go</h2>
            <p class="portal-count" role="status" data-todo-count>${trip.checklist.filter((task) => task.done).length} of ${trip.checklist.length} done</p>
            <ul class="todo-list">
              ${trip.checklist.map((task) => html`<li><label><input type="checkbox"${task.done ? html` checked` : ""} /><span>${task.text}</span></label></li>`)}
            </ul>
          </section>
          <section class="portal-panel portal-messages" id="portal-messages" aria-labelledby="portal-messages-title">
            <h2 id="portal-messages-title">Messages</h2>
            <ul class="message-list" aria-live="polite">${trip.messages.map((message) => this.message(message))}</ul>
            <form class="message-form">
              <label class="field"><span>Write a message</span><textarea name="reply" rows="2" maxlength="500" required></textarea></label>
              <button class="btn btn-small" type="submit">Add message</button>
            </form>
          </section>
        </div>
      </div>
      <section class="portal-cta">
        <h2>Want a page like this for your trip?</h2>
        <a class="btn" href="${link("#contact")}">Book a free planning call</a>
      </section>
    `;
  }

  message({ from, when, text }) {
    return html`<li class="message${from === "Your advisor" ? " is-advisor" : ""}"><p class="message-from">${from}<span>${when}</span></p><p>${text}</p></li>`;
  }

  afterRender() {
    Photo.applyPositions(this);
    this.querySelector('[data-action="print"]').addEventListener("click", () => window.print());

    this.querySelector(".todo-list").addEventListener("change", () => this.countTasks());
    this.countTasks();

    this.querySelector(".message-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const reply = event.target.elements.reply;
      const text = reply.value.trim();
      if (!text) return;
      this.querySelector(".message-list").insertAdjacentHTML("beforeend", String(this.message({ from: "Traveller", when: "Just now, not sent", text })));
      reply.value = "";
    });
  }

  countTasks() {
    const boxes = [...this.querySelectorAll(".todo-list input")];
    this.querySelector("[data-todo-count]").textContent = `${boxes.filter((box) => box.checked).length} of ${boxes.length} done`;
  }
}

// <gta-portal-preview data-from="sampleTrip">
// A few bookings from the sample portal, for the home page.
export class PortalPreview extends Component {
  static tag = "gta-portal-preview";

  render(trip) {
    return html`
      <div class="portal-panel">
        <p class="portal-preview-title">${trip.title}<span>${trip.dates}</span></p>
        <p class="portal-count">${confirmedCount(trip.bookings)} of ${trip.bookings.length} bookings confirmed</p>
        <ul class="booking-list">${trip.bookings.slice(3, 7).map(bookingRow)}</ul>
        <p class="portal-preview-note">A made-up trip, for show.</p>
      </div>
    `;
  }
}
