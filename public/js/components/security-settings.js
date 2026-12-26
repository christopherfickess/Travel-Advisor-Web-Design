import { html, link } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { setAccountHint } from "../lib/account-hint.js";
import { callAccountVerified } from "../lib/confirm-identity.js";
import { createPasskey, passkeysWork } from "../lib/passkeys.js";
import { AccountView } from "./account-view.js";

const day = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-US", { dateStyle: "medium" });

// <gta-security>
// The security settings of the signed-in account: passkeys, signed-in devices,
// authenticator app, recovery codes, and the visitor's own data.
export class SecuritySettings extends AccountView {
  static tag = "gta-security";

  async load() {
    const settings = await callAccount("/security");
    if (settings.signedIn) this.showSettings(settings);
    else this.showSignedOut();
  }

  // Shows the settings again after a change, with a line saying what was done.
  async reload(message) {
    await this.load();
    this.say(message);
  }

  showSignedOut() {
    setAccountHint(null);
    this.show(
      html`
        <section class="portal-panel" aria-labelledby="signed-out-title">
          <h2 id="signed-out-title" tabindex="-1">You're signed out</h2>
          <p>Sign in to see your security settings.</p>
          <a class="btn" href="${link("account/#sign-in")}">Go to sign in</a>
        </section>
      `,
      { focus: false }
    );
  }

  showSettings({ hasPassword, passkeys, sessions, recoveryCodesLeft, authenticatorOn }) {
    const canRemovePasskey = hasPassword || passkeys.length > 1;
    this.show(
      html`
        <div class="security-grid">
          <section class="portal-panel" aria-labelledby="password-title">
            <h2 id="password-title" tabindex="-1">Password</h2>
            <p>${hasPassword ? "Changing it signs out your other devices." : "You sign in with a passkey and have no password. You can add one as another way in."}</p>
            <details>
              <summary>${hasPassword ? "Change password" : "Add a password"}</summary>
              <form data-form="password">
                ${this.newPasswordField("New password")}
                <div class="account-actions">
                  <button class="btn btn-small" type="submit">Save password</button>
                  ${hasPassword && passkeys.length ? html`<button class="btn btn-small btn-ghost" type="button" data-action="remove-password">Use passkeys only</button>` : ""}
                </div>
              </form>
            </details>
          </section>

          <section class="portal-panel" aria-labelledby="passkeys-title">
            <h2 id="passkeys-title">Passkeys</h2>
            <p>${passkeys.length ? "Each device or password manager that can sign in without a password." : "Sign in with your fingerprint, face or screen lock instead of typing a password."}</p>
            <ul class="security-list">
              ${passkeys.map(
                (passkey, index) => html`
                  <li>
                    <p class="security-what">${passkey.label}</p>
                    <p class="security-when">Added ${day(passkey.createdAt)}, last used ${day(passkey.lastUsedAt)}</p>
                    <details>
                      <summary>Rename or remove<span class="visually-hidden"> ${passkey.label}</span></summary>
                      <form data-form="rename-${index}">
                        <label class="field"><span>Name</span><input name="label" value="${passkey.label}" required maxlength="40" autocomplete="off" /></label>
                        <div class="account-actions">
                          <button class="btn btn-small" type="submit">Save name</button>
                          ${canRemovePasskey ? html`<button class="btn btn-small btn-ghost" type="button" data-action="remove-${index}">Remove this passkey</button>` : ""}
                        </div>
                        ${canRemovePasskey ? "" : html`<p class="security-when">This is your only way to sign in, so it can't be removed.</p>`}
                      </form>
                    </details>
                  </li>`
              )}
            </ul>
            <button class="btn btn-small" type="button" data-action="add-passkey">Add a passkey on this device</button>
          </section>

          <section class="portal-panel" aria-labelledby="devices-title">
            <h2 id="devices-title">Signed-in devices</h2>
            <p>If you don't recognize one, sign it out and change your password.</p>
            <ul class="security-list">
              ${sessions.map(
                (session, index) => html`
                  <li class="security-row">
                    <div>
                      <p class="security-what">${session.device}</p>
                      <p class="security-when">${session.current ? "This device" : html`Last seen ${day(session.lastSeenAt)}`}</p>
                    </div>
                    ${session.current ? "" : html`<button class="btn btn-small btn-ghost" type="button" data-action="end-${index}">Sign out<span class="visually-hidden"> ${session.device}</span></button>`}
                  </li>`
              )}
            </ul>
            <button class="btn btn-small" type="button" data-action="everywhere">Sign out everywhere</button>
          </section>

          <section class="portal-panel" aria-labelledby="app-title">
            <h2 id="app-title">Authenticator app</h2>
            <p>${
              authenticatorOn
                ? "On. After your password or passkey, signing in also asks for a code from your app."
                : "Off. Turn it on to be asked for a code from an app like Google Authenticator after your password or passkey."
            }</p>
            <button class="btn btn-small${authenticatorOn ? " btn-ghost" : ""}" type="button" data-action="app">${authenticatorOn ? "Turn it off" : "Set it up"}</button>
          </section>

          <section class="portal-panel" aria-labelledby="recovery-title">
            <h2 id="recovery-title">Recovery codes</h2>
            <p>${recoveryCodesLeft} of 10 left. Each one signs you in once without a password, passkey or app, so keep them private. Making new codes cancels the old ones.</p>
            <button class="btn btn-small" type="button" data-action="codes">Make new codes</button>
          </section>

          <section class="portal-panel security-data" aria-labelledby="data-title">
            <h2 id="data-title">Your data</h2>
            <p>Download everything this account holds, or delete it for good.</p>
            <button class="btn btn-small btn-ghost" type="button" data-action="download-data">Download my data</button>
            <details>
              <summary>Delete this account</summary>
              <form data-form="delete">
                <p>This removes the account and everything in it at once. It can't be undone.</p>
                <label class="account-check"><input type="checkbox" required /><span>I want to delete this account</span></label>
                <button class="btn btn-small btn-danger" type="submit">Delete account</button>
              </form>
            </details>
          </section>
        </div>
      `,
      { focus: false }
    );

    this.onSubmit("password", async ({ password }) => {
      await callAccountVerified("/password", { password: password.value });
      await this.reload("Password saved.");
    });
    this.onClick("remove-password", async () => {
      await callAccountVerified("/password/remove", {});
      await this.reload("Your password is removed. You sign in with a passkey now.");
    });
    this.onClick("add-passkey", async () => {
      if (!passkeysWork()) throw new Error("This browser can't use passkeys.");
      await callAccountVerified("/passkeys", await createPasskey(await callAccountVerified("/passkeys/options", {})));
      await this.reload("Passkey added. You can sign in with it from now on.");
    });
    passkeys.forEach(({ id }, index) => {
      this.onSubmit(`rename-${index}`, async ({ label }) => {
        await callAccount("/passkeys/rename", { id, label: label.value });
        await this.reload("Name saved.");
      });
      this.onClick(`remove-${index}`, async () => {
        await callAccountVerified("/passkeys/remove", { id });
        await this.reload("Passkey removed. It no longer works here, but you may still see it in that device's password manager.");
      });
    });
    sessions.forEach(({ id }, index) =>
      this.onClick(`end-${index}`, async () => {
        await callAccount("/sessions/end", { id });
        await this.reload("That device is signed out.");
      })
    );
    this.onClick("everywhere", async () => {
      await callAccount("/sign-out-everywhere", {});
      this.showSignedOut();
      this.say("Every device is signed out, including this one.");
    });
    this.onClick("app", async () => {
      if (!authenticatorOn) return this.showAppSetup(await callAccountVerified("/authenticator/setup", {}));
      await callAccountVerified("/authenticator/turn-off", {});
      await this.reload("The authenticator app is off. You can delete the entry in the app.");
    });
    this.onClick("codes", async () => {
      const { recoveryCodes } = await callAccountVerified("/recovery-codes", {});
      this.showRecoveryCodes(recoveryCodes, { done: "Back to security settings" });
    });
    this.onClick("download-data", async () => this.save("gredin-account.json", "application/json", JSON.stringify(await callAccount("/data"), null, 2)));
    this.onSubmit("delete", async () => {
      await callAccountVerified("/delete", {});
      this.showSignedOut();
      this.say("Your account and everything in it is deleted. You can also remove the passkey from your device's password manager.");
    });
  }

