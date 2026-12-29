// Tests of replying to clients from the admin page (worker/conversation/) against a real local D1 database,
// and of tools/setup-replies.mjs against a fake Cloudflare.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { getPlatformProxy } from "wrangler";
import { setUpReplies } from "../setup-replies.mjs";
import { newRecoveryCodes } from "../../worker/account/recovery.js";
import { splitQuoted } from "../../worker/conversation/quoted.js";
import worker from "../../worker/index.js";

const SITE = "https://travel.example";
const folder = mkdtempSync(join(tmpdir(), "conversation-"));
const realFetch = globalThis.fetch;
let platform, env, ownerEmails, sent, refusal;

before(async () => {
  platform = await getPlatformProxy({ persist: { path: folder }, remoteBindings: false });
  for (const file of readdirSync("migrations").sort()) {
    const statements = readFileSync(join("migrations", file), "utf8").replace(/^--.*$/gm, "").split(";").map((text) => text.trim()).filter(Boolean);
    await platform.env.DB.batch(statements.map((text) => platform.env.DB.prepare(text)));
  }
});
after(async () => {
  globalThis.fetch = realFetch;
  await platform.dispose();
  rmSync(folder, { recursive: true });
});

const cookies = {};
const run = (sql, ...values) => env.DB.prepare(sql).bind(...values).run();
const ctx = { waitUntil: () => {} };
const as = (who) => ({ cookie: cookies[who] ?? "", origin: SITE });
const get = (path, who) => worker.fetch(new Request(`${SITE}/api/account${path}`, { headers: as(who) }), env, ctx);
const post = (path, body, who) => worker.fetch(new Request(`${SITE}/api/account${path}`, { method: "POST", headers: as(who), body: JSON.stringify(body) }), env, ctx);
const answer = async (response, status = 200) => {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
};
const contact = (who) => worker.fetch(new Request(`${SITE}/api/contact`, { method: "POST", headers: as(who), body: new URLSearchParams({ name: "Pat Lee", email: "Pat@example.com", destination: "Paris", message: "Hello <there>" }) }), env, ctx);
const overview = async () => answer(await get("/admin", "owner"));
const list = async () => (await overview()).requests;
const reply = async (body, status) => answer(await post("/admin/requests/reply", body, "owner"), status);

// An email as Cloudflare hands it over.
async function receive(to, body, { from = "pat@example.com", id = "", type = "text/plain; charset=utf-8" } = {}) {
  const email = { to, rejected: null, forwarded: [], setReject: (reason) => (email.rejected = reason), forward: async (address) => email.forwarded.push(address) };
  email.raw = new Response([`From: Pat <${from}>`, `To: ${to}`, "Subject: Re: hello", ...(id ? [`Message-ID: ${id}`] : []), "MIME-Version: 1.0", `Content-Type: ${type}`, "", body].join("\r\n")).body;
  await worker.email(email, env, ctx);
  return email;
}

beforeEach(async () => {
  [ownerEmails, sent, refusal] = [[], [], null];
  globalThis.fetch = async (url, options) => (refusal ? Response.json({ name: refusal }, { status: 429 }) : (sent.push(JSON.parse(options.body)), Response.json({ id: "1" })));
  const limit = { limit: async () => ({ success: true }) };
  env = {
    DB: platform.env.DB, ACCOUNT_RATE_LIMIT: limit, CONTACT_RATE_LIMIT: limit,
    ASSETS: { fetch: async () => Response.json({ change: 0, settings: {} }) },
    CONTACT_EMAIL: { send: async (email) => ownerEmails.push(email) }, CONTACT_TO: "inbox@example.com", CONTACT_FROM: "site@example.com",
    RESEND_API_KEY: "test", RESEND_URL: "https://resend.example/", ACCOUNT_FROM: "site@mail.example.com", REPLY_ADDRESS: "answers@example.com", REPLIES_ON: "yes",
  };
  for (const table of ["users", "inquiries", "admin_activity"]) await run(`DELETE FROM ${table}`);
  for (const name of ["owner", "pat"]) {
    await run("INSERT INTO users (id, name, created_at) VALUES (?1, ?1, 1)", name);
    const { codes, inserts } = await newRecoveryCodes(env, name);
    await env.DB.batch(inserts);
    cookies[name] = (await post("/recover", { code: codes[0] })).headers.get("set-cookie").split(";")[0];
  }
  await run("INSERT INTO admins (user_id, since) VALUES ('owner', 1)");
  await contact("pat");
  [ownerEmails, sent] = [[], []];
});

