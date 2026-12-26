// Tests for tools/setup-cloudflare.mjs against a fake Cloudflare. Run: npm test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { setUpCloudflare } from "../setup-cloudflare.mjs";

const DOMAIN = "site.example";

let account;
let messages;
let warnings;
beforeEach(() => {
  account = { zones: [{ id: "zone1", account: { id: "account1" } }], databases: [], senders: [], inboxes: [], created: [] };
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
  throw new Error(`Unexpected call: ${path}`);
}
const run = (options) =>
  setUpCloudflare({ call, domain: DOMAIN, database: "site-db", inbox: "owner@inbox.example", log: (text) => messages.push(text), warn: (text) => warnings.push(text), ...options });

test("setup: a new account gets everything, and a second run changes nothing", async () => {
  assert.equal(await run(), "account1");
  assert.deepEqual(account.databases, [{ name: "site-db" }]);
  assert.equal(account.senders[0].name, DOMAIN);
  assert.equal(account.inboxes.length, 1);
  assert.match(warnings.join(), /One click left/);

  account.created = [];
  warnings = [];
  account.inboxes[0].verified = "2026-12-24";
  await run();
  assert.deepEqual(account.created, []);
  assert.deepEqual(warnings, []);
});

test("setup: missing secrets and email problems warn but don't stop the deploy", async () => {
  const failingEmail = (path, body) => (path.includes("/email/") ? Promise.reject(new Error("no permission")) : call(path, body));
  assert.equal(await run({ call: failingEmail }), "account1");
  assert.equal(warnings.length, 2);

  warnings = [];
  assert.equal(await run({ inbox: undefined }), "account1");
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

test("setup: the inbox address is never printed", async () => {
  await run();
  assert.doesNotMatch([...messages, ...warnings].join(), /owner@/);
});
