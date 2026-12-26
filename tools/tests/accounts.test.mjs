// Tests of the account API's rules (worker/account/) against a real local D1 database.
// Passkeys need a browser, so signing up and in with one is tested in accounts.mjs.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { getPlatformProxy } from "wrangler";
import { newRecoveryCodes, normalizeCode } from "../../worker/account/recovery.js";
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
