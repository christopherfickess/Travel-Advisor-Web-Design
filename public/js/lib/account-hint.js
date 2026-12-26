// Remembers in this browser that someone is signed in, and which photo they use,
// so the header can show it without asking the server on every page. It is only
// for looks: the server decides who is signed in.
const KEY = "gredin-account";

// { photo } when signed in, or null.
export function accountHint() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function setAccountHint(hint) {
  try {
    if (hint) localStorage.setItem(KEY, JSON.stringify(hint));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage can be turned off. The header then shows the signed-out icon.
  }
  document.dispatchEvent(new Event("account-hint"));
}
