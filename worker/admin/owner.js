// Who the site's owner is. Anyone can sign up, so nothing typed on the site makes
// an account the owner: a username or email address proves nothing. The one way in
// is a link sent to the contact form's inbox, opened by the account that asked for
// it. Once there is an owner, nobody can ask again.
import { authenticatorIsOn } from "../account/authenticator.js";
import { ApiError, json, now, randomToken, sha256 } from "../account/http.js";
import { hasPassword } from "../account/passwords.js";
import { findSession, requireFreshSession } from "../account/sessions.js";
import { emailOwner } from "../owner-email.js";

const CLAIM_LIFETIME = 3600;

const findOwner = (env) => env.DB.prepare("SELECT user_id FROM site_owner").first();

export const isOwner = async (env, userId) => (await findOwner(env))?.user_id === userId;

// The admin page holds other people's details, so a password alone isn't enough.
// A passkey already asks for a fingerprint, face or PIN as well as the device.
const hasTwoSteps = async (env, userId) => (await authenticatorIsOn(env, userId)) || !(await hasPassword(env, userId));

// "ok", or the reason the admin page stays closed.
export async function accessState(request, env) {
  const session = await findSession(request, env);
  if (!session) return { state: "signed-out" };
  const owner = await findOwner(env);
  if (!owner) return { state: "no-owner", name: session.user_name };
  if (owner.user_id !== session.user_id) return { state: "not-owner" };
  return (await hasTwoSteps(env, session.user_id)) ? { state: "ok", session } : { state: "needs-two-steps" };
}

// Wraps everything on the admin page, so no part of it can forget to check (see index.js).
export const ownerOnly = (work) => async (request, env, body, ctx) => {
  const { state, session } = await accessState(request, env);
  if (state === "signed-out") throw new ApiError(401, "Sign in first.", "signed-out");
  if (state === "needs-two-steps") throw new ApiError(403, "Turn on the authenticator app first.", "closed");
  if (state !== "ok") throw new ApiError(403, "Only the site's owner can do this.", "closed");
  return work(request, env, body, ctx, session);
};

export async function askToClaim(request, env) {
  const session = await requireFreshSession(request, env);
  if (await findOwner(env)) throw new ApiError(403, "This site has an owner already.");
  if (!env.CONTACT_TO) throw new ApiError(503, "The site's inbox isn't set up yet.");
  // The same limit as the contact form, which can also send email to this inbox.
  const { success: withinLimit } = await env.CONTACT_RATE_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" });
  if (!withinLimit) throw new ApiError(429, "Too many tries. Wait a minute and try again.");
  const token = randomToken();
  await env.DB.prepare("INSERT INTO owner_claims (user_id, token_hash, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET token_hash = ?2, expires_at = ?3")
    .bind(session.user_id, await sha256(token), now() + CLAIM_LIFETIME)
    .run();
  const { origin, host } = new URL(request.url);
  try {
    await emailOwner(env, {
      subject: "Your link to the admin page",
      lines: [
        `The account "${session.user_name}" on ${host} asked to become the owner of the site.`,
        `If that was you, open this link in the browser where you are signed in. It works once, for one hour:\n${origin}/admin/#claim=${token}`,
        "If it wasn't you, ignore this email and nothing happens. Don't forward the link.",
      ],
    });
  } catch (error) {
    console.error("The owner link could not be emailed:", error.code, error.message);
    throw new ApiError(502, "The email couldn't be sent. Try again later.");
  }
  return json({ ok: true });
}

// The link only works for the account that asked. So if a stranger asks and the
// owner clicks by mistake, the stranger gets nothing.
export async function claim(request, env, body) {
  const session = await requireFreshSession(request, env);
  const time = now();
  const [made] = await env.DB.batch([
    env.DB.prepare("INSERT INTO site_owner (id, user_id, since) SELECT 1, user_id, ?3 FROM owner_claims WHERE user_id = ?1 AND token_hash = ?2 AND expires_at > ?3 AND NOT EXISTS (SELECT 1 FROM site_owner)")
      .bind(session.user_id, await sha256(String(body.token)), time),
    env.DB.prepare("DELETE FROM owner_claims WHERE expires_at <= ? OR EXISTS (SELECT 1 FROM site_owner)").bind(time),
  ]);
  if (!made.meta.changes) throw new ApiError(400, "That link has expired, was used already, or was asked for by another account. Ask for a new one.");
  return json({ ok: true });
}
