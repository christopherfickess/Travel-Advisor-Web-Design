// Tests of the account API's rules (worker/account/) against a real local D1 database.
// Passkeys need a browser, so signing up and in with one is tested in accounts.mjs.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { getPlatformProxy } from "wrangler";
import { codeAt, stepAt, toBase32 } from "../../worker/account/authenticator.js";
import { hashPassword, PasswordHasher, passwordMatches } from "../../worker/account/hasher.js";
import { newRecoveryCodes, normalizeCode } from "../../worker/account/recovery.js";
import { waitForCode } from "../../worker/account/passkeys.js";
import { deviceName } from "../../worker/account/sessions.js";
import worker from "../../worker/index.js";

const SITE = "https://travel.example";
const EMAIL = "sam@example.com";
const folder = mkdtempSync(join(tmpdir(), "accounts-"));
let platform;
let env;
let codes;

before(async () => {
  platform = await getPlatformProxy({ persist: { path: folder }, remoteBindings: false });
  for (const file of readdirSync("migrations").sort()) {
    const statements = readFileSync(join("migrations", file), "utf8").replace(/^--.*$/gm, "").split(";").map((text) => text.trim()).filter(Boolean);
    await platform.env.DB.batch(statements.map((text) => platform.env.DB.prepare(text)));
  }
});
after(async () => {
  await platform.dispose();
  rmSync(folder, { recursive: true });
});

// Every test starts with one account, "Pat", that has backup codes.
beforeEach(async () => {
  const hasher = new PasswordHasher();
  env = { DB: platform.env.DB, PASSWORD_HASHER: { idFromName: (name) => name, get: () => ({ fetch: (url, options) => hasher.fetch(new Request(url, options)) }) }, ACCOUNT_RATE_LIMIT: { limit: async () => ({ success: true }) } };
  await env.DB.batch([env.DB.prepare("DELETE FROM users"), env.DB.prepare("DELETE FROM password_tries")]);
  await env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES ('pat', 'Pat', 1)").run();
  const made = await newRecoveryCodes(env, "pat");
  await env.DB.batch(made.inserts);
  codes = made.codes;
});

// Collects what the Worker carries on with after its answer.
let background = [];
const ctx = { waitUntil: (work) => background.push(work) };
const settle = () => Promise.all(background.splice(0));

const get = (cookie = "") => worker.fetch(new Request(`${SITE}/api/account`, { headers: { cookie } }), env);
const post = (path, body = {}, { cookie = "", origin = SITE } = {}) =>
  worker.fetch(new Request(`${SITE}/api/account${path}`, { method: "POST", headers: { origin, cookie }, body: JSON.stringify(body) }), env, ctx);
const cookieOf = (response) => response.headers.get("set-cookie").split(";")[0];
const signIn = async () => cookieOf(await post("/recover", { code: codes[0] }));

test("a backup code signs in once, however it is typed, and is then used up", async () => {
  const typed = codes[0].toLowerCase().replaceAll("-", " ").replaceAll("0", "o");
  const response = await post("/recover", { code: typed });
  assert.equal(response.status, 200);
  const account = await (await get(cookieOf(response))).json();
  assert.equal(account.name, "Pat");
  assert.equal(account.recoveryCodesLeft, 9);
  assert.equal((await post("/recover", { code: codes[0] })).status, 400);
});

test("wrong and empty backup codes are refused", async () => {
  for (const code of ["", "AAAA-AAAA-AAAA-AAAA", null, { a: 1 }]) assert.equal((await post("/recover", { code })).status, 400);
});

test("backup codes are long, different, and only stored as hashes", async () => {
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
  const { results } = await env.DB.prepare("SELECT * FROM recovery_codes").all();
  const stored = JSON.stringify(results);
  for (const code of codes) assert.ok(!stored.includes(code) && !stored.includes(normalizeCode(code)));
});

