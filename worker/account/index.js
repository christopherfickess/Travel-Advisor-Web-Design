// /api/account: the demo customer accounts. Reading is GET, everything else is POST.
import { listPlannedTrips } from "../admin/client.js";
import { isAdmin } from "../admin/access.js";
import { ADMIN_ROUTES, ADMIN_UPLOADS } from "../admin/index.js";
import { answerFromAccount, readFromAccount, withReplies } from "../conversation/index.js";
import { authenticatorIsOn, checkAuthenticator } from "./authenticator.js";
import { botCheckKey, requirePerson } from "./bot-check.js";
import { emailIsOn, findResetLink, later, sendAlert, sendPin, sendReset } from "./emails.js";
import { ApiError, FieldError, json, networkOf, readJson } from "./http.js";
import { acceptNewPasskey, acceptPasskey, askForNewPasskey, askForPasskey, clearChallenge, countCodeTry, finishCode, newUserId, waitForCode } from "./passkeys.js";
import { acceptPassword, checkUsername, createUser, findUser, newPassword, refuseTakenUsername, replacePassword } from "./passwords.js";
import { removePhoto, savePhoto, showPhoto } from "./photo.js";
import { checkProfile, confirmEmail, newProfile, readProfile, resendPin, saveProfile } from "./profile.js";
import { newRecoveryCodes, useRecoveryCode } from "./recovery.js";
import * as settings from "./security.js";
import * as trips from "./trips.js";
import { endSession, findSession, recogniseDevice, requireFreshSession, startSession } from "./sessions.js";

async function overview(request, env) {
  const session = await findSession(request, env);
  if (!session) return json({ signedIn: false, botCheck: botCheckKey(env) });
  const counts = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) AS passkeys, (SELECT COUNT(*) FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL) AS codes, (SELECT version FROM photos WHERE user_id = ?1) AS photo, EXISTS (SELECT 1 FROM passwords WHERE user_id = ?1) AS password")
    .bind(session.user_id)
    .first();
  const saved = await trips.listTrips(env, session.user_id);
  return json({ signedIn: true, emailOn: emailIsOn(env), name: session.user_name, createdAt: session.user_created_at, photo: counts.photo, hasPassword: Boolean(counts.password), passkeys: counts.passkeys, recoveryCodesLeft: counts.codes, profile: await readProfile(env, session.user_id), ...saved, requests: await withReplies(env, session.user_id, saved.requests), plannedTrips: await listPlannedTrips(env, session.user_id), ...((await isAdmin(env, session.user_id)) && { admin: true }) });
}

async function signUpOptions(request, env, body) {
  const name = checkUsername(body.username);
  checkProfile(body); // So a mistake shows before the device makes a passkey.
  await refuseTakenUsername(env, name);
  await requirePerson(request, env, body.botToken);
  const { options, cookie } = await askForNewPasskey(request, env, "sign-up", { id: newUserId(), name });
  return json(options, { cookies: [cookie] });
}

// Signs a new account in. Returns the cookies.
async function welcome(request, env, ctx, user, email) {
  if (emailIsOn(env)) later(ctx, sendPin(request, env, user, email));
  return [await startSession(request, env, user.id), (await recogniseDevice(request, env, user.id)).cookie];
}

// Signs in to an account that was there already, and tells its owner if this browser is new. Returns the cookies.
async function enter(request, env, ctx, userId) {
  const device = await recogniseDevice(request, env, userId);
  if (!device.known) later(ctx, sendAlert(request, env, userId, "Your account was signed in to on a new device."));
  return [await startSession(request, env, userId), device.cookie];
}

// The account is only created once its passkey works, so nothing is left behind by a sign-up that was given up.
async function signUp(request, env, body, ctx) {
  const profile = checkProfile(body);
  const { user, insert } = await acceptNewPasskey(request, env, "sign-up", body.passkey);
  const { codes, inserts } = await newRecoveryCodes(env, user.id);
  await createUser(env, user, [insert, newProfile(env, user.id, profile), ...inserts]);
  return json({ recoveryCodes: codes, pinSent: emailIsOn(env) }, { cookies: [...(await welcome(request, env, ctx, user, profile.email)), clearChallenge()] });
}

async function signUpWithPassword(request, env, body, ctx) {
  const user = { id: newUserId(), name: checkUsername(body.username) };
  const profile = checkProfile(body);
  await refuseTakenUsername(env, user.name);
  await requirePerson(request, env, body.botToken);
  const savePassword = await newPassword(env, user, body.password);
  const { codes, inserts } = await newRecoveryCodes(env, user.id);
  await createUser(env, user, [savePassword, newProfile(env, user.id, profile), ...inserts]);
  return json({ recoveryCodes: codes, pinSent: emailIsOn(env) }, { cookies: await welcome(request, env, ctx, user, profile.email) });
}

async function signInOptions(request, env) {
  const { options, cookie } = await askForPasskey(request, env, "sign-in");
  return json(options, { cookies: [cookie] });
}

async function signIn(request, env, body, ctx) {
  return finishSignIn(request, env, ctx, await acceptPasskey(request, env, body, "sign-in"));
}

async function signInWithPassword(request, env, body, ctx) {
  return finishSignIn(request, env, ctx, await acceptPassword(request, env, body.username, body.password));
}

// The passkey or password was right. An authenticator app, if there is one, still has to agree.
async function finishSignIn(request, env, ctx, userId) {
  if (await authenticatorIsOn(env, userId)) return json({ needsCode: true }, { cookies: [await waitForCode(env, userId)] });
  return json({ ok: true }, { cookies: [...(await enter(request, env, ctx, userId)), clearChallenge()] });
}

