// The security settings: what can get into the account, and the visitor's own data.
import { deletePlanning, exportPlanning } from "../admin/client.js";
import { authenticatorIsOn, confirmAuthenticator, removeAuthenticator, startAuthenticator } from "./authenticator.js";
import { later, sendAlert } from "./emails.js";
import { ApiError, clearCookie, json, tidyText } from "./http.js";
import { acceptPasskey, askForPasskey, clearChallenge } from "./passkeys.js";
import { acceptPassword, hasPassword, newPassword, replacePassword } from "./passwords.js";
import { readPhoto } from "./photo.js";
import { readProfile } from "./profile.js";
import { newRecoveryCodes } from "./recovery.js";
import { endSession, findSession, markVerified, requireFreshSession, requireSession, SESSION_COOKIE } from "./sessions.js";
import { listTrips } from "./trips.js";

const MAX_LABEL = 40;
// Enough of the stored hash to tell a person's sessions apart. It can't be used to sign in.
const SESSION_ID = "substr(token_hash, 1, 16)";

async function listAccess(env, session) {
  const [passkeys, sessions, codes] = await env.DB.batch([
    env.DB.prepare("SELECT id, label, created_at AS createdAt, last_used_at AS lastUsedAt FROM passkeys WHERE user_id = ? ORDER BY created_at").bind(session.user_id),
    env.DB.prepare(`SELECT ${SESSION_ID} AS id, device, created_at AS createdAt, last_seen_at AS lastSeenAt, token_hash = ? AS current FROM sessions WHERE user_id = ? AND expires_at > unixepoch() ORDER BY current DESC, last_seen_at DESC`).bind(session.token_hash, session.user_id),
    env.DB.prepare("SELECT COUNT(*) AS count FROM recovery_codes WHERE user_id = ? AND used_at IS NULL").bind(session.user_id),
  ]);
  return {
    passkeys: passkeys.results,
    sessions: sessions.results.map((row) => ({ ...row, current: Boolean(row.current) })),
    recoveryCodesLeft: codes.results[0].count,
    hasPassword: await hasPassword(env, session.user_id),
    authenticatorOn: await authenticatorIsOn(env, session.user_id),
  };
}

export async function security(request, env) {
  const session = await findSession(request, env);
  return json(session ? { signedIn: true, ...(await listAccess(env, session)) } : { signedIn: false });
}

// Before a change that matters, when the sign-in is not recent, the visitor uses
// their password or passkey again. This says which of them the account has.
export async function verifyOptions(request, env) {
  const session = await requireSession(request, env);
  const password = await hasPassword(env, session.user_id);
  const { count } = await env.DB.prepare("SELECT COUNT(*) AS count FROM passkeys WHERE user_id = ?").bind(session.user_id).first();
  if (!count) return json({ password, passkey: null });
  const { options, cookie } = await askForPasskey(request, env, "verify");
  return json({ password, passkey: options }, { cookies: [cookie] });
}

export async function verifyPassword(request, env, body) {
  const session = await requireSession(request, env);
  await acceptPassword(request, env, session.user_name, body.password);
  await markVerified(env, session);
  return json({ ok: true });
}

// Adds a password or changes it. Every other device is signed out, in case one of them is why it changed.
export async function setPassword(request, env, body, ctx) {
  const session = await requireFreshSession(request, env);
  const user = { id: session.user_id, name: session.user_name };
  await replacePassword(env, user, await newPassword(env, user, body.password), session.token_hash);
  later(ctx, sendAlert(request, env, user.id, "Your password was changed."));
  return json({ ok: true });
}

export async function removePassword(request, env, body, ctx) {
  const session = await requireFreshSession(request, env);
  const { meta } = await env.DB.prepare("DELETE FROM passwords WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1)").bind(session.user_id).run();
  if (!meta.changes) throw new ApiError(400, "Add a passkey before you remove the password.");
  later(ctx, sendAlert(request, env, session.user_id, "Your password was removed."));
  return json({ ok: true });
}

export async function verify(request, env, body) {
  const session = await requireSession(request, env);
  const userId = await acceptPasskey(request, env, body, "verify");
  if (userId !== session.user_id) throw new ApiError(400, "That passkey belongs to another account.");
  await markVerified(env, session);
  return json({ ok: true }, { cookies: [clearChallenge()] });
}

