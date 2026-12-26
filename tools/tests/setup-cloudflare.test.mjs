// Tests for tools/setup-cloudflare.mjs against a fake Cloudflare. Run: npm test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { setUpCloudflare } from "../setup-cloudflare.mjs";

const DOMAIN = "site.example";

let account;
let messages;
let warnings;
beforeEach(() => {
  account = { zones: [{ id: "zone1", account: { id: "account1" } }], databases: [], senders: [], widgets: [], inboxes: [], created: [] };
  messages = [];
  warnings = [];
});

// Answers like Cloudflare does, and remembers what was created.
async function call(path, body) {
  const url = new URL(path, "https://fake");
  if (body) account.created.push(url.pathname);
  if (url.pathname === "/zones") return account.zones;
  if (url.pathname.endsWith("/d1/database")) {
    if (!body) return account.databases;
    account.databases.push(body);
    return body;
  }
  if (url.pathname.endsWith("/email/sending/subdomains")) {
    if (!body) return account.senders;
    const sender = { ...body, enabled: true };
    account.senders.push(sender);
    return sender;
  }
  if (url.pathname.endsWith("/email/routing/addresses")) {
    if (!body) return account.inboxes;
    const inbox = { ...body, verified: null };
    account.inboxes.push(inbox);
    return inbox;
  }
  if (url.pathname.endsWith("/challenges/widgets")) {
    if (!body) return account.widgets.map(({ secret, ...rest }) => rest);
    account.widgets.push({ ...body, sitekey: "site-key", secret: "bot-secret" });
    return account.widgets[0];
  }
  if (url.pathname.endsWith("/challenges/widgets/site-key")) return account.widgets[0];
  throw new Error(`Unexpected call: ${path}`);
}
const run = (options) =>
  setUpCloudflare({ call, domain: DOMAIN, host: "travel.site.example", database: "site-db", inbox: "owner@inbox.example", log: (text) => messages.push(text), warn: (text) => warnings.push(text), ...options });

test("setup: a new account gets everything, and a second run changes nothing", async () => {
  const keys = { accountId: "account1", botCheck: { sitekey: "site-key", secret: "bot-secret" } };
  assert.deepEqual(await run(), keys);
  assert.deepEqual(account.widgets[0].domains, ["travel.site.example"]);
  assert.deepEqual(account.databases, [{ name: "site-db" }]);
  assert.equal(account.senders[0].name, DOMAIN);
  assert.equal(account.inboxes.length, 1);
  assert.match(warnings.join(), /One click left/);

  account.created = [];
  warnings = [];
  account.inboxes[0].verified = "2026-12-24";
  assert.deepEqual(await run(), keys);
  assert.deepEqual(account.created, []);
  assert.deepEqual(warnings, []);
});

test("setup: missing secrets and email problems warn but don't stop the deploy", async () => {
  const failingEmail = (path, body) => (path.includes("/email/") ? Promise.reject(new Error("no permission")) : call(path, body));
  assert.equal((await run({ call: failingEmail })).accountId, "account1");
  assert.equal(warnings.length, 2);

  warnings = [];
  assert.equal((await run({ inbox: undefined })).accountId, "account1");
  assert.match(warnings.join(), /CONTACT_TO/);
});

test("setup: a token that can't see the domain stops the run", async () => {
  account.zones = [];
  await assert.rejects(run(), /can't see site\.example/);
});

test("setup: a token without the database permission stops the run and says what to add", async () => {
  const noDatabase = (path, body) => (path.includes("/d1/") ? Promise.reject(new Error("Authentication error")) : call(path, body));
  await assert.rejects(run({ call: noDatabase }), /D1 > Edit.*Authentication error/);
});

test("setup: a token without the Turnstile permission only warns", async () => {
  const noTurnstile = (path, body) => (path.includes("/challenges/") ? Promise.reject(new Error("Authentication error")) : call(path, body));
  assert.deepEqual(await run({ call: noTurnstile }), { accountId: "account1", botCheck: undefined });
  assert.match(warnings.join(), /Turnstile > Edit/);
});

test("setup: the inbox address and the bot check's secret are never printed", async () => {
  await run();
  assert.doesNotMatch([...messages, ...warnings].join(), /owner@|bot-secret/);
});
