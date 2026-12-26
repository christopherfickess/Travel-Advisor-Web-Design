// /api/account: the demo customer accounts. Reading is GET, everything else is POST.
import { ApiError, json, now, readJson } from "./http.js";
import { acceptNewPasskey, acceptPasskey, askForNewPasskey, askForPasskey, clearChallenge, newUserId } from "./passkeys.js";
import { newRecoveryCodes, useRecoveryCode } from "./recovery.js";
import { endSession, findSession, requireFreshSession, startSession } from "./sessions.js";

const MAX_NAME = 40;

function cleanName(value) {
  const name = String(value ?? "").replace(/[\s\p{C}]+/gu, " ").trim();
  if (!name) throw new ApiError(400, "Enter a name for the account.");
  if (name.length > MAX_NAME) throw new ApiError(400, `Keep the name to ${MAX_NAME} characters.`);
  return name;
}

async function overview(request, env) {
  const session = await findSession(request, env);
  if (!session) return json({ signedIn: false });
  const counts = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) AS passkeys, (SELECT COUNT(*) FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL) AS codes")
    .bind(session.user_id)
    .first();
  return json({ signedIn: true, name: session.user_name, createdAt: session.user_created_at, passkeys: counts.passkeys, recoveryCodesLeft: counts.codes });
}

async function signUpOptions(request, env, body) {
  const { options, cookie } = await askForNewPasskey(request, env, "sign-up", { id: newUserId(), name: cleanName(body.name) });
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
  const { options, cookie } = await askForPasskey(request, env);
  return json(options, { cookies: [cookie] });
}

async function signIn(request, env, body) {
  const userId = await acceptPasskey(request, env, body);
  return json({ ok: true }, { cookies: [await startSession(request, env, userId), clearChallenge()] });
}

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
  "POST /api/account/recover": recover,
  "POST /api/account/sign-out": signOut,
  "POST /api/account/passkeys/options": addPasskeyOptions,
  "POST /api/account/passkeys": addPasskey,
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
    if (error instanceof ApiError) return json({ error: error.message }, { status: error.status });
    // Also what happens when the free plan's daily database limit is used up.
    console.error("Account request failed:", pathname, error.message);
    return json({ error: "Accounts aren't available right now. Try again later." }, { status: 503 });
  }
}