async function signInCode(request, env, body, ctx) {
  const userId = await countCodeTry(request, env);
  await checkAuthenticator(env, userId, body.code);
  await finishCode(request, env);
  return json({ ok: true }, { cookies: [...(await enter(request, env, ctx, userId)), clearChallenge()] });
}

// Works without the authenticator app, because a lost phone usually takes that with it.
async function recover(request, env, body, ctx) {
  const userId = await useRecoveryCode(env, body.code);
  return json({ ok: true }, { cookies: await enter(request, env, ctx, userId) });
}

// Always gives the same answer at the same speed, so it can't be used to find out who has an account.
async function forgotPassword(request, env, body, ctx) {
  const login = String(body.login ?? "").trim().slice(0, 254);
  if (!login) throw new FieldError("login", "Enter your username or email address.");
  if (!emailIsOn(env)) throw new ApiError(503, "This site can't send emails yet. Use a backup code instead.");
  later(ctx, findUser(env, login).then((user) => user?.email && sendReset(request, env, user)));
  return json({ ok: true });
}

// The link proves who it is, but an authenticator app, if there is one, still has to agree.
async function resetPassword(request, env, body, ctx) {
  const link = await findResetLink(env, body.token);
  const user = { id: link.user_id, name: link.user_name };
  const savePassword = await newPassword(env, user, body.password);
  const { meta } = await env.DB.prepare("DELETE FROM reset_links WHERE token_hash = ?").bind(link.token_hash).run();
  if (!meta.changes) throw new ApiError(400, "That link was used already. Ask for a new one.");
  await replacePassword(env, user, savePassword);
  later(ctx, sendAlert(request, env, user.id, "Your password was changed."));
  return finishSignIn(request, env, ctx, user.id);
}

async function signOut(request, env) {
  return json({ ok: true }, { cookies: [await endSession(request, env)] });
}

async function addPasskeyOptions(request, env) {
  const session = await requireFreshSession(request, env);
  const { options, cookie } = await askForNewPasskey(request, env, "add", { id: session.user_id, name: session.user_name });
  return json(options, { cookies: [cookie] });
}

async function addPasskey(request, env, body, ctx) {
  const session = await requireFreshSession(request, env);
  const { user, insert } = await acceptNewPasskey(request, env, "add", body);
  // The browser may have signed in to another account since it asked.
  if (user.id !== session.user_id) throw new ApiError(400, "That passkey was for another account. Try again.");
  await insert.run();
  later(ctx, sendAlert(request, env, user.id, "A passkey was added to your account."));
  return json({ ok: true }, { cookies: [clearChallenge()] });
}

const ROUTES = {
  "GET /api/account": overview,
  "POST /api/account/sign-up/options": signUpOptions,
  "POST /api/account/sign-up": signUp,
  "POST /api/account/sign-up/password": signUpWithPassword,
  "POST /api/account/sign-in/password": signInWithPassword,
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
  "POST /api/account/verify/password": settings.verifyPassword,
  "POST /api/account/password/forgot": forgotPassword,
  "POST /api/account/password/reset": resetPassword,
  "POST /api/account/email/send": resendPin,
  "POST /api/account/email/confirm": confirmEmail,
  "POST /api/account/password": settings.setPassword,
  "POST /api/account/password/remove": settings.removePassword,
  "POST /api/account/profile": saveProfile,
  "GET /api/account/photo": showPhoto,
  "POST /api/account/photo/remove": removePhoto,
  "POST /api/account/passkeys/rename": settings.renamePasskey,
  "POST /api/account/passkeys/remove": settings.removePasskey,
  "POST /api/account/sessions/end": settings.endOneSession,
  "POST /api/account/sign-out-everywhere": settings.signOutEverywhere,
  "POST /api/account/recovery-codes": settings.replaceRecoveryCodes,
  "POST /api/account/authenticator/setup": settings.setUpAuthenticator,
  "POST /api/account/authenticator/turn-on": settings.turnOnAuthenticator,
  "POST /api/account/authenticator/turn-off": settings.turnOffAuthenticator,
  "POST /api/account/trips": trips.saveTrip,
  "POST /api/account/trips/update": trips.updateTrip,
  "POST /api/account/trips/remove": trips.removeTrip,
  "POST /api/account/requests/remove": trips.removeRequest,
  "POST /api/account/requests/read": readFromAccount,
  "POST /api/account/requests/answer": answerFromAccount,
  "POST /api/account/delete": settings.deleteAccount,
  ...ADMIN_ROUTES,
};

// These read the request themselves, because it isn't JSON.
const UPLOADS = { "POST /api/account/photo": savePhoto, ...ADMIN_UPLOADS };

export async function handleAccount(request, env, ctx) {
  const { origin, pathname } = new URL(request.url);
  try {
    const name = `${request.method} ${pathname}`;
    const route = ROUTES[name];
    const upload = UPLOADS[name];
    if (!route && !upload) throw new ApiError(404, "Not found.");
    if (request.method === "GET") return await route(request, env);

    // Browsers always send Origin on a POST, so this refuses requests made by other sites.
    if (request.headers.get("origin") !== origin) throw new ApiError(403, "Not allowed.");
    const { success: withinLimit } = await env.ACCOUNT_RATE_LIMIT.limit({ key: networkOf(request) });
    if (!withinLimit) throw new ApiError(429, "Too many tries. Wait a minute and try again.");
    return await (upload ? upload(request, env) : route(request, env, await readJson(request), ctx));
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message, code: error.code, field: error.field }, { status: error.status });
    // Also what happens when the free plan's daily database limit is used up.
    console.error("Account request failed:", pathname, error.message);
    return json({ error: "Accounts aren't available right now. Try again later." }, { status: 503 });
  }
}