test("the session cookie is out of reach of scripts and other sites, and is stored as a hash", async () => {
  const response = await post("/recover", { code: codes[0] });
  const cookie = response.headers.get("set-cookie");
  for (const part of ["__Host-session=", "HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) assert.ok(cookie.includes(part), part);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { results } = await env.DB.prepare("SELECT * FROM sessions").all();
  assert.equal(results.length, 1);
  assert.ok(!JSON.stringify(results).includes(cookieOf(response).split("=")[1]));
});

test("signing out ends the session on the server too", async () => {
  const cookie = await signIn();
  assert.equal((await post("/sign-out", {}, { cookie })).status, 200);
  assert.deepEqual(await (await get(cookie)).json(), { signedIn: false });
});

test("an expired or made-up session is signed out", async () => {
  const cookie = await signIn();
  await env.DB.prepare("UPDATE sessions SET expires_at = 1").run();
  assert.deepEqual(await (await get(cookie)).json(), { signedIn: false });
  assert.deepEqual(await (await get("__Host-session=made-up")).json(), { signedIn: false });
});

test("adding a passkey needs a session, and a recent sign-in", async () => {
  assert.equal((await post("/passkeys/options")).status, 401);
  const cookie = await signIn();
  assert.equal((await post("/passkeys/options", {}, { cookie })).status, 200);
  await env.DB.prepare("UPDATE sessions SET verified_at = verified_at - 3600").run();
  assert.equal((await post("/passkeys/options", {}, { cookie })).status, 403);
  assert.equal((await post("/passkeys", {}, { cookie })).status, 403);
});

test("a passkey answer without a waiting challenge is refused", async () => {
  assert.equal((await post("/sign-in", { id: "x" })).status, 400);
  assert.equal((await post("/sign-up", { email: EMAIL, passkey: { id: "x" } })).status, 400);
  const asked = await post("/sign-in/options");
  assert.equal((await post("/sign-up", { email: EMAIL, passkey: { id: "x" } }, { cookie: cookieOf(asked) })).status, 400, "a sign-in challenge can't be used to sign up");
});

test("usernames are simple, and nobody can take somebody else's", async () => {
  const options = await (await post("/sign-up/options", { email: EMAIL, username: " Sam.Lee " })).json();
  assert.equal(options.user.name, "Sam.Lee");
  assert.equal(options.authenticatorSelection.userVerification, "required");
  for (const username of ["", "ab", "x".repeat(31), "Sam Lee", "<b>Sam</b>", "-sam", "pat", "PAT"]) {
    assert.equal((await post("/sign-up/options", { email: EMAIL, username })).status, 400, username);
    assert.equal((await post("/sign-up/password", { email: EMAIL, username, password: "correct horse battery" })).status, 400, username);
  }
});

test("other sites, floods, unknown paths and unreadable requests are refused", async () => {
  assert.equal((await post("/recover", { code: codes[0] }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/nothing-here")).status, 404);
  assert.equal((await worker.fetch(new Request(`${SITE}/api/account/recover`), env)).status, 404);
  assert.equal((await worker.fetch(new Request(`${SITE}/api/account/recover`, { method: "POST", headers: { origin: SITE }, body: "[" }), env)).status, 400);
  env.ACCOUNT_RATE_LIMIT.limit = async () => ({ success: false });
  assert.equal((await post("/recover", { code: codes[0] })).status, 429);
});

test("when the database is down, visitors get a plain message", async (context) => {
  context.mock.method(console, "error", () => {});
  env.DB = { prepare: () => { throw new Error("D1_ERROR: daily limit"); } };
  const response = await post("/recover", { code: codes[0] });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /D1/);
});

test("devices are described in words", () => {
  const named = (agent) => deviceName(new Request(SITE, { headers: { "user-agent": agent } }));
  assert.equal(named("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0"), "Edge on Windows");
  assert.equal(named("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), "Safari on iPhone");
  assert.equal(named(""), "A browser on an unknown device");
});

// ---------- security settings ----------
const refresh = (cookie) => env.DB.prepare("UPDATE sessions SET verified_at = unixepoch()").run().then(() => cookie);
const addPasskey = (id, user = "pat") =>
  env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter, transports, label, created_at, last_used_at) VALUES (?, ?, x'00', 0, '[]', 'Phone', 1, 1)").bind(id, user).run();
const currentCode = (secret, steps = 0) => codeAt(secret, stepAt(Date.now() / 1000) + steps);

test("authenticator codes match the published test values (RFC 6238)", async () => {
  const secret = toBase32(new TextEncoder().encode("12345678901234567890"));
  assert.equal(secret, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]]) assert.equal(await codeAt(secret, stepAt(seconds)), code);
});

test("the authenticator app turns on with a right code, and can't be swapped while it is on", async () => {
  const cookie = await signIn();
  const { secret, link, qr } = await (await post("/authenticator/setup", {}, { cookie })).json();
  assert.ok(link.includes(secret) && qr.size > 20);
  assert.equal((await post("/authenticator/turn-on", { code: "12" }, { cookie })).status, 400);
  assert.equal((await (await worker.fetch(new Request(`${SITE}/api/account/security`, { headers: { cookie } }), env)).json()).authenticatorOn, false);
  assert.equal((await post("/authenticator/turn-on", { code: await currentCode(secret) }, { cookie })).status, 200);
  assert.equal((await post("/authenticator/setup", {}, { cookie })).status, 400);
  assert.equal((await post("/authenticator/turn-off", {}, { cookie })).status, 200);
  assert.equal((await post("/authenticator/setup", {}, { cookie })).status, 200);
});

test("the code step allows five tries, and no code twice", async () => {
  const cookie = await signIn();
  const { secret } = await (await post("/authenticator/setup", {}, { cookie })).json();
  const used = await currentCode(secret);
  await post("/authenticator/turn-on", { code: used }, { cookie });
  const waiting = async () => (await waitForCode(env, "pat")).split(";")[0];

  let step = await waiting();
  assert.deepEqual(await (await get(step)).json(), { signedIn: false }, "waiting for a code is not signed in");
  assert.equal((await post("/sign-in/code", { code: used }, { cookie: step })).status, 400, "the code that turned it on is used up");
  assert.equal((await post("/sign-in/code", { code: await currentCode(secret, 1) }, { cookie: step })).status, 200);
  assert.equal((await post("/sign-in/code", { code: await currentCode(secret, 1) }, { cookie: step })).status, 400, "the step is over");

  await env.DB.prepare("UPDATE authenticators SET last_step = 0").run();
  step = await waiting();
  for (let i = 0; i < 5; i++) await post("/sign-in/code", { code: "nope" }, { cookie: step });
  const late = await post("/sign-in/code", { code: await currentCode(secret) }, { cookie: step });
  assert.equal((await late.json()).code, "restart", "a right code after five wrong ones is too late");
});

test("every change that matters needs a recent sign-in", async () => {
  const cookie = await signIn();
  await env.DB.prepare("UPDATE sessions SET verified_at = verified_at - 3600").run();
  for (const path of ["/password", "/password/remove", "/passkeys/remove", "/recovery-codes", "/authenticator/setup", "/authenticator/turn-on", "/authenticator/turn-off", "/delete"]) {
    const response = await post(path, {}, { cookie });
    assert.equal(response.status, 403, path);
    assert.equal((await response.json()).code, "verify", path);
    assert.equal((await post(path)).status, 401, path);
  }
  await refresh();
  assert.equal((await post("/recovery-codes", {}, { cookie })).status, 200);
});

test("passkeys can be renamed and removed, but not the last one or somebody else's", async () => {
  await env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES ('sam', 'Sam', 1)").run();
  await addPasskey("sam-1", "sam");
  await addPasskey("sam-2", "sam");
  await addPasskey("pat-1");
  const cookie = await signIn();
  assert.equal((await post("/passkeys/rename", { id: "pat-1", label: "Work laptop" }, { cookie })).status, 200);
  assert.equal((await post("/passkeys/rename", { id: "sam-1", label: "Mine" }, { cookie })).status, 404);
  assert.equal((await post("/passkeys/remove", { id: "pat-1" }, { cookie })).status, 400);
  await addPasskey("pat-2");
  assert.equal((await post("/passkeys/remove", { id: "sam-1" }, { cookie })).status, 400);
  assert.equal((await post("/passkeys/remove", { id: "pat-1" }, { cookie })).status, 200);
  const { results } = await env.DB.prepare("SELECT id FROM passkeys ORDER BY id").all();
  assert.deepEqual(results.map((row) => row.id), ["pat-2", "sam-1", "sam-2"]);
});

test("one device or all of them can be signed out", async () => {
  const [first, second, third] = [await signIn(), cookieOf(await post("/recover", { code: codes[1] })), cookieOf(await post("/recover", { code: codes[2] }))];
  const list = async (cookie) => (await (await worker.fetch(new Request(`${SITE}/api/account/security`, { headers: { cookie } }), env)).json()).sessions;
  const sessions = await list(first);
  assert.equal(sessions.length, 3);
  assert.equal(sessions[0].current, true);
  await post("/sessions/end", { id: (await list(second))[0].id }, { cookie: first });
  assert.equal((await (await get(second)).json()).signedIn, false);
  await post("/sign-out-everywhere", {}, { cookie: first });
  for (const cookie of [first, third]) assert.equal((await (await get(cookie)).json()).signedIn, false);
});

test("new backup codes cancel the old ones", async () => {
  const cookie = await signIn();
  const { recoveryCodes } = await (await post("/recovery-codes", {}, { cookie })).json();
  assert.equal((await post("/recover", { code: codes[1] })).status, 400);
  assert.equal((await post("/recover", { code: recoveryCodes[0] })).status, 200);
});

test("the data download has no secrets, and deleting the account leaves nothing", async () => {
  await addPasskey("pat-1");
  const cookie = await signIn();
  await post("/trips", { guide: "paris" }, { cookie });
  await ask(cookie);
  const { secret } = await (await post("/authenticator/setup", {}, { cookie })).json();
  const text = await (await worker.fetch(new Request(`${SITE}/api/account/data`, { headers: { cookie } }), env)).text();
  assert.equal(JSON.parse(text).username, "Pat");
  assert.equal(JSON.parse(text).passkeys.length, 1);
  assert.equal(JSON.parse(text).savedTrips[0].guide, "paris");
  assert.equal(JSON.parse(text).pastRequests[0].destination, "Paris");
  assert.ok(!text.includes(secret) && !text.includes("hash") && !text.includes("public_key"));
  assert.equal((await post("/delete", {}, { cookie })).status, 200);
  for (const table of ["users", "saved_trips", "trip_requests", "passwords", "photos", "passkeys", "sessions", "recovery_codes", "authenticators"]) assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS count FROM ${table}`).first()).count, 0, table);
});

// ---------- passwords ----------
const PASSWORD = "correct horse battery";
const signUp = (username, password = PASSWORD) => post("/sign-up/password", { email: EMAIL, username, password });
const logIn = (username, password = PASSWORD) => post("/sign-in/password", { username, password });

test("password hashes are salted, slow settings are stored with them, and they check", () => {
  const [one, two] = [hashPassword(PASSWORD), hashPassword(PASSWORD)];
  assert.notEqual(one, two);
  assert.match(one, /^scrypt\$32768\$8\$3\$/);
  assert.ok(passwordMatches(PASSWORD, one));
  assert.ok(!passwordMatches(PASSWORD + "x", one));
});

test("sign up and in with a password, in any letter case for the username", async () => {
  const response = await signUp("Sam");
  assert.equal((await response.json()).recoveryCodes.length, 10);
  assert.equal((await (await get(cookieOf(response))).json()).hasPassword, true);
  assert.equal((await (await get(cookieOf(await logIn("sAM")))).json()).name, "Sam");
  const stored = JSON.stringify((await env.DB.prepare("SELECT * FROM passwords").all()).results);
  assert.ok(!stored.includes(PASSWORD));
});

test("weak passwords are refused", async () => {
  for (const password of ["short", "aaaaaaaaaaaaaaaa", "samuel-samuel-1", "x".repeat(129), undefined, { a: 1 }]) assert.equal((await signUp("samuel", password === undefined ? null : password)).status, 400, String(password));
});

test("a wrong password, an unknown username and an account without a password look the same", async () => {
  await signUp("Sam");
  const answers = [await logIn("sam", "wrong password"), await logIn("nobody"), await logIn("pat")];
  assert.deepEqual(answers.map((answer) => answer.status), [400, 400, 400]);
  assert.equal(new Set(await Promise.all(answers.map((answer) => answer.text()))).size, 1);
});

test("ten wrong passwords lock that username for a while, but not the other ways in", async () => {
  await signUp("Sam");
  await env.DB.prepare("INSERT INTO password_tries (username, tries, started_at) VALUES ('sam', 9, unixepoch())").run();
  assert.equal((await logIn("sam", "wrong password")).status, 400);
  assert.equal((await logIn("sam")).status, 429, "even the right one has to wait");
  assert.equal((await post("/recover", { code: codes[0] })).status, 200);
  await env.DB.prepare("UPDATE password_tries SET started_at = started_at - 1000").run();
  assert.equal((await logIn("sam")).status, 200);
  assert.equal((await env.DB.prepare("SELECT COALESCE(SUM(tries), 0) AS count FROM password_tries").first()).count, 0);
});

test("a backup code leads to a new password, which signs out the other devices", async () => {
  const other = await signIn();
  const cookie = cookieOf(await post("/recover", { code: codes[1] }));
  assert.equal((await post("/password", { password: PASSWORD }, { cookie })).status, 200);
  assert.equal((await (await get(other)).json()).signedIn, false);
  assert.equal((await (await get(cookie)).json()).signedIn, true);
  assert.equal((await logIn("pat")).status, 200);
});

test("an old sign-in is confirmed with the password", async () => {
  const cookie = cookieOf(await signUp("Sam"));
  await env.DB.prepare("UPDATE sessions SET verified_at = 1").run();
  assert.deepEqual(await (await post("/verify/options", {}, { cookie })).json(), { password: true, passkey: null });
  assert.equal((await post("/verify/password", { password: "wrong password" }, { cookie })).status, 400);
  assert.equal((await post("/recovery-codes", {}, { cookie })).status, 403);
  assert.equal((await post("/verify/password", { password: PASSWORD }, { cookie })).status, 200);
  assert.equal((await post("/recovery-codes", {}, { cookie })).status, 200);
});

test("one way to sign in always stays", async () => {
  const cookie = cookieOf(await signUp("Sam"));
  const { id } = await env.DB.prepare("SELECT id FROM users WHERE name = 'Sam'").first();
  assert.equal((await post("/password/remove", {}, { cookie })).status, 400);
  await addPasskey("sam-1", id);
  assert.equal((await post("/password/remove", {}, { cookie })).status, 200);
  assert.equal((await post("/passkeys/remove", { id: "sam-1" }, { cookie })).status, 400);
  await post("/password", { password: PASSWORD }, { cookie });
  assert.equal((await post("/passkeys/remove", { id: "sam-1" }, { cookie })).status, 200);
});

test("the authenticator app is also asked for after a password", async () => {
  const cookie = cookieOf(await signUp("Sam"));
  const { secret } = await (await post("/authenticator/setup", {}, { cookie })).json();
  await post("/authenticator/turn-on", { code: await currentCode(secret) }, { cookie });
  const response = await logIn("sam");
  assert.deepEqual(await response.json(), { needsCode: true });
  assert.equal((await (await get(cookieOf(response))).json()).signedIn, false);
});

// ---------- profile photo ----------
test("a photo is only shown to its owner, and only real, small JPEGs are kept", async () => {
  const cookie = await signIn();
  const send = (bytes, as = cookie) => worker.fetch(new Request(`${SITE}/api/account/photo`, { method: "POST", headers: { origin: SITE, cookie: as }, body: new Uint8Array(bytes) }), env);
  const load = (as) => worker.fetch(new Request(`${SITE}/api/account/photo`, { headers: { cookie: as } }), env);
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
  assert.equal((await send([...new TextEncoder().encode("<svg onload=alert(1)>")])).status, 400);
  assert.equal((await send([...jpeg, ...new Array(100_000).fill(0)])).status, 413);
  assert.equal((await send(jpeg, "")).status, 401);
  assert.equal((await load(cookie)).status, 404);
  assert.equal((await send(jpeg)).status, 200);
  const photo = await load(cookie);
  assert.equal(photo.headers.get("content-type"), "image/jpeg");
  assert.match(photo.headers.get("cache-control"), /private/);
  assert.deepEqual([...new Uint8Array(await photo.arrayBuffer())], jpeg);
  assert.equal((await load("")).status, 401);
  assert.equal((await load(cookieOf(await signUp("Sam")))).status, 404);
  await post("/photo/remove", {}, { cookie });
  assert.equal((await (await get(cookie)).json()).photo, null);
});

test("accounts from before usernames keep their name, and doubles get a different one", async () => {
  const old = await getPlatformProxy({ persist: false, remoteBindings: false });
  try {
    const run = (file) => old.env.DB.batch(readFileSync(join("migrations", file), "utf8").replace(/^--.*$/gm, "").split(";").map((text) => text.trim()).filter(Boolean).map((text) => old.env.DB.prepare(text)));
    await run("0001_accounts.sql");
    await run("0002_security_settings.sql");
    await old.env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES ('aaaa1', 'Pat Lee', 1), ('bbbb2', 'pat lee', 2), ('cccc3', 'Sam', 3)").run();
    await run("0003_passwords_and_photos.sql");
    const { results } = await old.env.DB.prepare("SELECT name FROM users ORDER BY id").all();
    assert.deepEqual(results.map((row) => row.name), ["Pat Lee", "pat lee-bbbb", "Sam"]);
  } finally {
    await old.dispose();
  }
});

// ---------- trips and requests ----------
// The contact form, sent by whoever holds the cookie.
const ask = (cookie, fields = {}) => {
  Object.assign(env, { CONTACT_TO: "owner@travel.example", CONTACT_FROM: "form@travel.example", CONTACT_EMAIL: { send: async () => {} }, CONTACT_RATE_LIMIT: { limit: async () => ({ success: true }) } });
  const body = new URLSearchParams({ name: "Real Name", email: "real@example.com", destination: "Paris", message: "A secret", ...fields });
  return worker.fetch(new Request(`${SITE}/api/contact`, { method: "POST", headers: { origin: SITE, cookie }, body }), env);
};

test("a trip saved on one device shows on another, once", async () => {
  const [phone, laptop] = [await signIn(), cookieOf(await post("/recover", { code: codes[1] }))];
  assert.equal((await post("/trips", { guide: "paris" }, { cookie: phone })).status, 200);
  assert.equal((await post("/trips", { guide: "paris" }, { cookie: laptop })).status, 200);
  const { trips } = await (await get(laptop)).json();
  assert.deepEqual(trips.map((trip) => trip.guide), ["paris"]);
  assert.equal((await post("/trips", { guide: "../x" }, { cookie: phone })).status, 400);
  assert.equal((await (await post("/trips", { guide: "paris" })).json()).code, "signed-out");
});

test("an edit from an old copy doesn't overwrite a newer one", async () => {
  const cookie = await signIn();
  await post("/trips", { guide: "paris" }, { cookie });
  const [trip] = (await (await get(cookie)).json()).trips;
  assert.equal((await post("/trips/update", { ...trip, dates: "June" }, { cookie })).status, 200);
  assert.equal((await post("/trips/update", { ...trip, dates: "May" }, { cookie })).status, 409);
  assert.equal((await (await get(cookie)).json()).trips[0].dates, "June");
  assert.equal((await post("/trips/update", { ...trip, version: 2, notes: "x".repeat(2001) }, { cookie })).status, 400);
});

test("nobody can change or remove somebody else's trips and requests", async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES ('sam', 'Sam', 1)"),
    env.DB.prepare("INSERT INTO saved_trips (id, user_id, guide, created_at) VALUES (77, 'sam', 'london', 1)"),
    env.DB.prepare("INSERT INTO trip_requests (id, user_id, destination, dates, travellers, budget, pace, interests, call_time, created_at) VALUES (77, 'sam', '', '', '', '', '', '', '', 1)"),
  ]);
  const cookie = await signIn();
  assert.equal((await post("/trips/update", { id: 77, version: 1, dates: "Now" }, { cookie })).status, 409);
  await post("/trips/remove", { id: 77 }, { cookie });
  await post("/requests/remove", { id: 77 }, { cookie });
  for (const table of ["saved_trips", "trip_requests"]) assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE id = 77`).first()).count, 1, table);
  assert.deepEqual((await (await get(cookie)).json()).trips, []);
});

