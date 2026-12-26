import { html, link } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { setAccountHint } from "../lib/account-hint.js";
import { createPasskey, passkeysWork, usePasskey } from "../lib/passkeys.js";
import { squarePhoto } from "../lib/profile-photo.js";
import { AccountView } from "./account-view.js";
import { personIcon, profilePhoto } from "./person-icon.js";

// <gta-account>
// Signing up, signing in, and the account itself. Which of those shows depends
// on what the server says, so nothing here is private until it answers. The
// menu links straight to a form with #sign-up or #sign-in.
export class AccountPage extends AccountView {
  static tag = "gta-account";

  afterRender() {
    super.afterRender();
    window.addEventListener("hashchange", () => {
      if (this.signedOut) this.showSignedOut();
    });
  }

  async load() {
    const account = await callAccount();
    this.signedOut = !account.signedIn;
    setAccountHint(account.signedIn ? { photo: account.photo } : null);
    if (account.signedIn) {
      // Drop #sign-in from the address, or signing out would open that form again.
      history.replaceState(null, "", window.location.pathname);
      this.showAccount(account);
    } else {
      this.showSignedOut();
    }
  }

  showSignedOut() {
    if (window.location.hash === "#sign-up") this.showSignUp();
    else if (window.location.hash === "#sign-in") this.showSignIn();
    else this.showStart();
  }

  showStart() {
    this.show(
      html`
        <section class="portal-panel account-start" aria-labelledby="start-title">
          <span class="account-picture">${personIcon}</span>
          <h2 id="start-title" tabindex="-1">Welcome</h2>
          <p>Sign in, or create a demo account to try it out.</p>
          <a class="btn" href="#sign-in">Sign in</a>
          <a class="btn btn-ghost" href="#sign-up">Create account</a>
        </section>
      `,
      { focus: false }
    );
  }