test("a reply is emailed, the answer comes back under the same message, and the next reply has the history", async () => {
  let [message] = await list();
  assert.deepEqual([message.conversation, message.waiting], [[], false]);
  await reply({ id: message.id, text: " Hi Pat,\r\n<b>thanks</b> " });
  const [first] = sent;
  assert.deepEqual([first.to, first.from, first.subject, first.headers], [["Pat@example.com"], "Gredin Travel Advisor <site@mail.example.com>", "Your trip request", undefined]);
  assert.match(first.reply_to, /^answers\+[a-z2-7]{20}@example\.com$/);
  assert.match(first.text, /^Hi Pat,\n<b>thanks<\/b>\n[\s\S]*Pat Lee wrote:\n> Hello <there>$/);
  assert.ok(first.html.includes("&#60;b&#62;thanks") && !first.html.includes("<b>"));
  assert.equal((await list())[0].status, "answered");

  // Email programs may change the capitals in an address.
  const email = await receive(first.reply_to.toUpperCase(), "Great, see you!\r\n\r\nOn Mon, Dec 28, 2026 at 9:15 AM Chris Fickess\r\n<site@mail.example.com> wrote:\r\n\r\n> Hi Pat,\r\n> thanks\r\n", { id: "<a1@mail.example>" });
  assert.deepEqual([email.rejected, email.forwarded], [null, []]);
  [message] = await list();
  assert.deepEqual([message.status, message.waiting], ["new", true]);
  assert.deepEqual(message.conversation.map(({ fromVisitor, sender, text }) => [fromVisitor, sender, text]), [[false, "", "Hi Pat,\n<b>thanks</b>"], [true, "", "Great, see you!"]]);
  assert.match(message.conversation[1].quoted, /^On Mon, Dec 28/);
  assert.equal(ownerEmails.length, 1);
  assert.equal(ownerEmails[0].to, "inbox@example.com");
  assert.match(ownerEmails[0].text, new RegExp(`Great, see you![\\s\\S]*/admin/#requests=${message.id}$`));

  await reply({ id: message.id, text: "Friday then?", seen: message.conversation[1].id });
  assert.equal(sent[1].reply_to, first.reply_to, "one address for the whole conversation");
  assert.equal(sent[1].subject, `Re: ${first.subject}`);
  assert.deepEqual(sent[1].headers, { "In-Reply-To": "<a1@mail.example>", References: "<a1@mail.example>" });
  assert.match(sent[1].text, /^Friday then\?[\s\S]*> Great, see you![\s\S]*> Hi Pat,[\s\S]*> Hello <there>$/);
  assert.ok(!sent[1].text.includes("On Mon, Dec 28, 2026 at"), "quotes aren't quoted again");
  [message] = await list();
  assert.deepEqual([message.status, message.waiting, message.conversation.length], ["answered", false, 3]);
});

test("an answer that came in while the reply was written keeps waiting", async () => {
  const [{ id }] = await list();
  await reply({ id, text: "One" });
  await receive(sent[0].reply_to, "Wait!");
  await reply({ id, text: "Two", seen: (await list())[0].conversation[0].id });
  assert.deepEqual([(await list())[0].status, (await list())[0].waiting], ["new", true]);
  await answer(await post("/admin/requests/mark", { id, status: "answered" }, "owner"));
  assert.equal((await list())[0].waiting, false);
});

test("a request that is being planned stays that way, and still says that an answer waits", async () => {
  const [{ id }] = await list();
  await answer(await post("/admin/requests/mark", { id, status: "planning" }, "owner"));
  await reply({ id, text: "Hi" });
  await receive(sent[0].reply_to, "Hello");
  assert.deepEqual([(await list())[0].status, (await list())[0].waiting], ["planning", true]);
  await run("UPDATE inquiries SET status = 'closed'");
  await receive(sent[0].reply_to, "One more thing");
  assert.equal((await list())[0].status, "new", "a closed one opens again");
});

