// Cloudflare Turnstile, which is free, checks that a person is signing up. The page
// gets a token from it, and this asks Cloudflare whether the token is real. Without
// its two secrets (see tools/setup-cloudflare.mjs) sign-up works without the check.
import { ApiError } from "./http.js";

// What the page needs to show the check, or undefined when it is off.
export const botCheckKey = (env) => (env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : undefined);

export async function requirePerson(request, env, token) {
  if (!botCheckKey(env)) return;
  if (typeof token !== "string" || !token || token.length > 2048) throw new ApiError(400, "The check that you're a person didn't finish. Reload the page and try again.");
  let answer;
  try {
    const response = await fetch(env.TURNSTILE_URL, {
      method: "POST",
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: request.headers.get("cf-connecting-ip") || "" }),
      signal: AbortSignal.timeout(10000),
    });
    answer = await response.json();
  } catch (error) {
    console.error("The bot check didn't answer:", error.message);
    throw new ApiError(503, "We couldn't check that you're a person. Try again in a moment.");
  }
  // The hostname stops tokens that were earned on another site.
  if (answer.success && answer.hostname === new URL(request.url).hostname) return;
  console.warn("Sign-up refused by the bot check:", answer["error-codes"]?.join());
  throw new ApiError(400, "We couldn't confirm that you're a person. Try again.");
}
