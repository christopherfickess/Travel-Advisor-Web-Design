import { usePasskey } from "./passkeys.js";

// Calls to /api/account. Failures are thrown with a message that can be shown as it is.
const UNAVAILABLE = "Accounts aren't available right now. Try again later.";

export async function callAccount(path = "", body) {
  let response;
  let answer;
  try {
    response = await fetch(`/api/account${path}`, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Something went wrong. Check your connection and try again.");
  }
  try {
    answer = await response.json();
  } catch {
    throw new Error(UNAVAILABLE);
  }
  if (!response.ok) throw Object.assign(new Error(answer.error || UNAVAILABLE), { code: answer.code });
  return answer;
}

// For changes that need a recent sign-in: asks for the passkey again if it has
// been a while, and then carries on with what was asked.
export async function callAccountVerified(path, body) {
  try {
    return await callAccount(path, body);
  } catch (error) {
    if (error.code !== "verify") throw error;
    await callAccount("/verify", await usePasskey(await callAccount("/verify/options", {})));
    return callAccount(path, body);
  }
}
