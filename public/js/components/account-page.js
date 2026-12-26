import { Component, html, link } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { createPasskey, passkeysWork, usePasskey } from "../lib/passkeys.js";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

// <gta-account>
// Signing up, signing in, and the account itself. Which of those shows depends
// on what the server says, so nothing here is private until it answers.
export class AccountPage extends Component {
  static tag = "gta-account";

  render() {
    return html`
      <div class="account-view" data-view><p class="account-loading">Loading&hellip;</p></div>
      <p class="account-status" role="status"></p>
    `;
  }

  afterRender() {
    this.view = this.querySelector("[data-view]");
    this.status = this.querySelector(".account-status");
    this.load().catch((error) => {
      this.view.innerHTML = "";
      this.say(error.message);
    });
  }

  async load() {
    const account = await callAccount();
    if (account.signedIn) this.showAccount(account);
    else this.showSignIn();
  }

  say(message) {
    this.status.textContent = message;
  }

  // Swaps the view. Moving focus to its heading tells screen reader users that it changed.
  show(view, { focus = true } = {}) {
    this.view.innerHTML = String(view);
    this.say("");
    if (focus) this.view.querySelector("h2")?.focus();
  }

  // Runs one step at a time: the button waits, and a failure is shown in words.
  async run(button, work) {
    button.disabled = true;
    this.say("");
    try {
      await work();
    } catch (error) {
      this.say(error.message);
    } finally {
      button.disabled = false;
    }
  }

  onClick(action, work) {
    const button = this.view.querySelector(`[data-action="${action}"]`);
    button?.addEventListener("click", () => this.run(button, work));
  }

  onSubmit(name, work) {
    const form = this.view.querySelector(`form[data-form="${name}"]`);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.run(form.querySelector("button"), () => work(form.elements));
    });
  }

  showSignIn({ focus = false } = {}) {
    this.show(
      html`
        <div class="account-doors">
          <section class="portal-panel" aria-labelledby="sign-in-title">
            <h2 id="sign-in-title" tabindex="-1">Sign in</h2>
            <p>Use the fingerprint, face or screen lock you set up on this device.</p>
            <button class="btn" type="button" data-action="sign-in">Sign in with a passkey</button>
            <details class="account-recover">
              <summary>Lost your device?</summary>
              <form data-form="recover">
                <label class="field"><span>Recovery code</span><input name="code" required maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" /></label>
                <button class="btn btn-small" type="submit">Sign in with this code</button>
              </form>
            </details>
          </section>
          <section class="portal-panel" aria-labelledby="sign-up-title">
            <h2 id="sign-up-title" tabindex="-1">Create an account</h2>
            <p>There is no password. Your device makes a passkey, and your fingerprint or face never leaves it.</p>
            <form data-form="sign-up">
              <label class="field"><span>Name for the account</span><input name="name" required maxlength="40" autocomplete="off" placeholder="A made-up name is best" /></label>
              <button class="btn" type="submit">Create account with a passkey</button>
            </form>
          </section>
        </div>
      `,
      { focus }
    );
    if (!passkeysWork()) this.say("This browser can't use passkeys. Try a current version of Chrome, Safari, Edge or Firefox.");
    this.onClick("sign-in", async () => {
      await callAccount("/sign-in", await usePasskey(await callAccount("/sign-in/options", {})));
      await this.load();
    });
    this.onSubmit("recover", async ({ code }) => {
      await callAccount("/recover", { code: code.value });
      await this.load();
      this.say("You're signed in, and that code is now used up. Add a passkey to this device so you don't need another one.");
    });
    this.onSubmit("sign-up", async ({ name }) => {
      const { recoveryCodes } = await callAccount("/sign-up", await createPasskey(await callAccount("/sign-up/options", { name: name.value })));
      this.showRecoveryCodes(recoveryCodes);
    });
  }

  // The only time the codes are shown: the server keeps no readable copy.
  showRecoveryCodes(codes) {
    this.show(html`
      <section class="portal-panel account-codes" aria-labelledby="codes-title">
        <h2 id="codes-title" tabindex="-1">Save your recovery codes</h2>
        <p>If you lose this device, one of these codes signs you in. Each works once. They won't be shown again, so keep them somewhere safe that isn't only on this device.</p>
        <ol class="code-list">${codes.map((code) => html`<li><code>${code}</code></li>`)}</ol>
        <div class="account-actions">
          <button class="btn btn-small btn-ghost" type="button" data-action="copy">Copy</button>
          <button class="btn btn-small btn-ghost" type="button" data-action="download">Download</button>
        </div>
        <form data-form="saved">
          <label class="account-check"><input type="checkbox" required /><span>I have saved these codes</span></label>
          <button class="btn" type="submit">Go to my account</button>
        </form>
      </section>
    `);
    const text = `Recovery codes for ${window.location.host}\nEach code works once.\n\n${codes.join("\n")}\n`;
    this.onClick("copy", async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        throw new Error("The codes couldn't be copied. Download them or write them down.");
      }
      this.say("Copied.");
    });
    this.onClick("download", async () => {
      const file = document.createElement("a");
      file.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      file.download = "gredin-recovery-codes.txt";
      file.click();
      setTimeout(() => URL.revokeObjectURL(file.href), 1000);
    });
    this.onSubmit("saved", () => this.load());
  }

  showAccount(account) {
    this.show(html`
      <section class="portal-panel" aria-labelledby="account-title">
        <h2 id="account-title" tabindex="-1">Hello, ${account.name}</h2>
        <p>You're signed in on this device.</p>
        <dl class="account-facts">
          <div><dt>Passkeys</dt><dd>${account.passkeys}</dd></div>
          <div><dt>Recovery codes left</dt><dd>${account.recoveryCodesLeft}</dd></div>
          <div><dt>Account created</dt><dd>${new Date(account.createdAt * 1000).toLocaleDateString("en-US", { dateStyle: "long" })}</dd></div>
        </dl>
        <div class="account-actions">
          <button class="btn btn-small" type="button" data-action="add-passkey">Add a passkey on this device</button>
          <button class="btn btn-small btn-ghost" type="button" data-action="sign-out">Sign out</button>
        </div>
      </section>
      <p class="account-next">Planning something? <a href="${link("#contact")}">Book a free planning call</a> or <a href="${link("destinations/")}">read the guides</a>.</p>
    `);
    this.onClick("add-passkey", async () => {
      await callAccount("/passkeys", await createPasskey(await callAccount("/passkeys/options", {})));
      await this.load();
      this.say(`Passkey added. You now have ${plural(account.passkeys + 1, "passkey")}.`);
    });
    this.onClick("sign-out", async () => {
      await callAccount("/sign-out", {});
      this.showSignIn({ focus: true });
      this.say("You're signed out.");
    });
  }
}
