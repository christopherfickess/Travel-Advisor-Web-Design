import { Component, html } from "../core.js";
import { checkFields, showFieldError, watchFields } from "../lib/field-errors.js";
import { passwordBox, watchPasswordBoxes } from "../lib/password-box.js";

// What the account pages share: one view at a time, a line for messages, and
// buttons that wait for the server.
export class AccountView extends Component {
  render() {
    return html`
      <div class="account-view" data-view><p class="account-loading">Loading&hellip;</p></div>
      <p class="account-status" role="status"></p>
    `;
  }

  afterRender() {
    this.view = this.querySelector("[data-view]");
    this.status = this.querySelector(".account-status");
    this.load({ focus: false }).catch((error) => {
      this.view.innerHTML = "";
      this.say(error.message);
    });
  }

  say(message) {
    this.status.textContent = message;
  }

  // Swaps the view. Moving focus to its heading tells screen reader users that it changed.
  show(view, { focus = true } = {}) {
    this.view.innerHTML = String(view);
    this.say("");
    watchPasswordBoxes(this.view);
    this.view.querySelectorAll("form").forEach(watchFields);
    for (const again of this.view.querySelectorAll("[name=passwordAgain]")) this.comparePasswords(again);
    if (focus) this.view.querySelector("h2")?.focus();
  }

  // Says whether both passwords are the same while the second is typed.
  comparePasswords(again) {
    const { password } = again.form.elements;
    const answer = again.form.querySelector("[data-password-match]");
    again.form.addEventListener("input", () => {
      const same = password.value === again.value;
      answer.textContent = !again.value ? "" : same ? "The passwords match." : "The passwords don't match yet.";
    });
  }

  // Shows a failure under the field it is about, or else above the form's button.
  sayInForm(form, { message, field }) {
    const input = field && form.elements[field];
    if (input) {
      showFieldError(input, message);
      input.focus();
      return;
    }
    const line = document.createElement("p");
    line.className = "form-error";
    line.setAttribute("role", "alert");
    line.textContent = message;
    const button = form.querySelector("[type=submit]");
    (button.closest(".account-actions") ?? button).before(line);
  }

  // Runs one step at a time: the button waits, and a failure is shown in words.
  // form is the form the step belongs to, if there is one.
  async run(button, work, form) {
    button.disabled = true;
    this.say("");
    form?.querySelector(".form-error")?.remove();
    try {
      await work();
    } catch (error) {
      // The form is gone if the step went on to another view.
      if (form?.isConnected) this.sayInForm(form, error);
      else this.say(error.message);
    } finally {
      button.disabled = false;
    }
  }

  onClick(action, work, form) {
    const button = this.view.querySelector(`[data-action="${action}"]`);
    button?.addEventListener("click", () => this.run(button, work, form));
  }

  onSubmit(name, work) {
    const form = this.view.querySelector(`form[data-form="${name}"]`);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (checkFields(form.elements)) this.run(form.querySelector("[type=submit]"), () => work(form.elements), form);
    });
  }

  // For a new password, typed twice to catch a slip. The browser's password manager can suggest and save one.
  newPasswordField(label = "Password") {
    return html`
      <div class="password-field">
        ${passwordBox({ label, describedBy: "password-hint" })}
        <p class="account-hint" id="password-hint">At least 12 characters. A few random words work well.</p>
        ${passwordBox({ label: `Confirm ${label.toLowerCase()}`, name: "passwordAgain", describedBy: "password-match" })}
        <p class="account-hint" id="password-match" data-password-match role="status"></p>
      </div>`;
  }

  // Hands the visitor a file made on this page.
  save(name, type, text) {
    const file = document.createElement("a");
    file.href = URL.createObjectURL(new Blob([text], { type }));
    file.download = name;
    file.click();
    setTimeout(() => URL.revokeObjectURL(file.href), 1000);
  }

  // The only time the codes are shown: the server keeps no readable copy.
  showRecoveryCodes(codes, { done, next = () => this.load() }) {
    this.show(html`
      <section class="portal-panel account-codes" aria-labelledby="codes-title">
        <h2 id="codes-title" tabindex="-1">Save your backup codes</h2>
        <p>If you forget your password or lose your device, one of these codes signs you in. Each works once. They won't be shown again, so keep them somewhere safe that isn't only on this device.</p>
        <ol class="code-list">${codes.map((code) => html`<li><code>${code}</code></li>`)}</ol>
        <div class="account-actions">
          <button class="btn btn-small btn-ghost" type="button" data-action="copy">Copy</button>
          <button class="btn btn-small btn-ghost" type="button" data-action="download">Download</button>
        </div>
        <form data-form="saved">
          <label class="account-check"><input type="checkbox" required /><span>I have saved these codes</span></label>
          <button class="btn" type="submit">${done}</button>
        </form>
      </section>
    `);
    const text = `Backup codes for ${window.location.host}\nEach code works once.\n\n${codes.join("\n")}\n`;
    this.onClick("copy", async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        throw new Error("The codes couldn't be copied. Download them or write them down.");
      }
      this.say("Copied.");
    });
    this.onClick("download", async () => this.save("gredin-backup-codes.txt", "text/plain", text));
    this.onSubmit("saved", next);
  }
}