  showSignIn() {
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="sign-in-title">
        <h2 id="sign-in-title" tabindex="-1">Sign in</h2>
        <form data-form="sign-in">
          <label class="field"><span>Username</span><input name="username" required maxlength="60" autocomplete="username" autocapitalize="none" spellcheck="false" /></label>
          <div class="password-field">
            <label class="field"><span>Password</span><input name="password" type="password" required maxlength="128" autocomplete="current-password" /></label>
            ${this.showPasswordBox()}
          </div>
          <button class="btn" type="submit">Sign in</button>
        </form>
        <p class="account-or"><span>or</span></p>
        <button class="btn btn-ghost" type="button" data-action="passkey">Use a passkey</button>
        <details>
          <summary>Forgot your password, or lost your device?</summary>
          <form data-form="recover">
            <label class="field"><span>One of your recovery codes</span><input name="code" required maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" /></label>
            <button class="btn btn-small" type="submit">Continue</button>
          </form>
        </details>
      </section>
      <p class="account-next">New here? <a href="#sign-up">Create an account</a></p>
    `);
    const finish = async ({ needsCode }) => {
      if (needsCode) this.showCodeStep();
      else await this.load();
    };
    this.onSubmit("sign-in", async ({ username, password }) => finish(await callAccount("/sign-in/password", { username: username.value, password: password.value })));
    this.onClick("passkey", async () => {
      this.checkPasskeys();
      await finish(await callAccount("/sign-in", await usePasskey(await callAccount("/sign-in/options", {}))));
    });
    this.onSubmit("recover", async ({ code }) => {
      await callAccount("/recover", { code: code.value });
      this.showNewPassword();
    });
  }

  showSignUp() {
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="sign-up-title">
        <h2 id="sign-up-title" tabindex="-1">Create account</h2>
        <form data-form="sign-up">
          <label class="field"><span>Username</span><input name="username" required minlength="3" maxlength="30" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]+" title="Letters, numbers, dots, dashes and underscores" autocomplete="username" autocapitalize="none" spellcheck="false" /></label>
          ${this.newPasswordField()}
          <button class="btn" type="submit">Create account</button>
        </form>
        <p class="account-or"><span>or</span></p>
        <button class="btn btn-ghost" type="button" data-action="passkey">Use a passkey instead</button>
        <p class="account-hint">Pick a username first. A passkey signs you in with your fingerprint, face or screen lock, so there is no password to remember.</p>
      </section>
      <p class="account-next">Already have an account? <a href="#sign-in">Sign in</a></p>
    `);
    const finish = ({ recoveryCodes }) => {
      this.signedOut = false;
      this.showRecoveryCodes(recoveryCodes, { done: "Go to my account" });
    };
    this.onSubmit("sign-up", async ({ username, password }) => finish(await callAccount("/sign-up/password", { username: username.value, password: password.value })));
    this.onClick("passkey", async () => {
      const { username } = this.view.querySelector("form").elements;
      if (!username.reportValidity()) return;
      this.checkPasskeys();
      finish(await callAccount("/sign-up", await createPasskey(await callAccount("/sign-up/options", { username: username.value }))));
    });
  }

  checkPasskeys() {
    if (!passkeysWork()) throw new Error("This browser can't use passkeys. Use a password instead.");
  }

  // After a recovery code. It is used up by now, so this is the moment to set a new way in.
  showNewPassword() {
    this.signedOut = false;
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="new-password-title">
        <h2 id="new-password-title" tabindex="-1">Choose a new password</h2>
        <p>You're signed in, and that recovery code is now used up.</p>
        <form data-form="new-password">
          ${this.newPasswordField("New password")}
          <div class="account-actions">
            <button class="btn" type="submit">Save password</button>
            <button class="btn btn-ghost" type="button" data-action="skip">Skip</button>
          </div>
        </form>
      </section>
    `);
    this.onSubmit("new-password", async ({ password }) => {
      await callAccount("/password", { password: password.value });
      await this.load();
      this.say("Your new password is saved, and every other device is signed out.");
    });
    this.onClick("skip", () => this.load());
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
      <p class="account-next">Lost your phone? Start again, choose "Forgot your password", and use a recovery code.</p>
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
    this.onClick("back", async () => this.showSignIn());
  }

  showAccount(account) {
    this.show(html`
      <section class="portal-panel" aria-labelledby="account-title">
        <div class="account-who">
          <span class="account-picture">${account.photo ? profilePhoto(account.photo) : personIcon}</span>
          <div>
            <h2 id="account-title" tabindex="-1">Hello, ${account.name}</h2>
            <p>Member since ${new Date(account.createdAt * 1000).toLocaleDateString("en-US", { dateStyle: "long" })}</p>
          </div>
        </div>
        <div class="account-actions">
          <label class="btn btn-small btn-ghost photo-button">${account.photo ? "Change photo" : "Add a photo"}<input class="visually-hidden" type="file" accept="image/*" data-photo /></label>
          ${account.photo ? html`<button class="btn btn-small btn-ghost" type="button" data-action="remove-photo">Remove photo</button>` : ""}
        </div>
        <p class="account-hint">Only you see your photo.</p>
        <div class="account-actions account-main-actions">
          <a class="btn btn-small" href="${link("account/security/")}">Security settings</a>
          <button class="btn btn-small btn-ghost" type="button" data-action="sign-out">Sign out</button>
        </div>
      </section>
      <p class="account-next">Planning something? <a href="${link("#contact")}">Book a free planning call</a> or <a href="${link("destinations/")}">read the guides</a>.</p>
    `);
    const picker = this.view.querySelector("[data-photo]");
    picker.addEventListener("change", () =>
      this.run(picker, async () => {
        if (!picker.files[0]) return;
        await callAccount("/photo", await squarePhoto(picker.files[0]));
        await this.load();
        this.say("Photo saved.");
      })
    );
    this.onClick("remove-photo", async () => {
      await callAccount("/photo/remove", {});
      await this.load();
      this.say("Photo removed.");
    });
    this.onClick("sign-out", async () => {
      await callAccount("/sign-out", {});
      await this.load();
      this.say("You're signed out.");
    });
  }
}
