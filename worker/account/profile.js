// The email address and optional details of an account. The address is not
// checked, because the free plan can't email customers. So nothing here may be
// used to sign in or to reset a password.
import { EMAIL_PATTERN, FieldError, json, optionalText } from "./http.js";
import { requireSession } from "./sessions.js";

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

// Returns the statement that saves the details.
export function newProfile(env, userId, { email, fullName, phone, city, airport }) {
  return env.DB.prepare("INSERT INTO profiles (user_id, email, full_name, phone, city, airport) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (user_id) DO UPDATE SET email = ?2, full_name = ?3, phone = ?4, city = ?5, airport = ?6")
    .bind(userId, email, fullName, phone, city, airport);
}

// null for an account from before sign-up asked for an email address.
export function readProfile(env, userId) {
  return env.DB.prepare("SELECT email, full_name AS fullName, phone, city, airport FROM profiles WHERE user_id = ?").bind(userId).first();
}

export async function saveProfile(request, env, body) {
  const session = await requireSession(request, env);
  await newProfile(env, session.user_id, checkProfile(body)).run();
  return json({ ok: true });
}
