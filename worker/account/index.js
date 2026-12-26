// /api/account: the demo customer accounts. Reading is GET, everything else is POST.
import { authenticatorIsOn, checkAuthenticator } from "./authenticator.js";
import { ApiError, json, now, readJson, tidyText } from "./http.js";
import { acceptNewPasskey, acceptPasskey, askForNewPasskey, askForPasskey, clearChallenge, countCodeTry, finishCode, newUserId, waitForCode } from "./passkeys.js";
import { newRecoveryCodes, useRecoveryCode } from "./recovery.js";
import * as settings from "./security.js";
import { endSession, findSession, requireFreshSession, startSession } from "./sessions.js";

const MAX_NAME = 40;

async function overview(request, env) {
  const session = await findSession(request, env);
  if (!session) return json({ signedIn: false });
  const counts = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) AS passkeys, (SELECT COUNT(*) FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL) AS codes")
    .bind(session.user_id)
    .first();
  return json({ signedIn: true, name: session.user_name, createdAt: session.user_created_at, passkeys: counts.passkeys, recoveryCodesLeft: counts.codes });
}

async function signUpOptions(request, env, body) {
  const { options, cookie } = await askForNewPasskey(request, env, "sign-up", { id: newUserId(), name: tidyText(body.name, MAX_NAME, "a name for the account") });
  return json(options, { cookies: [cookie] });
}

// The account is only created once its passkey works, so nothing is left behind by a sign-up that was given up.
async function signUp(request, env, body) {
  const { user, insert } = await acceptNewPasskey(request, env, "sign-up", body);
  const { codes, inserts } = await newRecoveryCodes(env, user.id);
  await env.DB.batch([env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)").bind(user.id, user.name, now()), insert, ...inserts]);
  return json({ recoveryCodes: codes }, { cookies: [await startSession(request, env, user.id), clearChallenge()] });
}

async function signInOptions(request, env) {
  const { options, cookie } = await askForPasskey(request, env, "sign-in");
  return json(options, { cookies: [cookie] });
}

async function signIn(request, env, body) {
  const userId = await acceptPasskey(request, env, body, "sign-in");
  if (await authenticatorIsOn(env, userId)) return json({ needsCode: true }, { cookies: [await waitForCode(env, userId)] });
  return json({ ok: true }, { cookies: [await startSession(request, env, userId), clearChallenge()] });
}

async function signInCode(request, env, body) {
  const userId = await countCodeTry(request, env);
  await checkAuthenticator(env, userId, body.code);
  await finishCode(request, env);
  return json({ ok: true }, { cookies: [await startSession(request, env, userId), clearChallenge()] });
}

// Works without the authenticator app, because a lost phone usually takes that with it.
async function recover(request, env, body) {
  const userId = await useRecoveryCode(env, body.code);
  return json({ ok: true }, { cookies: [await startSession(request, env, userId)] });
}

async function signOut(request, env) {
  return json({ ok: true }, { cookies: [await endSession(request, env)] });
}

async function addPasskeyOptions(request, env) {
  const session = await requireFreshSession(request, env);
  const { options, cookie } = await askForNewPasskey(request, env, "add", { id: session.user_id, name: session.user_name });
  return json(options, { cookies: [cookie] });
}

async function addPasskey(request, env, body) {
  const session = await requireFreshSession(request, env);
  const { user, insert } = await acceptNewPasskey(request, env, "add", body);
  // The browser may have signed in to another account since it asked.
  if (user.id !== session.user_id) throw new ApiError(400, "That passkey was for another account. Try again.");
  await insert.run();
  return json({ ok: true }, { cookies: [clearChallenge()] });
}

const ROUTES = {
  "GET /api/account": overview,
  "POST /api/account/sign-up/options": signUpOptions,
  "POST /api/account/sign-up": signUp,
  "POST /api/account/sign-in/options": signInOptions,
  "POST /api/account/sign-in": signIn,
  "POST /api/account/sign-in/code": signInCode,
  "POST /api/account/recover": recover,
  "POST /api/account/sign-out": signOut,
  "POST /api/account/passkeys/options": addPasskeyOptions,
  "POST /api/account/passkeys": addPasskey,
  "GET /api/account/security": settings.security,
  "GET /api/account/data": settings.downloadData,
  "POST /api/account/verify/options": settings.verifyOptions,
  "POST /api/account/verify": settings.verify,
  "POST /api/account/passkeys/rename": settings.renamePasskey,
  "POST /api/account/passkeys/remove": settings.removePasskey,
  "POST /api/account/sessions/end": settings.endOneSession,
  "POST /api/account/sign-out-everywhere": settings.signOutEverywhere,
  "POST /api/account/recovery-codes": settings.replaceRecoveryCodes,
  "POST /api/account/authenticator/setup": settings.setUpAuthenticator,
  "POST /api/account/authenticator/turn-on": settings.turnOnAuthenticator,
  "POST /api/account/authenticator/turn-off": settings.turnOffAuthenticator,
  "POST /api/account/delete": settings.deleteAccount,
};

export async function handleAccount(request, env) {
  const { origin, pathname } = new URL(request.url);
  try {
    const route = ROUTES[`${request.method} ${pathname}`];
    if (!route) throw new ApiError(404, "Not found.");
    if (request.method === "GET") return await route(request, env);

    // Browsers always send Origin on a POST, so this refuses requests made by other sites.
    if (request.headers.get("origin") !== origin) throw new ApiError(403, "Not allowed.");
    const { success: withinLimit } = await env.ACCOUNT_RATE_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" });
    if (!withinLimit) throw new ApiError(429, "Too many tries. Wait a minute and try again.");
    return await route(request, env, await readJson(request));
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message, code: error.code }, { status: error.status });
    // Also what happens when the free plan's daily database limit is used up.
    console.error("Account request failed:", pathname, error.message);
    return json({ error: "Accounts aren't available right now. Try again later." }, { status: 503 });
  }
}
