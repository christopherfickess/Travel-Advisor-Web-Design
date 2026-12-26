// The security settings: what can get into the account, and the visitor's own data.
import { authenticatorIsOn, confirmAuthenticator, removeAuthenticator, startAuthenticator } from "./authenticator.js";
import { ApiError, clearCookie, json, tidyText } from "./http.js";
import { acceptPasskey, askForPasskey, clearChallenge } from "./passkeys.js";
import { newRecoveryCodes } from "./recovery.js";
import { endSession, findSession, markVerified, requireFreshSession, requireSession, SESSION_COOKIE } from "./sessions.js";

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
    authenticatorOn: await authenticatorIsOn(env, session.user_id),
  };
}

export async function security(request, env) {
  const session = await findSession(request, env);
  return json(session ? { signedIn: true, ...(await listAccess(env, session)) } : { signedIn: false });
}

// Asks for the passkey again before a change that matters, when the sign-in is not recent.
export async function verifyOptions(request, env) {
  await requireSession(request, env);
  const { options, cookie } = await askForPasskey(request, env, "verify");
  return json(options, { cookies: [cookie] });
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

// The last passkey stays, or recovery codes would be the only way in.
export async function removePasskey(request, env, body) {
  const session = await requireFreshSession(request, env);
  const { meta } = await env.DB.prepare("DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2 AND (SELECT COUNT(*) FROM passkeys WHERE user_id = ?2) > 1").bind(String(body.id), session.user_id).run();
  if (!meta.changes) throw new ApiError(400, "This is the only passkey on the account. Add another one before you remove it.");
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

export async function turnOffAuthenticator(request, env) {
  const session = await requireFreshSession(request, env);
  await removeAuthenticator(env, session.user_id);
  return json({ ok: true });
}

// Everything the account holds, except the secrets: keys, hashes and the app's secret.
export async function downloadData(request, env) {
  const session = await requireSession(request, env);
  const access = await listAccess(env, session);
  const asDate = (seconds) => new Date(seconds * 1000).toISOString();
  const withDates = ({ id, current, createdAt, lastUsedAt, lastSeenAt, ...rest }) => ({ ...rest, created: asDate(createdAt), lastUsed: asDate(lastUsedAt ?? lastSeenAt) });
  return json({
    name: session.user_name,
    created: asDate(session.user_created_at),
    passkeys: access.passkeys.map(withDates),
    signedInDevices: access.sessions.map(withDates),
    unusedRecoveryCodes: access.recoveryCodesLeft,
    authenticatorApp: access.authenticatorOn,
  });
}

// Everything else that belongs to the user goes with it (ON DELETE CASCADE).
export async function deleteAccount(request, env) {
  const session = await requireFreshSession(request, env);
  const cookie = await endSession(request, env);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE user_id = ?").bind(session.user_id),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(session.user_id),
  ]);
  return json({ ok: true }, { cookies: [cookie] });
}
