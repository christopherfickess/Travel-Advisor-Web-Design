// Tests of the account API's rules (worker/account/) against a real local D1 database.
// Passkeys need a browser, so signing up and in with one is tested in accounts.mjs.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { getPlatformProxy } from "wrangler";
import { codeAt, stepAt, toBase32 } from "../../worker/account/authenticator.js";
import { newRecoveryCodes, normalizeCode } from "../../worker/account/recovery.js";
import { waitForCode } from "../../worker/account/passkeys.js";
import { deviceName } from "../../worker/account/sessions.js";
import worker from "../../worker/index.js";

const SITE = "https://travel.example";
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

// Every test starts with one account, "Pat", that has recovery codes.
beforeEach(async () => {
  env = { DB: platform.env.DB, ACCOUNT_RATE_LIMIT: { limit: async () => ({ success: true }) } };
  await env.DB.prepare("DELETE FROM users").run();
  await env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES ('pat', 'Pat', 1)").run();
  const made = await newRecoveryCodes(env, "pat");
  await env.DB.batch(made.inserts);
  codes = made.codes;
});

const get = (cookie = "") => worker.fetch(new Request(`${SITE}/api/account`, { headers: { cookie } }), env);
const post = (path, body = {}, { cookie = "", origin = SITE } = {}) =>
  worker.fetch(new Request(`${SITE}/api/account${path}`, { method: "POST", headers: { origin, cookie }, body: JSON.stringify(body) }), env);
const cookieOf = (response) => response.headers.get("set-cookie").split(";")[0];
const signIn = async () => cookieOf(await post("/recover", { code: codes[0] }));

test("a recovery code signs in once, however it is typed, and is then used up", async () => {
  const typed = codes[0].toLowerCase().replaceAll("-", " ").replaceAll("0", "o");
  const response = await post("/recover", { code: typed });
  assert.equal(response.status, 200);
  const account = await (await get(cookieOf(response))).json();
  assert.equal(account.name, "Pat");
  assert.equal(account.recoveryCodesLeft, 9);
  assert.equal((await post("/recover", { code: codes[0] })).status, 400);
});

test("wrong and empty recovery codes are refused", async () => {
  for (const code of ["", "AAAA-AAAA-AAAA-AAAA", null, { a: 1 }]) assert.equal((await post("/recover", { code })).status, 400);
});

test("recovery codes are long, different, and only stored as hashes", async () => {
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
  assert.equal((await post("/sign-up", { id: "x" })).status, 400);
  const asked = await post("/sign-in/options");
  assert.equal((await post("/sign-up", { id: "x" }, { cookie: cookieOf(asked) })).status, 400, "a sign-in challenge can't be used to sign up");
});

test("names are tidied, and empty or long ones are refused", async () => {
  const options = await (await post("/sign-up/options", { name: "  Sam \n Lee " })).json();
  assert.equal(options.user.name, "Sam Lee");
  assert.equal(options.authenticatorSelection.userVerification, "required");
  assert.equal((await post("/sign-up/options", { name: "  " })).status, 400);
  assert.equal((await post("/sign-up/options", { name: "x".repeat(41) })).status, 400);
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
  for (const path of ["/passkeys/remove", "/recovery-codes", "/authenticator/setup", "/authenticator/turn-on", "/authenticator/turn-off", "/delete"]) {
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

test("new recovery codes cancel the old ones", async () => {
  const cookie = await signIn();
  const { recoveryCodes } = await (await post("/recovery-codes", {}, { cookie })).json();
  assert.equal((await post("/recover", { code: codes[1] })).status, 400);
  assert.equal((await post("/recover", { code: recoveryCodes[0] })).status, 200);
});

test("the data download has no secrets, and deleting the account leaves nothing", async () => {
  await addPasskey("pat-1");
  const cookie = await signIn();
  const { secret } = await (await post("/authenticator/setup", {}, { cookie })).json();
  const text = await (await worker.fetch(new Request(`${SITE}/api/account/data`, { headers: { cookie } }), env)).text();
  assert.equal(JSON.parse(text).name, "Pat");
  assert.equal(JSON.parse(text).passkeys.length, 1);
  assert.ok(!text.includes(secret) && !text.includes("hash") && !text.includes("public_key"));
  assert.equal((await post("/delete", {}, { cookie })).status, 200);
  for (const table of ["users", "passkeys", "sessions", "recovery_codes", "authenticators"]) assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS count FROM ${table}`).first()).count, 0, table);
});
