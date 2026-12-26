// Who is signed in. The browser holds a random token in a cookie, and the
// database holds its hash.
import { ApiError, clearCookie, makeCookie, now, randomToken, readCookie, sha256 } from "./http.js";

export const SESSION_COOKIE = "__Host-session";
const LIFETIME = 30 * 24 * 3600;
// How often "last seen" is written. Every write counts towards the free plan's daily limit.
const SEEN_EVERY = 3600;
// Changes to how an account is signed in to need a sign-in at most this old.
const FRESH_FOR = 10 * 60;

// "Chrome on Windows", from the browser's own description of itself.
export function deviceName(request) {
  const agent = request.headers.get("user-agent") || "";
  const first = (names) => names.find(([pattern]) => pattern.test(agent))?.[1];
  const browser = first([[/Edg(e|A|iOS)?\//, "Edge"], [/OPR\//, "Opera"], [/SamsungBrowser\//, "Samsung Internet"], [/Firefox\/|FxiOS\//, "Firefox"], [/Chrome\/|CriOS\//, "Chrome"], [/Safari\//, "Safari"]]) || "A browser";
  const system = first([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]]) || "an unknown device";
  return `${browser} on ${system}`;
}

// Returns the cookie that signs this browser in.
export async function startSession(request, env, userId) {
  const token = randomToken();
  const time = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?").bind(time, await sha256(readCookie(request, SESSION_COOKIE))),
    env.DB.prepare("INSERT INTO sessions (token_hash, user_id, device, created_at, last_seen_at, verified_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(await sha256(token), userId, deviceName(request), time, time, time, time + LIFETIME),
  ]);
  return makeCookie(SESSION_COOKIE, token, LIFETIME);
}

// The signed-in session with its user's name, or null.
export async function findSession(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const time = now();
  const session = await env.DB.prepare("SELECT sessions.*, users.name AS user_name, users.created_at AS user_created_at FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?")
    .bind(await sha256(token), time)
    .first();
  if (session && time - session.last_seen_at > SEEN_EVERY) {
    await env.DB.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").bind(time, session.token_hash).run();
  }
  return session;
}

export async function requireSession(request, env) {
  const session = await findSession(request, env);
  if (!session) throw new ApiError(401, "Sign in first.", "signed-out");
  return session;
}

// For changes that would let someone at an unlocked computer take over the account.
export async function requireFreshSession(request, env) {
  const session = await requireSession(request, env);
  if (now() - session.verified_at > FRESH_FOR) throw new ApiError(403, "It has been a while since you signed in. Use your passkey again to make this change.", "verify");
  return session;
}

export async function markVerified(env, session) {
  await env.DB.prepare("UPDATE sessions SET verified_at = ? WHERE token_hash = ?").bind(now(), session.token_hash).run();
}

// Returns the cookie that signs this browser out.
export async function endSession(request, env) {
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(readCookie(request, SESSION_COOKIE))).run();
  return clearCookie(SESSION_COOKIE);
}
