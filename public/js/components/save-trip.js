import { Component, html, link } from "../core.js";
import { callAccount } from "../lib/account-api.js";

// <gta-save-trip data-slug="paris">
// Saves a guide to the visitor's account. It only asks the server when it is
// pressed, so reading a guide makes no extra requests.
export class SaveTrip extends Component {
  static tag = "gta-save-trip";

  render() {
    return html`<button class="btn btn-small btn-ghost" type="button">Save this trip</button><p class="save-status" role="status"></p>`;
  }

  afterRender() {
    const button = this.querySelector("button");
    const status = this.querySelector(".save-status");
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await callAccount("/trips", { guide: this.dataset.slug });
        status.innerHTML = String(html`Saved to <a href="${link("account/")}">your account</a>.`);
      } catch (error) {
        status.innerHTML = String(error.code === "signed-out" ? html`<a href="${link("account/")}">Sign in or create an account</a> to save trips.` : html`${error.message}`);
      } finally {
        button.disabled = false;
      }
    });
  }
}
