// Small helpers shared by the account API: JSON replies, errors, cookies and hashing.

// Room for a long trip plan from the admin page, the largest thing anyone sends.
const MAX_BODY_CHARACTERS = 100000;

// Thrown anywhere in the account code to answer with a message the visitor can read.
export class ApiError extends Error {
  // code is for the page's own script, when it can do something about the error.
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Something typed wrong in one field of a form, so the page can show the message there.
export class FieldError extends ApiError {
  constructor(field, message) {
    super(400, message);
    this.field = field;
  }
}

export function json(body, { status = 200, cookies = [] } = {}) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

export async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_CHARACTERS) throw new ApiError(413, "That is too long.");
  try {
    const body = JSON.parse(text || "{}");
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  throw new ApiError(400, "The request couldn't be read.");
}

// Also used by the contact form.
export const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

// One line of text that may be left empty. what names it in the error, like "home city".
export function optionalText(value, maxLength, what) {
  const text = String(value ?? "").replace(/[\s\p{C}]+/gu, " ").trim();
  if (text.length > maxLength) throw new ApiError(400, `That ${what} is too long. Use up to ${maxLength} characters.`);
  return text;
}

// One line of text that somebody typed. what names it in the error, like "a name for the account".
export function tidyText(value, maxLength, what) {
  const text = String(value ?? "").replace(/[\s\p{C}]+/gu, " ").trim();
  if (!text) throw new ApiError(400, `Enter ${what}.`);
  if (text.length > maxLength) throw new ApiError(400, `That is too long. Use up to ${maxLength} characters.`);
  return text;
}

export function readCookie(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const [key, value] = part.trim().split("=");
    if (key === name) return value || "";
  }
  return "";
}

// The visitor's network. One home or phone has a whole IPv6 block of addresses, so only its first half counts.
export function networkOf(request) {
  const address = request.headers.get("cf-connecting-ip") || "unknown";
  if (!address.includes(":")) return address;
  const [start, end] = address.split("::").map((part) => part.split(":").filter(Boolean));
  const groups = end ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end] : start;
  return groups.slice(0, 4).join(":");
}

// The __Host- names make browsers insist on HTTPS and on this exact address.
// HttpOnly keeps the value away from scripts.
export const makeCookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
export const clearCookie = (name) => makeCookie(name, "", 0);

export const now = () => Math.floor(Date.now() / 1000);

export function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export const randomToken = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

// A plain hash is enough because everything hashed here is long and random, unlike a password.
export async function sha256(text) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}