test("a signed-in request is kept without the name, email or message, and can be removed", async () => {
  const cookie = await signIn();
  assert.match(await (await ask(cookie, { pace: "Slow" })).text(), /in your account/);
  const stored = JSON.stringify((await env.DB.prepare("SELECT * FROM trip_requests").all()).results);
  for (const secret of ["Real Name", "real@example.com", "A secret"]) assert.ok(!stored.includes(secret), secret);
  const { requests } = await (await get(cookie)).json();
  assert.equal(requests[0].pace, "Slow");
  await post("/requests/remove", { id: requests[0].id }, { cookie });
  assert.deepEqual((await (await get(cookie)).json()).requests, []);
});

test("the contact form still works signed out and when the database is down", async (context) => {
  context.mock.method(console, "error", () => {});
  assert.doesNotMatch(await (await ask("")).text(), /account/);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS count FROM trip_requests").first()).count, 0);
  const cookie = await signIn();
  env.DB = { prepare: () => { throw new Error("D1_ERROR"); } };
  assert.equal((await ask(cookie)).status, 200);
});

test("sign-up needs an email address, and keeps the optional details", async () => {
  const signUpWith = (details) => post("/sign-up/password", { username: "Sam", password: PASSWORD, ...details });
  for (const email of [undefined, "", "sam", "sam@home", "a b@example.com", `${"x".repeat(250)}@example.com`]) {
    assert.equal((await signUpWith({ email })).status, 400, String(email));
    assert.equal((await post("/sign-up/options", { username: "Sam", email })).status, 400, String(email));
  }
  assert.equal((await signUpWith({ email: EMAIL, phone: "call me" })).status, 400);
  assert.equal((await signUpWith({ email: EMAIL, city: "x".repeat(101) })).status, 400);
  const cookie = cookieOf(await signUpWith({ email: ` ${EMAIL} `, fullName: "Sam\nLee", phone: "+1 (555) 010-0199" }));
  const expected = { email: EMAIL, emailConfirmed: false, fullName: "Sam Lee", phone: "+1 (555) 010-0199", city: "", airport: "" };
  assert.deepEqual((await (await get(cookie)).json()).profile, expected);
  const data = await worker.fetch(new Request(`${SITE}/api/account/data`, { headers: { cookie } }), env);
  assert.deepEqual((await data.json()).details, expected);
  assert.equal((await post("/delete", {}, { cookie })).status, 200);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS count FROM profiles").first()).count, 0);
});

