import { html, link } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { setAccountHint } from "../lib/account-hint.js";
import { messageView, tripView } from "../lib/trip-plan.js";
import { AccountView } from "./account-view.js";
import { countTasks, messageList, tripPortal, watchPortal } from "./client-portal.js";

// <gta-trip>
// The page a client has for a trip the owner planned. The trip's number is
// after the # in the address, and the server decides who may see it.
export class TripPage extends AccountView {
  static tag = "gta-trip";

  afterRender() {
    super.afterRender();
    window.addEventListener("hashchange", () => {
      // The page's own links, like #portal-messages, don't change the trip.
      if (/^#\d+$/.test(window.location.hash)) this.load();
    });
  }

  async load(options) {
    const id = window.location.hash.slice(1);
    try {
      this.showTrip(await callAccount(`/planned?id=${encodeURIComponent(id)}`), options);
    } catch (error) {
      if (error.code === "signed-out") setAccountHint(null);
      this.showProblem(error, options);
    }
  }

  showProblem({ code, message }, options) {
    const signedOut = code === "signed-out";
    this.show(html`
      <section class="account trip-problem">
        <h1>Your trip</h1>
        <p>${signedOut ? "Sign in to see the trip we're planning for you." : message}</p>
        <a class="btn" href="${link(signedOut ? "account/#sign-in" : "account/")}">${signedOut ? "Go to sign in" : "Your account"}</a>
      </section>
    `, options);
  }

  showTrip(trip, options) {
    this.show(html`<p class="trip-back"><a href="${link("account/")}">Your account</a></p>${tripPortal(tripView(trip))}`, options);
    watchPortal(this.view);
    this.view.querySelector(".todo-list")?.addEventListener("change", async ({ target }) => {
      countTasks(this.view);
      try {
        await callAccount("/planned/tick", { id: trip.id, task: target.closest("label").textContent.trim(), done: target.checked });
      } catch (error) {
        target.checked = !target.checked;
        countTasks(this.view);
        this.say(error.message);
      }
    });
    this.onSubmit("message", async ({ text }) => {
      const { messages } = await callAccount("/planned/message", { id: trip.id, text: text.value });
      this.view.querySelector(".message-list").innerHTML = String(messageList(messageView(messages)));
      text.value = "";
      this.say("Message sent.");
    });
  }
}
