import { html, link } from "../core.js";
import { callAccount, callAccountVerified } from "../lib/account-api.js";
import { createPasskey, passkeysWork, usePasskey } from "../lib/passkeys.js";
import { AccountView } from "./account-view.js";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

// <gta-account>
// Signing up, signing in, and the account itself. Which of those shows depends
// on what the server says, so nothing here is private until it answers.
export class AccountPage extends AccountView {
  static tag = "gta-account";

  async load() {
    const account = await callAccount();
    if (account.signedIn) this.showAccount(account);
    else this.showSignIn();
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
      const { needsCode } = await callAccount("/sign-in", await usePasskey(await callAccount("/sign-in/options", {})));
      if (needsCode) this.showCodeStep();
      else await this.load();
    });
    this.onSubmit("recover", async ({ code }) => {
      await callAccount("/recover", { code: code.value });
      await this.load();
      this.say("You're signed in, and that code is now used up. Add a passkey to this device so you don't need another one.");
    });
    this.onSubmit("sign-up", async ({ name }) => {
      const { recoveryCodes } = await callAccount("/sign-up", await createPasskey(await callAccount("/sign-up/options", { name: name.value })));
      this.showRecoveryCodes(recoveryCodes, { done: "Go to my account" });
    });
  }

  // Only for accounts with an authenticator app turned on.
  showCodeStep() {
    this.show(html`
      <section class="portal-panel" aria-labelledby="code-title">
        <h2 id="code-title" tabindex="-1">Enter your code</h2>
        <p>Open your authenticator app and type the six digits it shows for this site.</p>
        <form data-form="code">
          <label class="field"><span>Six-digit code</span><input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" /></label>
          <div class="account-actions">
            <button class="btn" type="submit">Sign in</button>
            <button class="btn btn-ghost" type="button" data-action="back">Start again</button>
          </div>
        </form>
      </section>
      <p class="account-next">Lost your phone? Start again and use a recovery code.</p>
    `);
    this.onSubmit("code", async ({ code }) => {
      try {
        await callAccount("/sign-in/code", { code: code.value });
      } catch (error) {
        code.value = "";
        if (error.code === "restart") this.showSignIn();
        throw error;
      }
      await this.load();
    });
    this.onClick("back", async () => this.showSignIn({ focus: true }));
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
          <a class="btn btn-small btn-ghost" href="${link("account/security/")}">Security settings</a>
          <button class="btn btn-small btn-ghost" type="button" data-action="sign-out">Sign out</button>
        </div>
      </section>
      <p class="account-next">Planning something? <a href="${link("#contact")}">Book a free planning call</a> or <a href="${link("destinations/")}">read the guides</a>.</p>
    `);
    this.onClick("add-passkey", async () => {
      await callAccount("/passkeys", await createPasskey(await callAccountVerified("/passkeys/options", {})));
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