export async function renamePasskey(request, env, body) {
  const session = await requireSession(request, env);
  const label = tidyText(body.label, MAX_LABEL, "a name for the passkey");
  const { meta } = await env.DB.prepare("UPDATE passkeys SET label = ? WHERE id = ? AND user_id = ?").bind(label, String(body.id), session.user_id).run();
  if (!meta.changes) throw new ApiError(404, "That passkey isn't on this account any more.");
  return json({ ok: true });
}

// Without a password the last passkey stays, or backup codes would be the only way in.
export async function removePasskey(request, env, body) {
  const session = await requireFreshSession(request, env);
  const { meta } = await env.DB.prepare("DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2 AND ((SELECT COUNT(*) FROM passkeys WHERE user_id = ?2) > 1 OR EXISTS (SELECT 1 FROM passwords WHERE user_id = ?2))").bind(String(body.id), session.user_id).run();
  if (!meta.changes) throw new ApiError(400, "This is the only way to sign in to the account. Add a password or another passkey first.");
  return json({ ok: true });
}

export async function endOneSession(request, env, body) {
  const session = await requireSession(request, env);
  await env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND ${SESSION_ID} = ?`).bind(session.user_id, String(body.id)).run();
  return json({ ok: true });
}

// Also drops sign-ins that are halfway through.
export async function signOutEverywhere(request, env) {
  const session = await requireSession(request, env);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(session.user_id),
    env.DB.prepare("DELETE FROM challenges WHERE user_id = ?").bind(session.user_id),
  ]);
  return json({ ok: true }, { cookies: [clearCookie(SESSION_COOKIE)] });
}

export async function replaceRecoveryCodes(request, env) {
  const session = await requireFreshSession(request, env);
  const { codes, inserts } = await newRecoveryCodes(env, session.user_id);
  await env.DB.batch([env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(session.user_id), ...inserts]);
  return json({ recoveryCodes: codes });
}

export async function setUpAuthenticator(request, env) {
  const session = await requireFreshSession(request, env);
  return json(await startAuthenticator(env, { id: session.user_id, name: session.user_name }));
}

export async function turnOnAuthenticator(request, env, body) {
  const session = await requireFreshSession(request, env);
  await confirmAuthenticator(env, session.user_id, body.code);
  return json({ ok: true });
}

export async function turnOffAuthenticator(request, env, body, ctx) {
  const session = await requireFreshSession(request, env);
  await removeAuthenticator(env, session.user_id);
  later(ctx, sendAlert(request, env, session.user_id, "Your authenticator app was turned off."));
  return json({ ok: true });
}

// Everything the account holds, except the secrets: keys, hashes and the app's secret.
export async function downloadData(request, env) {
  const session = await requireSession(request, env);
  const access = await listAccess(env, session);
  const photo = await readPhoto(env, session.user_id);
  const { trips, requests } = await listTrips(env, session.user_id);
  const asDate = (seconds) => new Date(seconds * 1000).toISOString();
  const withDates = ({ id, current, createdAt, lastUsedAt, lastSeenAt, ...rest }) => ({ ...rest, created: asDate(createdAt), lastUsed: asDate(lastUsedAt ?? lastSeenAt) });
  return json({
    username: session.user_name,
    details: await readProfile(env, session.user_id),
    photo: photo ? `data:${photo.type};base64,${Buffer.from(photo.data).toString("base64")}` : null,
    created: asDate(session.user_created_at),
    passkeys: access.passkeys.map(withDates),
    signedInDevices: access.sessions.map(withDates),
    hasPassword: access.hasPassword,
    unusedRecoveryCodes: access.recoveryCodesLeft,
    authenticatorApp: access.authenticatorOn,
    savedTrips: trips.map(({ guide, dates, notes, createdAt }) => ({ guide, dates, notes, saved: asDate(createdAt) })),
    pastRequests: requests.map(({ id, createdAt, ...rest }) => ({ ...rest, sent: asDate(createdAt) })),
    ...(await exportPlanning(env, session.user_id)),
  });
}

// Everything else that belongs to the user goes with it (ON DELETE CASCADE).
export async function deleteAccount(request, env) {
  const session = await requireFreshSession(request, env);
  const cookie = await endSession(request, env);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE user_id = ?").bind(session.user_id),
    ...deletePlanning(env, session.user_id),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(session.user_id),
  ]);
  return json({ ok: true }, { cookies: [cookie] });
}