  showAppSetup({ secret, link: appLink, qr }) {
    this.show(html`
      <section class="portal-panel" aria-labelledby="setup-title">
        <h2 id="setup-title" tabindex="-1">Set up your authenticator app</h2>
        <ol class="setup-steps">
          <li>
            <p>Scan this with the app. On your phone already? <a href="${appLink}">Open it in the app</a>.</p>
            <svg class="setup-qr" viewBox="0 0 ${qr.size} ${qr.size}" role="img" aria-label="QR code for your authenticator app"><path d="${qr.path}" /></svg>
            <p>Or type this key: <code class="setup-key">${secret.match(/.{1,4}/g).join(" ")}</code></p>
          </li>
          <li>
            <form data-form="app-code">
              <label class="field"><span>Then enter the six digits it shows</span><input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" title="The code is six digits." maxlength="7" /></label>
              <div class="account-actions">
                <button class="btn" type="submit">Turn it on</button>
                <button class="btn btn-ghost" type="button" data-action="cancel">Cancel</button>
              </div>
            </form>
          </li>
        </ol>
      </section>
    `);
    this.onSubmit("app-code", async ({ code }) => {
      await callAccountVerified("/authenticator/turn-on", { code: code.value });
      await this.reload("The authenticator app is on. If you lose it, a recovery code still signs you in.");
    });
    this.onClick("cancel", () => this.load());
  }
}