test("a reply that can't be sent isn't kept, and says why", async (context) => {
  context.mock.method(console, "error", () => {});
  const [{ id }] = await list();
  await reply({ id, text: " " }, 400);
  await reply({ id, text: "x".repeat(5001) }, 400);
  await reply({ id: 999, text: "x" }, 404);
  refusal = "daily_quota_exceeded";
  assert.match((await reply({ id, text: "x" }, 502)).error, /Try again tomorrow/);
  assert.deepEqual([(await list())[0].conversation, (await list())[0].status], [[], "new"]);
  delete env.REPLIES_ON;
  assert.equal((await overview()).canReply, false);
  await reply({ id, text: "x" }, 503);
});

test("emails without a right key are refused, and one that is delivered twice is kept once", async () => {
  const [{ id }] = await list();
  await reply({ id, text: "Hi" });
  for (const to of ["answers@example.com", "answers+short@example.com", `answers+${"a".repeat(20)}@example.com`]) assert.ok((await receive(to, "Spam")).rejected, to);
  await receive(sent[0].reply_to, "Once", { id: "<b@x>" });
  await receive(sent[0].reply_to, "Once", { id: "<b@x>" });
  assert.equal((await list())[0].conversation.length, 2);
  assert.equal(ownerEmails.length, 1);
});

test("files go to the owner's inbox, HTML becomes text, and another sender is named", async () => {
  const [{ id }] = await list();
  await reply({ id, text: "Hi" });
  const parts = ["--b", "Content-Type: text/html; charset=utf-8", "", "<style>p { color: red }</style><p>See <b>this</b>&nbsp;&amp; that &lt;3</p><p>Pat</p><script>alert(1)</script>", "--b", 'Content-Type: application/pdf; name="plan.pdf"', 'Content-Disposition: attachment; filename="plan.pdf"', "", "x", "--b--"];
  const email = await receive(sent[0].reply_to, parts.join("\r\n"), { from: "pat@work.example", type: "multipart/mixed; boundary=b" });
  assert.deepEqual(email.forwarded, ["inbox@example.com"]);
  const { sender, text, files } = (await list())[0].conversation[1];
  assert.deepEqual([sender, files], ["pat@work.example", "plan.pdf"]);
  assert.equal(text, "See this & that <3\nPat");
});

test("an answer that can't be kept is passed on to the owner", async (context) => {
  context.mock.method(console, "error", () => {});
  const [{ id }] = await list();
  await reply({ id, text: "Hi" });
  for (let i = 0; i < 4; i++) await env.DB.batch(Array.from({ length: 50 }, () => env.DB.prepare("INSERT INTO conversation (parent_id, from_visitor, text, created_at) VALUES (?, 1, 'x', 1)").bind(id)));
  assert.deepEqual((await receive(sent[0].reply_to, "Full")).forwarded, ["inbox@example.com"]);
  env.DB = { prepare: () => { throw new Error("D1_ERROR"); } };
  assert.deepEqual((await receive(sent[0].reply_to, "Down")).forwarded, ["inbox@example.com"]);
});

test("the emails are in the visitor's download, and go with the message", async () => {
  const [{ id }] = await list();
  await reply({ id, text: "Hi" });
  await receive(sent[0].reply_to, "Bye");
  const { requestsWeReceived } = await answer(await get("/data", "pat"));
  assert.deepEqual(requestsWeReceived[0].emails.map(({ from, text }) => [from, text]), [["Gredin Travel Advisor", "Hi"], ["you", "Bye"]]);
  await answer(await post("/admin/requests/delete", { id }, "owner"));
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS count FROM conversation").first()).count, 0);
  assert.ok((await receive(sent[0].reply_to, "Still there?")).rejected);
});

const mine = async (who = "pat") => (await answer(await get("", who))).requests;