test("a mistake in one field says which field it is", async () => {
  const fieldOf = async (path, body) => (await (await post(path, body)).json()).field;
  const good = { username: "Sam", email: EMAIL, password: PASSWORD };
  for (const [field, value] of [["username", "a"], ["username", "PAT"], ["email", "sam"], ["phone", "call me"], ["password", "short"]]) assert.equal(await fieldOf("/sign-up/password", { ...good, [field]: value }), field);
  assert.equal(await fieldOf("/sign-in/password", good), undefined, "a refused sign-in doesn't say which half was wrong");
});

test("an account without an email still works, and can add and change one", async () => {
  assert.equal((await post("/profile", { email: EMAIL })).status, 401);
  const cookie = await signIn();
  assert.equal((await (await get(cookie)).json()).profile, null);
  assert.equal((await post("/profile", { email: "" }, { cookie })).status, 400);
  for (const airport of ["DEN", "SEA"]) {
    assert.equal((await post("/profile", { email: EMAIL, airport }, { cookie })).status, 200);
    assert.equal((await (await get(cookie)).json()).profile.airport, airport);
  }
});

test("an email address nobody confirmed doesn't sign in, and sign-up doesn't say that one is in use", async () => {
  await signUp("Sam");
  const answer = await logIn(EMAIL);
  assert.equal(answer.status, 400);
  assert.match((await answer.json()).error, /only works here once it is confirmed/);
  assert.equal((await signUp("Alex")).status, 200);
});

