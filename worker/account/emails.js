// Emails about an account, sent with Resend: a PIN to confirm the address, a
// link to reset the password, and alerts. Without the RESEND_API_KEY secret none
// are sent, and everything else keeps working.
import { ApiError, FieldError, networkOf, now, randomToken, sha256 } from "./http.js";
import { deviceName } from "./sessions.js";

const HOUR = 3600;
const DAY = 24 * HOUR;
const PIN_LIFETIME = HOUR / 2;
const PIN_TRIES = 5;
const PER_HOUR = 4;
// PINs and reset links that one network can ask for in a day.
const PER_NETWORK = 10;
// Resend's free plan sends 100 emails a day. Each kind stops at its own total for the
// day, so a flood of sign-ups can't use up what resets and alerts need.
const DAILY_TOTAL = { confirm: 50, reset: 75, trip: 85, alert: 95 };

export const emailIsOn = (env) => Boolean(env.RESEND_API_KEY);

// Carries on after the visitor has their answer. A failure is only logged.
export function later(ctx, work) {
  ctx.waitUntil(work.catch((error) => console.error("Account email failed:", error.message)));
}

// Counting and checking in one statement means many at once can't slip past the limits.
async function countSend(request, env, kind, to) {
  const time = now();
  const [, counted] = await env.DB.batch([
    env.DB.prepare("DELETE FROM email_sends WHERE sent_at <= ?").bind(time - DAY),
    env.DB.prepare(
      `INSERT INTO email_sends (kind, address_hash, sent_at, network_hash) SELECT ?1, ?2, ?3, ?7
       WHERE (SELECT COUNT(*) FROM email_sends) < ?4
       AND (?1 = 'alert' OR (SELECT COUNT(*) FROM email_sends WHERE address_hash = ?2 AND kind = ?1 AND sent_at > ?5) < ?6)
       AND (?1 IN ('alert', 'trip') OR (SELECT COUNT(*) FROM email_sends WHERE network_hash = ?7 AND kind NOT IN ('alert', 'trip')) < ?8)`
    ).bind(kind, await sha256(to.toLowerCase()), time, DAILY_TOTAL[kind], time - HOUR, PER_HOUR, await sha256(networkOf(request)), PER_NETWORK),
  ]);
  if (!counted.meta.changes) throw new ApiError(429, "Several emails were sent already. Look in your spam folder, or try again later.");
}

export const escapeHtml = (text) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

// Hands one email to Resend. from is the name it comes from.
export async function deliver(env, { from, to, replyTo, subject, text, html, headers }) {
  const response = await fetch(env.RESEND_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json", "user-agent": "travel-advisor" },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ from: `${from} <${env.ACCOUNT_FROM}>`, to: [to], reply_to: replyTo, subject, text, html, headers }),
  });
  if (response.ok) return;
  // The answer can repeat the address, so only its short name is logged.
  const { name } = await response.json().catch(() => ({}));
  console.error("Resend refused an email:", response.status, name);
  throw new ApiError(502, name === "daily_quota_exceeded" ? "Today's free emails are used up. Try again tomorrow." : "The email couldn't be sent. Try again later.");
}

// Plain words and at most one link, with the reason for the email: spam filters distrust anything else.
async function send(request, env, kind, { to, subject, paragraphs, link, before }) {
  await countSend(request, env, kind, to);
  await before?.();
  const ending = "This is an automatic email from Gredin Travel Advisor, a demo site. Replies to it aren't read.";
  const [first, ...rest] = paragraphs;
  await deliver(env, {
    from: "Gredin Travel Advisor",
    to,
    subject,
    text: [first, ...(link ? [`${link.label}:\n${link.url}`] : []), ...rest, ending].join("\n\n"),
    html: [
      `<p>${escapeHtml(first)}</p>`,
      ...(link ? [`<p><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`] : []),
      ...rest.map((text) => `<p>${escapeHtml(text)}</p>`),
      `<p><small>${escapeHtml(ending)}</small></p>`,
    ].join("\n"),
  });
}

// Six digits, each as likely as any other.
function newPin() {
  const [number] = crypto.getRandomValues(new Uint32Array(1));
  return number < 4294000000 ? String(number % 1000000).padStart(6, "0") : newPin();
}
const hashPin = (userId, pin) => sha256(`${userId}:${pin}`);