test("visitors read the replies in their account and answer there", async () => {
  const [{ id, inAccount }] = await list();
  assert.equal(inAccount, true);
  let [own] = await mine();
  assert.deepEqual([own.canAnswer, own.unread, own.conversation], [true, false, []]);
  await reply({ id, text: "Hi Pat" });
  assert.match(sent[0].text, /or in your account:\nhttps:\S+\/account\/#replies\nYou get it/);
  assert.match(sent[0].html, /<a href="https:[^"]+\/account\/#replies">https:/);
  [own] = await mine();
  assert.equal(own.unread, true);
  assert.deepEqual(own.conversation.map(({ fromVisitor, text }) => [fromVisitor, text]), [[false, "Hi Pat"]]);

  const seen = own.conversation[0].id;
  await answer(await post("/requests/read", { id: own.id, seen: seen - 1 }, "pat"));
  assert.equal((await mine())[0].unread, true, "a reply that wasn't on the page stays unread");
  await answer(await post("/requests/read", { id: own.id, seen }, "pat"));
  assert.equal((await mine())[0].unread, false);

  await answer(await post("/requests/answer", { id: own.id, text: " Friday\r\nworks ", seen }, "pat"));
  const [message] = await list();
  assert.deepEqual([message.status, message.waiting, message.conversation.at(-1).text], ["new", true, "Friday\nworks"]);
  assert.deepEqual([ownerEmails.length, ownerEmails[0].subject], [1, "Pat Lee wrote back"]);
  // Nothing was emailed to us, so there is no email a "Re:" could be about.
  await reply({ id, text: "Great", seen: message.conversation.at(-1).id });
  assert.ok(!sent[1].subject.startsWith("Re:"));
  // Answers by email show up in the account too, without what they quote.
  await receive(sent[1].reply_to, "Thanks!\n\nOn Dec 28, 2026, at 9:15, Chris <c@example.com> wrote:\n\n> Hi");
  assert.deepEqual((await mine())[0].conversation.map(({ text }) => text), ["Hi Pat", "Friday\nworks", "Great", "Thanks!"]);
});

test("nobody can read or answer somebody else's conversation, and answers have limits", async () => {
  const [{ id }] = await list();
  await reply({ id, text: "Hi" });
  const [own] = await mine();
  assert.deepEqual(await mine("owner"), []);
  await answer(await post("/requests/answer", { id: own.id, text: "x" }, "owner"), 404);
  await answer(await post("/requests/answer", { id: own.id, text: "x" }), 401);
  await answer(await post("/requests/read", { id: own.id, seen: 1e9 }, "owner"));
  assert.equal((await mine())[0].unread, true);
  await answer(await post("/requests/answer", { id: own.id, text: " " }, "pat"), 400);
  await answer(await post("/requests/answer", { id: own.id, text: "x".repeat(5001) }, "pat"), 400);
  for (let i = 0; i < 20; i++) await answer(await post("/requests/answer", { id: own.id, text: "x" }, "pat"));
  await answer(await post("/requests/answer", { id: own.id, text: "x" }, "pat"), 429);
  assert.equal(ownerEmails.length, 20);
});

test("a conversation leaves the account when either side deletes it", async () => {
  await contact("pat");
  const [second, first] = await list();
  const [newest] = await mine();
  await answer(await post("/requests/remove", { id: newest.id }, "pat"));
  await reply({ id: second.id, text: "Hi" });
  assert.ok(!sent[0].text.includes("account"), "only by email then");
  await answer(await post("/admin/requests/delete", { id: first.id }, "owner"));
  const [left] = await mine();
  assert.deepEqual([left.canAnswer, left.conversation], [false, []]);
  await answer(await post("/requests/answer", { id: left.id, text: "x" }, "pat"), 404);
});

test("the migration links what was sent before it", async () => {
  await contact("pat");
  await run("UPDATE inquiries SET created_at = created_at - 3600 WHERE id = (SELECT MIN(id) FROM inquiries)");
  await run("UPDATE trip_requests SET created_at = created_at - 3599 WHERE id = (SELECT MIN(id) FROM trip_requests)");
  const links = async () => (await env.DB.prepare("SELECT received_id FROM trip_requests ORDER BY id").all()).results.map((row) => row.received_id);
  const right = await links();
  await run("UPDATE trip_requests SET received_id = NULL");
  const file = readdirSync("migrations").find((name) => name.endsWith("_account_replies.sql"));
  await run(readFileSync(join("migrations", file), "utf8").match(/^UPDATE [^;]+/m)[0]);
  assert.deepEqual(await links(), right);
});

test("quoted emails are folded away, and nothing is hidden when in doubt", () => {
  const cases = [
    ["Yes\n\nOn Dec 28, 2026, at 9:15, Chris <c@example.com> wrote:\n\n> Hi", "Yes"],
    ["Yes\n\n-----Original Message-----\nFrom: Chris\nHi", "Yes"],
    ["Yes\n\n________________________________\nFrom: Chris\nSent: Monday\nHi", "Yes"],
    ["Yes\n\nFrom: Chris <c@example.com>\nSent: Monday\nTo: Pat\n\nHi", "Yes"],
    ["Ja\n\nAm Mo., 28. Dez. 2026 um 09:15 Uhr schrieb Chris:\n\n> Hi", "Ja"],
    ["Yes\n> Hi\n> there", "Yes"],
  ];
  for (const [text, fresh] of cases) assert.equal(splitQuoted(text).text, fresh, text);
  for (const text of ["Just text: with a colon", "> Hi\n\nYes", "> only a quote", "See below\n\nOn Dec 28, 2026 Chris wrote:\n> Friday?\nYes\n> Where?\nHere", "From: here to there\nis far"]) assert.deepEqual(splitQuoted(text), { text, quoted: "" }, text);
});

test("setup: turns on what is missing, changes nothing the second time, and leaves other rules alone", async () => {
  const account = { settings: { enabled: false }, rules: Array.from({ length: 50 }, (_, index) => ({ matchers: [{ type: "literal", field: "to", value: `other${index}@site.example` }] })), changes: [] };
  const call = async (path, body, method) => {
    const url = new URL(path, "https://fake");
    if (body) account.changes.push(`${method ?? "POST"} ${url.pathname}`);
    if (url.pathname === "/zones") return url.searchParams.get("name") === "site.example" ? [{ id: "z" }] : [];
    if (url.pathname.endsWith("/routing/dns")) return (account.settings.enabled = true);
    if (url.pathname.endsWith("/routing")) return Object.assign(account.settings, body);
    if (body) return account.rules.push(body);
    const page = Number(url.searchParams.get("page"));
    return account.rules.slice((page - 1) * 50, page * 50);
  };
  const setUp = (worker = "site") => setUpReplies({ call, address: "answers@site.example", worker, log: () => {} });
  await setUp();
  assert.deepEqual(account.changes, ["POST /zones/z/email/routing/dns", "PATCH /zones/z/email/routing", "POST /zones/z/email/routing/rules"]);
  assert.deepEqual([account.settings.support_subaddress, account.rules[50].actions], [true, [{ type: "worker", value: ["site"] }]]);
  account.changes = [];
  await setUp();
  assert.deepEqual(account.changes, []);
  await assert.rejects(setUp("another"), /goes somewhere else/);
});

test("replies can be set up when Email Routing was turned on by hand", async () => {
  const refuse = (status) => { throw Object.assign(new Error(`refused ${status}`), { status }); };
  const setUp = async ({ records = [], status = 403 }) => {
    const changes = [], logged = [];
    const call = async (path, body, method = body ? "POST" : "GET") => {
      if (path.startsWith("/zones?")) return [{ id: "z" }];
      if (!path.includes("/rules")) return refuse(status);
      if (method === "GET") return [];
      changes.push(`${method} ${path}`);
    };
    const lookUp = async () => (records.length ? records.map((exchange) => ({ exchange })) : refuse("ENODATA"));
    await setUpReplies({ call, address: "answers@site.example", worker: "site", log: (line) => logged.push(line), lookUp });
    return { changes, logged: logged.join(" ") };
  };
  const { changes, logged } = await setUp({ records: ["route1.mx.cloudflare.net"] });
  assert.deepEqual(changes, ["POST /zones/z/email/routing/rules"]);
  assert.match(logged, /subaddressing/);
  await assert.rejects(setUp({}), /isn't on yet/);
  await assert.rejects(setUp({ records: ["mx.other.example"] }), /isn't on yet/);
  await assert.rejects(setUp({ records: ["route1.mx.cloudflare.net"], status: 500 }), /refused 500/);
});