// Stands in for Resend and keeps what it was asked to send.
function fakeResend(context, status = 200) {
  Object.assign(env, { RESEND_API_KEY: "test-key", RESEND_URL: "https://resend.example/emails", ACCOUNT_FROM: "account@travel.example" });
  const sent = [];
  context.mock.method(globalThis, "fetch", async (url, { headers, body }) => {
    assert.equal(url, env.RESEND_URL);
    assert.equal(headers.authorization, "Bearer test-key");
    sent.push(JSON.parse(body));
    return Response.json(status === 200 ? { id: "1" } : { name: "refused" }, { status });
  });
  return sent;
}
const tokenIn = (email) => email.text.match(/#reset=([\w-]+)/)[1];
const pinIn = (email) => email.text.match(/PIN is (\d{6})\./)[1];
const allCookiesOf = (response) => response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

// Signs Sam up with a confirmed address. Returns the cookies and an empty list of emails.
async function confirmedSam(context) {
  await env.DB.prepare("DELETE FROM email_sends").run();
  const sent = fakeResend(context);
  const cookie = allCookiesOf(await signUp("Sam"));
  await settle();
  assert.equal((await post("/email/confirm", { code: pinIn(sent.pop()) }, { cookie })).status, 200);
  return { cookie, sent };
}

test("a PIN confirms the address, only in its own account, with five tries", async (context) => {
  await env.DB.prepare("DELETE FROM email_sends").run();
  const sent = fakeResend(context);
  const response = await signUp("Sam");
  const cookie = cookieOf(response);
  const { pinSent, recoveryCodes } = await response.json();
  assert.deepEqual([pinSent, recoveryCodes.length], [true, 10]);
  await settle();
  assert.deepEqual([sent.length, sent[0].to, sent[0].from], [1, [EMAIL], "Gredin Travel Advisor <account@travel.example>"]);
  const code = pinIn(sent.pop());
  const wrong = code === "123456" ? "654321" : "123456";
  const confirm = async (typed, who = cookie) => (await post("/email/confirm", { code: typed }, { cookie: who })).status;
  assert.ok(!JSON.stringify((await env.DB.prepare("SELECT * FROM email_pins").all()).results).includes(code));
  assert.equal(await confirm(code, ""), 401);
  assert.equal(await confirm(code, await signIn()), 400, "it is for another account");
  for (let i = 0; i < 5; i++) assert.equal(await confirm(wrong), 400);
  assert.equal(await confirm(code), 400, "the right one no longer works after five wrong ones");
  await post("/email/send", {}, { cookie });
  const next = pinIn(sent.pop());
  await env.DB.prepare("UPDATE email_pins SET expires_at = expires_at - 3600").run();
  assert.equal(await confirm(next), 400, "expired");
  await post("/email/send", {}, { cookie });
  const last = pinIn(sent.pop());
  assert.equal(await confirm(`${last.slice(0, 3)} ${last.slice(3)}`), 200);
  assert.equal((await (await get(cookie)).json()).profile.emailConfirmed, true);
  assert.equal(await confirm(last), 400);
  assert.equal((await logIn(EMAIL.toUpperCase())).status, 200, "a confirmed address signs in");
  await settle();
});

test("one address can be confirmed on one account", async (context) => {
  const { sent } = await confirmedSam(context);
  const cookie = cookieOf(await signUp("Alex"));
  await settle();
  const answer = await post("/email/confirm", { code: pinIn(sent.pop()) }, { cookie });
  assert.equal(answer.status, 400);
  assert.match((await answer.json()).error, /another account/);
});

test("a reset link sets a new password once, and signs out every device", async (context) => {
  const { cookie, sent } = await confirmedSam(context);
  for (const login of ["sam", EMAIL]) {
    assert.equal((await post("/password/forgot", { login })).status, 200);
    await settle();
  }
  assert.equal(sent.length, 2);
  const [first, second] = sent.splice(0).map(tokenIn);
  assert.equal((await post("/password/reset", { token: second, password: "short" })).status, 400);
  assert.equal((await post("/password/reset", { token: second, password: PASSWORD + " two" })).status, 200, "a weak password doesn't use up the link");
  await settle();
  assert.deepEqual(await (await get(cookie)).json(), { signedIn: false });
  for (const token of [first, second]) assert.equal((await post("/password/reset", { token, password: PASSWORD })).status, 400);
  assert.equal((await logIn("Sam")).status, 400);
  assert.equal((await logIn("Sam", PASSWORD + " two")).status, 200);
  await settle();
  assert.ok(sent.some(({ subject }) => subject === "Your password was changed"));
});

test("a reset gives the same answer for everyone, and only emails confirmed addresses", async (context) => {
  await env.DB.prepare("DELETE FROM email_sends").run();
  const sent = fakeResend(context);
  await signUp("Sam");
  await settle();
  sent.length = 0;
  const answers = [];
  for (const login of ["sam", "nobody", EMAIL, "x@example.com"]) answers.push(await (await post("/password/forgot", { login })).text());
  await settle();
  assert.equal(new Set(answers).size, 1);
  assert.equal(sent.length, 0);
});

test("a reset link doesn't get around the authenticator app, and expires", async (context) => {
  const { cookie, sent } = await confirmedSam(context);
  const { secret } = await (await post("/authenticator/setup", {}, { cookie })).json();
  assert.equal((await post("/authenticator/turn-on", { code: await currentCode(secret) }, { cookie })).status, 200);
  await post("/password/forgot", { login: "sam" });
  await post("/password/forgot", { login: "sam" });
  await settle();
  const [first, second] = sent.splice(0).map(tokenIn);
  assert.deepEqual(await (await post("/password/reset", { token: first, password: PASSWORD })).json(), { needsCode: true });
  await post("/password/forgot", { login: "sam" });
  await settle();
  await env.DB.prepare("UPDATE reset_links SET expires_at = 1").run();
  assert.equal((await post("/password/reset", { token: tokenIn(sent.pop()), password: PASSWORD })).status, 400);
  assert.ok(second);
});

test("the owner hears about new devices and changes, but not about a browser they used before", async (context) => {
  const { cookie, sent } = await confirmedSam(context);
  await post("/sign-in/password", { username: "Sam", password: PASSWORD }, { cookie });
  await settle();
  assert.equal(sent.length, 0);
  await logIn("Sam");
  await settle();
  assert.deepEqual(sent.splice(0).map(({ subject }) => subject), ["Your account was signed in to on a new device"]);
  const again = allCookiesOf(await logIn("Sam"));
  await post("/password", { password: PASSWORD + " two" }, { cookie: again });
  await settle();
  assert.equal(sent.at(-1).subject, "Your password was changed");
  sent.length = 0;
  // A new address needs a recent sign-in and has to be confirmed. The old one is told.
  await env.DB.prepare("UPDATE sessions SET verified_at = 1").run();
  assert.equal((await post("/profile", { email: EMAIL, city: "Denver" }, { cookie: again })).status, 200);
  assert.equal((await post("/profile", { email: "new@example.com" }, { cookie: again })).status, 403);
  await env.DB.prepare("UPDATE sessions SET verified_at = unixepoch()").run();
  assert.equal((await post("/profile", { email: "new@example.com" }, { cookie: again })).status, 200);
  await settle();
  assert.deepEqual(sent.map(({ to, subject }) => [to[0], subject.replace(/\d{6}/, "123456")]).sort(), [["new@example.com", "123456 is your PIN for Gredin Travel Advisor"], [EMAIL, "Your email address was changed"]]);
  assert.equal((await (await get(again)).json()).profile.emailConfirmed, false);
});

test("nobody is flooded, and a refused email is reported", async (context) => {
  await env.DB.prepare("DELETE FROM email_sends").run();
  const sent = fakeResend(context);
  const cookie = cookieOf(await signUp("Sam"));
  await settle();
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await post("/email/send", {}, { cookie })).status);
  assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
  assert.equal(sent.length, 4);
  // Sign-ups stop at their share of the day's emails.
  await env.DB.prepare("DELETE FROM email_sends").run();
  await env.DB.batch(Array.from({ length: 50 }, (_, i) => env.DB.prepare("INSERT INTO email_sends (kind, address_hash, sent_at) VALUES ('confirm', ?, unixepoch())").bind(String(i))));
  assert.equal((await post("/email/send", {}, { cookie })).status, 429);
  await env.DB.prepare("DELETE FROM email_sends").run();
  context.mock.restoreAll();
  fakeResend(context, 403);
  const logged = context.mock.method(console, "error", () => {});
  assert.equal((await post("/email/send", {}, { cookie })).status, 502);
  assert.ok(!JSON.stringify(logged.mock.calls.map((call) => call.arguments)).includes(EMAIL), "the address stays out of the logs");
});

