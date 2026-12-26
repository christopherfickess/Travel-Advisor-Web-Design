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
  if (!response.ok) throw new Error(answer.error || UNAVAILABLE);
  return answer;
}
