// The email address and optional details of an account. Only a confirmed address
// may be used to sign in or to reset a password (see emails.js).
import { acceptPin, emailIsOn, later, sendAlert, sendPin } from "./emails.js";
import { ApiError, EMAIL_PATTERN, FieldError, json, now, optionalText } from "./http.js";
import { requireFreshSession, requireSession } from "./sessions.js";

const PHONE_PATTERN = /^\+?[0-9 ().-]{7,24}$/;

// Checks what was typed on the sign-up form or on the account page.
export function checkProfile(typed) {
  const email = optionalText(typed.email, 254, "email address");
  if (!EMAIL_PATTERN.test(email)) throw new FieldError("email", "Enter a valid email address.");
  const phone = optionalText(typed.phone, 25, "phone number");
  if (phone && !PHONE_PATTERN.test(phone)) throw new FieldError("phone", "Enter a phone number with digits only, like +1 555 010 0199, or leave it empty.");
  return {
    email,
    fullName: optionalText(typed.fullName, 100, "full name"),
    phone,
    city: optionalText(typed.city, 100, "home city"),
    airport: optionalText(typed.airport, 100, "preferred airport"),
  };
}

// Returns the statement that saves the details. A different address has to be confirmed again.
export function newProfile(env, userId, { email, fullName, phone, city, airport }) {
  return env.DB.prepare("INSERT INTO profiles (user_id, email, full_name, phone, city, airport) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (user_id) DO UPDATE SET confirmed_at = CASE WHEN lower(email) = lower(?2) THEN confirmed_at END, email = ?2, full_name = ?3, phone = ?4, city = ?5, airport = ?6")
    .bind(userId, email, fullName, phone, city, airport);
}

// null for an account from before sign-up asked for an email address.
export async function readProfile(env, userId) {
  const profile = await env.DB.prepare("SELECT email, confirmed_at IS NOT NULL AS emailConfirmed, full_name AS fullName, phone, city, airport FROM profiles WHERE user_id = ?").bind(userId).first();
  return profile && { ...profile, emailConfirmed: Boolean(profile.emailConfirmed) };
}

export async function saveProfile(request, env, body, ctx) {
  let session = await requireSession(request, env);
  const profile = checkProfile(body);
  const before = await readProfile(env, session.user_id);
  const newAddress = before?.email.toLowerCase() !== profile.email.toLowerCase();
  // The address can reset the password, so changing it needs a recent sign-in.
  if (newAddress) session = await requireFreshSession(request, env);
  await env.DB.batch([
    newProfile(env, session.user_id, profile),
    ...(newAddress ? [env.DB.prepare("DELETE FROM email_pins WHERE user_id = ?").bind(session.user_id), env.DB.prepare("DELETE FROM reset_links WHERE user_id = ?").bind(session.user_id)] : []),
  ]);
  const pinSent = newAddress && emailIsOn(env);
  if (pinSent) later(ctx, sendPin(request, env, { id: session.user_id, name: session.user_name }, profile.email));
  if (newAddress && before?.emailConfirmed) later(ctx, sendAlert(request, env, session.user_id, "Your email address was changed.", before.email));
  return json({ ok: true, pinSent });
}

export async function resendPin(request, env) {
  const session = await requireSession(request, env);
  const profile = await readProfile(env, session.user_id);
  if (!profile) throw new ApiError(400, "Add an email address first.");
  if (profile.emailConfirmed) throw new ApiError(400, "Your email address is confirmed already.");
  if (!emailIsOn(env)) throw new ApiError(503, "This site can't send emails yet.");
  await sendPin(request, env, { id: session.user_id, name: session.user_name }, profile.email);
  return json({ ok: true });
}

// The PIN only works in the account it was sent for. So if somebody signs up with
// your address, nothing you click can tie it to their account.
export async function confirmEmail(request, env, body) {
  const session = await requireSession(request, env);
  const email = await acceptPin(env, session.user_id, body.code);
  try {
    await env.DB.batch([
      env.DB.prepare("UPDATE profiles SET confirmed_at = ? WHERE user_id = ? AND email = ?").bind(now(), session.user_id, email),
      env.DB.prepare("DELETE FROM email_pins WHERE user_id = ?").bind(session.user_id),
    ]);
  } catch (error) {
    if (/UNIQUE constraint failed/.test(error.message)) throw new ApiError(400, "That address is confirmed on another account already. Use a different one here.");
    throw error;
  }
  return json({ ok: true });
}