test("without a key for Resend everything but the emails works", async () => {
  const cookie = cookieOf(await signUp("Sam"));
  await settle();
  assert.equal((await (await get(cookie)).json()).emailOn, false);
  assert.equal((await post("/email/send", {}, { cookie })).status, 503);
  assert.equal((await post("/password/forgot", { login: "sam" })).status, 503);
  assert.equal((await logIn("Sam")).status, 200);
});

test("with the bot check on, only a person can sign up", async (context) => {
  assert.equal((await (await get()).json()).botCheck, undefined);
  Object.assign(env, { TURNSTILE_SITE_KEY: "site-key", TURNSTILE_SECRET: "bot-secret", TURNSTILE_URL: "https://check.example/" });
  let answer = { success: true, hostname: "travel.example" };
  const asked = context.mock.method(globalThis, "fetch", async (url, { body }) => {
    assert.equal(url, env.TURNSTILE_URL);
    assert.equal(body.get("secret"), "bot-secret");
    if (answer instanceof Error) throw answer;
    return Response.json(answer);
  });
  context.mock.method(console, "warn", () => {});
  context.mock.method(console, "error", () => {});
  assert.equal((await (await get()).json()).botCheck, "site-key");
  const attempt = async (path, botToken) => (await post(path, { username: "Sam", email: EMAIL, password: PASSWORD, botToken })).status;
  for (const path of ["/sign-up/options", "/sign-up/password"]) {
    for (const token of [undefined, "", { a: 1 }, "x".repeat(3000)]) assert.equal(await attempt(path, token), 400);
    assert.equal(asked.mock.callCount(), 0);
    for (const [refusal, status] of [[{ success: false }, 400], [{ success: true, hostname: "elsewhere.example" }, 400], [new Error("down"), 503]]) {
      answer = refusal;
      assert.equal(await attempt(path, "token"), status);
    }
    answer = { success: true, hostname: "travel.example" };
    assert.equal(await attempt(path, "token"), 200);
    asked.mock.resetCalls();
  }
  assert.equal((await logIn("Sam")).status, 200, "signing in doesn't need it");
});

