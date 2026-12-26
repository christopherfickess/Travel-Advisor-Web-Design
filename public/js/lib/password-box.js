import { html } from "../core.js";

const eye = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /><path class="eye-slash" d="m4 4 16 16" /></svg>`;

// A password field with a button in it that shows what was typed. Without
// describedBy it asks for the current password, and with it for a new one.
export const passwordBox = ({ label = "Password", name = "password", describedBy } = {}) => html`
  <div class="password-box">
    <label class="field"><span>${label}</span><input name="${name}" type="password" required maxlength="128" ${describedBy ? html`autocomplete="new-password" aria-describedby="${describedBy}"` : html`autocomplete="current-password"`} autocapitalize="none" spellcheck="false" /></label>
    <button type="button" class="show-password" aria-label="Show ${label.toLowerCase()}" aria-pressed="false">${eye}</button>
  </div>
`;

export function watchPasswordBoxes(root) {
  root.querySelectorAll(".show-password").forEach((button) =>
    button.addEventListener("click", () => {
      const input = button.parentElement.querySelector("input");
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.setAttribute("aria-pressed", String(show));
    })
  );
}
