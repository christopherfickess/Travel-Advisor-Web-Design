// Calls to /api/account. body is JSON, or a file as a Blob. Failures are thrown with a message that can be shown as it is.
const UNAVAILABLE = "Accounts aren't available right now. Try again later.";

export async function callAccount(path = "", body) {
  let response;
  let answer;
  try {
    response = await fetch(`/api/account${path}`, body && { method: "POST", body: body instanceof Blob ? body : JSON.stringify(body) });
  } catch {
    throw new Error("Something went wrong. Check your connection and try again.");
  }
  try {
    answer = await response.json();
  } catch {
    // Not from the accounts code: Cloudflare refused the request or failed. The number says which.
    throw new Error(`${UNAVAILABLE} (Error ${response.status})`);
  }
  if (!response.ok) throw Object.assign(new Error(answer.error || UNAVAILABLE), { code: answer.code, field: answer.field });
  return answer;
}