test("one network can't guess on many accounts, or use up the day's emails", async (context) => {
  const from = (address, path, body, cookie = "") => worker.fetch(new Request(`${SITE}/api/account${path}`, { method: "POST", headers: { origin: SITE, cookie, "cf-connecting-ip": address }, body: JSON.stringify(body) }), env, ctx);
  await signUp("Sam");
  await env.DB.prepare("DELETE FROM password_tries").run();
  const guess = async (address, username, password = "Winter2026!!") => (await from(address, "/sign-in/password", { username, password })).status;
  await Promise.all(Array.from({ length: 40 }, (_, i) => guess(`2001:db8:1:2::${i + 1}`, `person${i}`)));
  assert.equal(await guess("2001:db8:1:2:aaaa:bbbb:cccc:dddd", "Sam", PASSWORD), 429, "another address in the same home network");
  assert.equal(await guess("2001:db8:1:3::1", "Sam", PASSWORD), 200);

  await env.DB.prepare("DELETE FROM email_sends").run();
  const sent = fakeResend(context);
  const logged = context.mock.method(console, "error", () => {});
  for (let i = 0; i < 12; i++) assert.equal((await from("192.0.2.1", "/sign-up/password", { username: `bot${i}`, email: `bot${i}@example.com`, password: PASSWORD })).status, 200);
  await settle();
  assert.equal(sent.length, 10);
  assert.equal(logged.mock.callCount(), 2);
  await from("192.0.2.2", "/sign-up/password", { username: "human", email: EMAIL, password: PASSWORD });
  await settle();
  assert.equal(sent.length, 11);
});
