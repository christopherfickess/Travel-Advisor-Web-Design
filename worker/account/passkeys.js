// Signing up and signing in with a passkey (WebAuthn). The device checks the
// fingerprint, face or PIN itself and only sends back a signature.
// SimpleWebAuthn checks the signatures.
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { ApiError, base64Url, clearCookie, makeCookie, now, randomToken, readCookie, sha256 } from "./http.js";
import { deviceName } from "./sessions.js";

const COOKIE = "__Host-challenge";
const CHALLENGE_LIFETIME = 5 * 60;
const MAX_CODE_TRIES = 5;
const MAX_PASSKEYS = 10;
const SITE_NAME = "Gredin Travel Advisor";

// Passkeys only work on the address they were made for.
function siteOf(request) {
  const { origin, hostname } = new URL(request.url);
  return { origin, hostname };
}

// Remembers what was asked, and returns the cookie that ties the answer to this browser.
async function saveChallenge(env, purpose, challenge, user = {}) {
  const token = randomToken();
  const time = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE expires_at <= ?").bind(time),
    env.DB.prepare("INSERT INTO challenges (token_hash, purpose, challenge, user_id, user_name, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(await sha256(token), purpose, challenge, user.id ?? null, user.name ?? null, time + CHALLENGE_LIFETIME),
  ]);
  return makeCookie(COOKIE, token, CHALLENGE_LIFETIME);
}

// Deleting it while reading it means a challenge can only be answered once.
async function takeChallenge(request, env, purpose) {
  const saved = await env.DB.prepare("DELETE FROM challenges WHERE token_hash = ? AND purpose = ? AND expires_at > ? RETURNING *")
    .bind(await sha256(readCookie(request, COOKIE)), purpose, now())
    .first();
  if (!saved) throw new ApiError(400, "That took too long. Try again.");
  return saved;
}

// Between the passkey and the authenticator app's code. The person is not signed in yet.
export const waitForCode = (env, userId) => saveChallenge(env, "code", "", { id: userId });

// Unlike a passkey answer, a mistyped code can be tried again a few times. Returns the user's id.
export async function countCodeTry(request, env) {
  const waiting = await env.DB.prepare("UPDATE challenges SET tries = tries + 1 WHERE token_hash = ? AND purpose = 'code' AND expires_at > ? AND tries < ? RETURNING user_id")
    .bind(await sha256(readCookie(request, COOKIE)), now(), MAX_CODE_TRIES)
    .first();
  if (!waiting) throw new ApiError(400, "That took too long or too many tries. Start again with your passkey.", "restart");
  return waiting.user_id;
}

export const finishCode = (request, env) => takeChallenge(request, env, "code");

export const clearChallenge = () => clearCookie(COOKIE);

// purpose is "sign-up" or "add". Returns the options for the browser and a cookie.
export async function askForNewPasskey(request, env, purpose, user) {
  const { results: existing } = await env.DB.prepare("SELECT id, transports FROM passkeys WHERE user_id = ?").bind(user.id).all();
  if (existing.length >= MAX_PASSKEYS) throw new ApiError(400, `An account can have ${MAX_PASSKEYS} passkeys. Remove one first.`);
  const options = await generateRegistrationOptions({
    rpName: SITE_NAME,
    rpID: siteOf(request).hostname,
    userName: user.name,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    excludeCredentials: existing.map(({ id, transports }) => ({ id, transports: JSON.parse(transports) })),
    // The passkey names its account, so nobody has to type a username, and the
    // device always checks the person and not only that someone touched it.
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  return { options, cookie: await saveChallenge(env, purpose, options.challenge, user) };
}

// Checks the new passkey. Returns whose it is and the statement that saves it.
export async function acceptNewPasskey(request, env, purpose, response) {
  const saved = await takeChallenge(request, env, purpose);
  const { origin, hostname } = siteOf(request);
  let result;
  try {
    result = await verifyRegistrationResponse({ response, expectedChallenge: saved.challenge, expectedOrigin: origin, expectedRPID: hostname, requireUserVerification: true });
  } catch (error) {
    console.warn("Passkey refused:", error.message);
  }
  if (!result?.verified) throw new ApiError(400, "That passkey couldn't be checked. Try again.");
  const { credential } = result.registrationInfo;
  const time = now();
  const insert = env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter, transports, label, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(credential.id, saved.user_id, credential.publicKey, credential.counter, JSON.stringify(credential.transports ?? []), deviceName(request), time, time);
  return { user: { id: saved.user_id, name: saved.user_name }, insert };
}

// purpose is "sign-in" or "verify".
export async function askForPasskey(request, env, purpose) {
  const options = await generateAuthenticationOptions({ rpID: siteOf(request).hostname, userVerification: "required" });
  return { options, cookie: await saveChallenge(env, purpose, options.challenge) };
}

// Checks a sign-in and returns the id of the user it belongs to.
export async function acceptPasskey(request, env, response, purpose) {
  const saved = await takeChallenge(request, env, purpose);
  const passkey = await env.DB.prepare("SELECT * FROM passkeys WHERE id = ?").bind(String(response?.id)).first();
  if (!passkey) throw new ApiError(400, "This site doesn't know that passkey. It may have been removed from the account.");
  const { origin, hostname } = siteOf(request);
  let result;
  try {
    result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: saved.challenge,
      expectedOrigin: origin,
      expectedRPID: hostname,
      requireUserVerification: true,
      credential: { id: passkey.id, publicKey: new Uint8Array(passkey.public_key), counter: passkey.counter, transports: JSON.parse(passkey.transports) },
    });
  } catch (error) {
    console.warn("Sign-in refused:", error.message);
  }
  if (!result?.verified) throw new ApiError(400, "That passkey couldn't be checked. Try again.");
  await env.DB.prepare("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?").bind(result.authenticationInfo.newCounter, now(), passkey.id).run();
  return passkey.user_id;
}

export const newUserId = () => base64Url(crypto.getRandomValues(new Uint8Array(16)));
