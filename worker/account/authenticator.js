// Six-digit codes from an authenticator app (TOTP, RFC 6238), as an optional
// second step after the passkey.
import { encode } from "uqr";
import { ApiError, now } from "./http.js";

const STEP_SECONDS = 30;
const SECRET_BYTES = 20;
const ISSUER = "Gredin Travel Advisor";
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(bytes) {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) || []).map((group) => BASE32[parseInt(group.padEnd(5, "0"), 2)]).join("");
}

function fromBase32(text) {
  const bits = [...text].map((letter) => BASE32.indexOf(letter).toString(2).padStart(5, "0")).join("");
  return Uint8Array.from(bits.match(/.{8}/g), (byte) => parseInt(byte, 2));
}

export const stepAt = (seconds) => Math.floor(seconds / STEP_SECONDS);

export async function codeAt(secret, step) {
  const key = await crypto.subtle.importKey("raw", fromBase32(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(step));
  const digest = new DataView(await crypto.subtle.sign("HMAC", key, counter.buffer));
  const offset = digest.getUint8(19) & 0x0f;
  return String((digest.getUint32(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

// The step a code belongs to, or null. One step either way allows for a clock that is a little off.
async function matchingStep(secret, typed) {
  const code = String(typed ?? "").replace(/\s/g, "");
  const current = stepAt(now());
  for (const step of [current, current - 1, current + 1]) if (code === (await codeAt(secret, step))) return step;
  return null;
}

// The code as one SVG path, a square per dark module.
function qrCode(text) {
  const { data, size } = encode(text);
  const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return { size, path };
}

export async function authenticatorIsOn(env, userId) {
  return Boolean(await env.DB.prepare("SELECT 1 FROM authenticators WHERE user_id = ? AND confirmed_at IS NOT NULL").bind(userId).first());
}

// Makes a new secret, which does nothing until confirmAuthenticator gets a right code.
export async function startAuthenticator(env, user) {
  const secret = toBase32(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)));
  const { meta } = await env.DB.prepare(
    "INSERT INTO authenticators (user_id, secret) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET secret = excluded.secret, last_step = 0 WHERE confirmed_at IS NULL"
  ).bind(user.id, secret).run();
  if (!meta.changes) throw new ApiError(400, "An authenticator app is already on. Turn it off first.");
  const link = `otpauth://totp/${encodeURIComponent(`${ISSUER}:${user.name}`)}?${new URLSearchParams({ secret, issuer: ISSUER }).toString().replaceAll("+", "%20")}`;
  return { secret, link, qr: qrCode(link) };
}

async function useCode(env, userId, typed, confirmed) {
  const saved = await env.DB.prepare(`SELECT secret FROM authenticators WHERE user_id = ? AND confirmed_at IS ${confirmed ? "NOT NULL" : "NULL"}`).bind(userId).first();
  const step = saved && (await matchingStep(saved.secret, typed));
  // The update only happens for a code newer than the last one, so two requests can't share a code.
  const { meta } = step ? await env.DB.prepare("UPDATE authenticators SET last_step = ?1, confirmed_at = COALESCE(confirmed_at, ?2) WHERE user_id = ?3 AND secret = ?4 AND last_step < ?1").bind(step, now(), userId, saved.secret).run() : { meta: { changes: 0 } };
  if (!meta.changes) throw new ApiError(400, "That code isn't right. Codes change every 30 seconds, so try the one showing now.");
}

export const confirmAuthenticator = (env, userId, typed) => useCode(env, userId, typed, false);
export const checkAuthenticator = (env, userId, typed) => useCode(env, userId, typed, true);

export async function removeAuthenticator(env, userId) {
  await env.DB.prepare("DELETE FROM authenticators WHERE user_id = ?").bind(userId).run();
}
