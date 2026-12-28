// Signing out, from the menu on any page or from the account page.
import { callAccount } from "./account-api.js";
import { setAccountHint } from "./account-hint.js";
import { link } from "../core.js";

export async function signOut() {
  await callAccount("/sign-out", {});
  setAccountHint(null);
  // The account page says that it worked. Replacing the page keeps Back from returning to a private one.
  window.location.replace(link("account/#signed-out"));
}

// Makes the menu's "Sign out" button work, also after the menu's links are drawn again.
export function watchSignOut(links, done) {
  links.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-sign-out]");
    if (!button) return;
    const problem = links.querySelector("[role=alert]");
    button.disabled = true;
    problem.textContent = "";
    try {
      await signOut();
      done?.();
    } catch (error) {
      problem.textContent = error.message;
      button.disabled = false;
    }
  });
}
