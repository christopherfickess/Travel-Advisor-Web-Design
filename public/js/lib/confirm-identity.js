import { html } from "../core.js";
import { callAccount } from "./account-api.js";
import { checkFields, watchFields } from "./field-errors.js";
import { passwordBox, watchPasswordBoxes } from "./password-box.js";
import { usePasskey } from "./passkeys.js";

const CANCELLED = "Nothing was changed.";

// Asks for the password or passkey again. Does nothing visible for an account
// that only has a passkey, because the device shows its own prompt.
export async function confirmIdentity() {
  const { password, passkey } = await callAccount("/verify/options", {});
  const withPasskey = async () => callAccount("/verify", await usePasskey(passkey));
  if (!password) return withPasskey();
  return new Promise((resolve, reject) => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirm-dialog";
    dialog.setAttribute("aria-labelledby", "confirm-title");
    dialog.innerHTML = String(html`
      <form data-form="confirm">
        <h2 id="confirm-title">Confirm it's you</h2>
        <p>It has been a while since you signed in.</p>
        ${passwordBox()}
        <p class="account-status" role="status"></p>
        <div class="account-actions">
          <button class="btn btn-small" type="submit">Continue</button>
          ${passkey ? html`<button class="btn btn-small btn-ghost" type="button" data-use-passkey>Use a passkey</button>` : ""}
          <button class="btn btn-small btn-ghost" type="button" data-cancel>Cancel</button>
        </div>
      </form>
    `);
    const status = dialog.querySelector(".account-status");
    const attempt = async (check) => {
      status.textContent = "";
      try {
        await check();
        resolve();
        dialog.close();
      } catch (error) {
        status.textContent = error.message;
      }
    };
    const form = dialog.querySelector("form");
    watchFields(form);
    watchPasswordBoxes(form);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!checkFields(form.elements)) return;
      attempt(() => callAccount("/verify/password", { password: form.elements.password.value }));
    });
    dialog.querySelector("[data-use-passkey]")?.addEventListener("click", () => attempt(withPasskey));
    dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
    // Also runs after Escape. Rejecting is harmless once it has been resolved.
    dialog.addEventListener("close", () => {
      dialog.remove();
      reject(new Error(CANCELLED));
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

// For changes that need a recent sign-in: confirms who it is if it has been a
// while, and then carries on with what was asked.
export async function callAccountVerified(path, body) {
  try {
    return await callAccount(path, body);
  } catch (error) {
    if (error.code !== "verify") throw error;
    await confirmIdentity();
    return callAccount(path, body);
  }
}