export async function sendPin(request, env, { id, name }, email) {
  const pin = newPin();
  await send(request, env, "confirm", {
    to: email,
    subject: `${pin} is your PIN for Gredin Travel Advisor`,
    paragraphs: [
      `Your PIN is ${pin}. Type it on ${new URL(request.url).host} to confirm this address for the account "${name}".`,
      "It works for 30 minutes. We never ask for it by phone or message.",
      "If you didn't ask for this, ignore this email and nothing happens.",
    ],
    // Saved before the email goes out, so a quick reader never finds it missing.
    before: async () =>
      env.DB.prepare("INSERT INTO email_pins (user_id, email, pin_hash, expires_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (user_id) DO UPDATE SET email = ?2, pin_hash = ?3, tries = 0, expires_at = ?4")
        .bind(id, email, await hashPin(id, pin), now() + PIN_LIFETIME)
        .run(),
  });
}

// Returns the address the PIN was sent to.
export async function acceptPin(env, userId, typed) {
  // Counts the try before checking it, so many at once can't slip past the limit.
  const waiting = await env.DB.prepare("UPDATE email_pins SET tries = tries + 1 WHERE user_id = ? AND expires_at > ? AND tries < ? RETURNING email, pin_hash")
    .bind(userId, now(), PIN_TRIES)
    .first();
  if (!waiting) throw new FieldError("code", "That PIN has expired or was tried too often. Send a new one.");
  if (waiting.pin_hash !== (await hashPin(userId, String(typed ?? "").replace(/\D/g, "")))) throw new FieldError("code", "That PIN isn't right. Use the one in the newest email.");
  return waiting.email;
}

// The token goes after a #, which browsers never send to a server, so it stays out of logs.
async function makeResetLink(request, env, userId) {
  const token = randomToken();
  const time = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM reset_links WHERE expires_at <= ?").bind(time),
    env.DB.prepare("INSERT INTO reset_links (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), userId, time + HOUR),
  ]);
  return `${new URL(request.url).origin}/account/#reset=${token}`;
}

export async function findResetLink(env, token) {
  const link = await env.DB.prepare("SELECT token_hash, user_id, users.name AS user_name FROM reset_links JOIN users ON users.id = user_id WHERE token_hash = ? AND expires_at > ?")
    .bind(await sha256(String(token)), now())
    .first();
  if (!link) throw new ApiError(400, "That link has expired or was used already. Ask for a new one.");
  return link;
}

export async function sendReset(request, env, { id, name, email }) {
  await send(request, env, "reset", {
    to: email,
    subject: "Reset your password",
    paragraphs: [
      `Someone, hopefully you, asked to reset the password of the account "${name}" on ${new URL(request.url).host}.`,
      "The link works once, for one hour.",
      "If this wasn't you, ignore this email. Your password stays the same.",
    ],
    link: { label: "Choose a new password", url: await makeResetLink(request, env, id) },
  });
}

// Tells the owner about a change, at their confirmed address. what is a sentence, like "Your password was changed."
export async function sendAlert(request, env, userId, what, address) {
  if (!emailIsOn(env)) return;
  const user = await env.DB.prepare("SELECT name, CASE WHEN confirmed_at IS NOT NULL THEN email END AS email FROM users LEFT JOIN profiles ON profiles.user_id = users.id WHERE users.id = ?").bind(userId).first();
  const to = address ?? user?.email;
  if (!user || !to) return;
  const time = new Date().toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
  await send(request, env, "alert", {
    to,
    subject: what.replace(/\.$/, ""),
    paragraphs: [
      `${what} This is about the account "${user.name}" on ${new URL(request.url).host}. It happened on ${time} UTC, from ${deviceName(request)}.`,
      "If this was you, there is nothing to do.",
      "If it wasn't, change your password and choose \"Sign out everywhere\" in your security settings. If you can't get in, use \"Forgot your password\" or a backup code.",
    ],
    link: { label: "Open your security settings", url: `${new URL(request.url).origin}/account/security/` },
  });
}

// Tells a client about their trip. what is a few words, like "Your trip plan is ready".
export async function sendTripNews(request, env, { to, what, title, tripId }) {
  if (!emailIsOn(env)) return;
  const { host, origin } = new URL(request.url);
  await send(request, env, "trip", {
    to,
    subject: what,
    paragraphs: [`${what}. It is about "${title}", in your account on ${host}.`, "Sign in to see it. You can answer your advisor on the same page."],
    link: { label: "Open your trip", url: `${origin}/account/trip/#${tripId}` },
  });
}
