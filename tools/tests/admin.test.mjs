// Tests of the admin API's rules (worker/admin/) against a real local D1 database.
// The page itself is tested in a browser by admin.mjs.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { runInNewContext } from "node:vm";
import { getPlatformProxy } from "wrangler";
import { newRecoveryCodes } from "../../worker/account/recovery.js";
import { OWNER_PATHS } from "../../worker/admin/index.js";
import worker from "../../worker/index.js";

const SITE = "https://travel.example";
const folder = mkdtempSync(join(tmpdir(), "admin-"));
let platform, env, ownerEmails, clientEmails, background;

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

const cookies = {};
const run = (sql, ...values) => env.DB.prepare(sql).bind(...values).run();
const settle = () => Promise.all(background.splice(0));
const ctx = { waitUntil: (work) => background.push(work) };
const as = (who) => ({ cookie: cookies[who] ?? "", origin: SITE });
const get = async (path, who) => worker.fetch(new Request(`${SITE}/api/account${path}`, { headers: as(who) }), env, ctx);
const post = (path, body, who) => worker.fetch(new Request(`${SITE}/api/account${path}`, { method: "POST", headers: as(who), body: JSON.stringify(body) }), env, ctx);
const contact = (fields, who) => worker.fetch(new Request(`${SITE}/api/contact`, { method: "POST", headers: as(who), body: new URLSearchParams({ name: "Pat Lee", email: "pat@example.com", destination: "Paris", message: "Slow days\nplease", ...fields }) }), env, ctx);
const answer = async (response, status = 200) => {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
};
const tokenIn = (email) => email.text.match(/#claim=([\w-]+)/)[1];
const makeOwner = () => run("INSERT INTO site_owner (id, user_id, since) VALUES (1, 'owner', 1)");
const trip = (more = {}) => ({ title: "A week in Paris", clientName: "Pat", clientEmail: "pat@example.com", travellers: "Two", guide: "paris", startDate: "2027-06-12", plan: { days: [{ place: "Paris", items: [{ time: "09:30", text: "The Louvre" }] }], bookings: [{ what: "Hotel", status: "confirmed", code: "X1" }], checklist: ["Check passports", "Pack"] }, ...more });

// Three accounts without a password, which counts as a passkey-only account: the owner, a client whose address is confirmed, and a stranger.
beforeEach(async () => {
  ownerEmails = [];
  clientEmails = [];
  background = [];
  globalThis.fetch = async (url, options) => (clientEmails.push(JSON.parse(options.body)), Response.json({ id: "1" }));
  env = {
    DB: platform.env.DB,
    ACCOUNT_RATE_LIMIT: { limit: async () => ({ success: true }) }, CONTACT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    CONTACT_EMAIL: { send: async (email) => ownerEmails.push(email) }, CONTACT_TO: "inbox@example.com", CONTACT_FROM: "travel@example.com",
    RESEND_API_KEY: "test", RESEND_URL: "https://resend.example/", ACCOUNT_FROM: "account@example.com",
  };
  for (const table of ["users", "inquiries", "client_trips", "site_settings", "email_sends"]) await run(`DELETE FROM ${table}`);
  for (const name of ["owner", "pat", "eve"]) {
    await run("INSERT INTO users (id, name, created_at) VALUES (?1, ?1, 1)", name);
    await run("INSERT INTO profiles (user_id, email, confirmed_at) VALUES (?, ?, ?)", name, `${name}@example.com`, name === "eve" ? null : 1);
    const { codes, inserts } = await newRecoveryCodes(env, name);
    await env.DB.batch(inserts);
    cookies[name] = (await post("/recover", { code: codes[0] })).headers.get("set-cookie").split(";")[0];
  }
  await settle();
  clientEmails = [];
});

test("every owner action is refused for visitors, other accounts, and everyone while there is no owner", async () => {
  const everyPath = async (who, status) => {
    for (const name of OWNER_PATHS) {
      const [method, path] = name.split(" ");
      const response = await (method === "GET" ? get : post)(path.replace("/api/account", ""), method === "GET" ? who : {}, who);
      assert.equal(response.status, status, `${name} as ${who}`);
    }
  };
  assert.ok(OWNER_PATHS.length >= 9);
  await everyPath("nobody", 401);
  await everyPath("eve", 403);
  await makeOwner();
  await everyPath("nobody", 401);
  await everyPath("eve", 403);
  await contact({});
  assert.deepEqual(await answer(await get("/admin", "eve")), { state: "not-owner" });
  assert.deepEqual(await answer(await get("/admin", "nobody")), { state: "signed-out" });
});

test("only the account that asked can use the emailed link, once, and only while there is no owner", async () => {
  await answer(await post("/admin/claim/ask", {}, "eve"));
  assert.equal(ownerEmails[0].to, "inbox@example.com");
  const evesToken = tokenIn(ownerEmails[0]);
  assert.ok(!JSON.stringify(await (await post("/admin/claim/ask", {}, "eve")).json()).includes(evesToken));
  await answer(await post("/admin/claim", { token: evesToken }, "owner"), 400); // the owner clicks a stranger's link
  await answer(await post("/admin/claim", { token: "guess" }, "eve"), 400);
  await answer(await post("/admin/claim", {}, "eve"), 400);
  assert.equal((await answer(await get("/admin", "owner"))).state, "no-owner");

  await answer(await post("/admin/claim/ask", {}, "owner"));
  const token = tokenIn(ownerEmails.at(-1));
  await run("UPDATE owner_claims SET expires_at = 1 WHERE user_id = 'owner'");
  await answer(await post("/admin/claim", { token }, "owner"), 400);
  await answer(await post("/admin/claim/ask", {}, "owner"));
  await answer(await post("/admin/claim", { token: tokenIn(ownerEmails.at(-1)) }, "owner"));
  assert.equal((await answer(await get("/admin", "owner"))).state, "ok");
  assert.equal((await answer(await get("", "owner"))).owner, true);
  assert.equal((await answer(await get("", "eve"))).owner, false);

  const latest = tokenIn(ownerEmails[1]);
  await answer(await post("/admin/claim", { token: latest }, "eve"), 400);
  await answer(await post("/admin/claim/ask", {}, "eve"), 403);
  await assert.rejects(run("INSERT INTO site_owner (id, user_id, since) VALUES (2, 'eve', 1)"), "the database can't hold a second owner");
});

test("asking for the link and using it need a recent sign-in", async () => {
  await run("UPDATE sessions SET verified_at = verified_at - 3600");
  await answer(await post("/admin/claim/ask", {}, "owner"), 403);
  await answer(await post("/admin/claim", { token: "x" }, "owner"), 403);
});

test("an owner with a password needs the authenticator app too", async () => {
  await makeOwner();
  await run("INSERT INTO passwords (user_id, hash, changed_at) VALUES ('owner', 'x', 1)");
  assert.deepEqual(await answer(await get("/admin", "owner")), { state: "needs-two-steps" });
  await answer(await post("/admin/trips/create", trip(), "owner"), 403);
  await run("INSERT INTO authenticators (user_id, secret, confirmed_at) VALUES ('owner', 'x', 1)");
  assert.equal((await answer(await get("/admin", "owner"))).state, "ok");
});

test("requests are kept in full for the owner, can be closed and deleted, and go after a year", async () => {
  await makeOwner();
  assert.equal((await contact({})).status, 200);
  assert.equal((await contact({ destination: "Rome" }, "pat")).status, 200);
  let { requests } = await answer(await get("/admin", "owner"));
  assert.deepEqual(requests.map(({ destination, account, message, status }) => [destination, account, message, status]), [["Rome", "pat", "Slow days\nplease", "new"], ["Paris", null, "Slow days\nplease", "new"]]);
  await answer(await post("/admin/requests/mark", { id: requests[0].id, status: "closed" }, "owner"));
  await answer(await post("/admin/requests/mark", { id: requests[0].id, status: "other" }, "owner"), 400);
  await answer(await post("/admin/requests/delete", { id: requests[1].id }, "owner"));
  await contact({ destination: "Oslo" });
  await run("UPDATE inquiries SET created_at = created_at - 366 * 24 * 3600 WHERE destination = 'Oslo'");
  ({ requests } = await answer(await get("/admin", "owner")));
  assert.deepEqual(requests.map(({ destination, status }) => [destination, status]), [["Rome", "closed"]]);
});

test("a contact form request still goes out when it can't be kept", async (context) => {
  context.mock.method(console, "error", () => {});
  env.DB = { prepare: () => { throw new Error("D1_ERROR: daily limit"); } };
  assert.equal((await contact({})).status, 200);
  assert.equal(ownerEmails.length, 1);
});

test("a client sees a trip only once it is shared, and only with a confirmed address", async () => {
  await makeOwner();
  const { id } = await answer(await post("/admin/trips/create", trip(), "owner"));
  assert.deepEqual((await answer(await get("", "pat"))).plannedTrips, []);
  await answer(await get(`/planned?id=${id}`, "pat"), 404);
  await answer(await post("/admin/trips/message", { id, text: "Hi" }, "owner"), 400);
  await answer(await post("/admin/trips/share", { id, shared: true }, "owner"));
  await settle();
  assert.deepEqual(clientEmails.map(({ to, subject }) => [to[0], subject]), [["pat@example.com", "Your trip plan is ready"]]);
  assert.deepEqual((await answer(await get("", "pat"))).plannedTrips, [{ id, title: "A week in Paris", startDate: "2027-06-12", days: 1 }]);
  const seen = await answer(await get(`/planned?id=${id}`, "pat"));
  assert.equal(seen.plan.days[0].items[0].text, "The Louvre");
  await answer(await get(`/planned?id=${id}`, "nobody"), 401);
  await answer(await get(`/planned?id=${id}`, "eve"), 404);

  // Eve types Pat's address, or the trip is for an address she never confirmed.
  await run("UPDATE profiles SET email = 'pat@example.com' WHERE user_id = 'eve'");
  await answer(await get(`/planned?id=${id}`, "eve"), 404);
  await answer(await post("/planned/message", { id, text: "Hi" }, "eve"), 404);
  await answer(await post("/planned/tick", { id, task: "Pack", done: true }, "eve"), 404);
  await answer(await post("/admin/trips/share", { id, shared: false }, "owner"));
  await answer(await get(`/planned?id=${id}`, "pat"), 404);
});

test("a trip from a signed-in request belongs to that account until the address is changed", async () => {
  await makeOwner();
  await contact({ email: "eve@elsewhere.example" }, "eve");
  const [{ id: request }] = (await answer(await get("/admin", "owner"))).requests;
  const { id } = await answer(await post("/admin/trips/create", trip({ request, clientEmail: "eve@elsewhere.example" }), "owner"));
  assert.equal((await answer(await get("/admin", "owner"))).requests[0].status, "planning");
  await answer(await post("/admin/trips/share", { id, shared: true }, "owner"));
  assert.equal((await answer(await get(`/admin/trip?id=${id}`, "owner"))).account, "eve");
  await answer(await get(`/planned?id=${id}`, "eve"));
  await answer(await post("/admin/trips/update", { ...trip(), id, version: 1 }, "owner"));
  await answer(await get(`/planned?id=${id}`, "eve"), 404);
  await answer(await get(`/planned?id=${id}`, "pat"));
});

test("clients tick tasks and write, and both sides get one email for several messages", async () => {
  await makeOwner();
  const { id } = await answer(await post("/admin/trips/create", trip(), "owner"));
  await answer(await post("/admin/trips/share", { id, shared: true }, "owner"));
  await answer(await post("/planned/tick", { id, task: "Pack", done: true }, "pat"));
  await answer(await post("/planned/tick", { id, task: "Something else", done: true }, "pat"), 400);
  assert.deepEqual((await answer(await get(`/admin/trip?id=${id}`, "owner"))).done, ["Pack"]);
  await settle();
  ownerEmails = [];
  clientEmails = [];
  for (const text of ["Hello", "One more thing"]) await answer(await post("/planned/message", { id, text }, "pat"));
  assert.equal((await answer(await get("/admin", "owner"))).trips[0].waiting, true);
  const { messages } = await answer(await post("/admin/trips/message", { id, text: "Sure" }, "owner"));
  await answer(await post("/admin/trips/message", { id, text: "Done" }, "owner"));
  assert.equal((await answer(await get("/admin", "owner"))).trips[0].waiting, false);
  assert.deepEqual(messages.map(({ fromAdvisor, text }) => [fromAdvisor, text]), [[false, "Hello"], [false, "One more thing"], [true, "Sure"]]);
  await answer(await post("/planned/message", { id, text: " " }, "pat"), 400);
  await answer(await post("/planned/message", { id, text: "x".repeat(1001) }, "pat"), 400);
  await settle();
  assert.equal(ownerEmails.length, 1);
  assert.deepEqual(clientEmails.map(({ subject }) => subject), ["Your advisor sent you a message"]);
});

test("trip news isn't held back by the cap on emails from one network", async () => {
  await makeOwner();
  for (let i = 0; i < 12; i++) {
    const clientEmail = `client${i}@example.com`;
    await run("INSERT INTO users (id, name, created_at) VALUES (?1, ?1, 1)", `client${i}`);
    await run("INSERT INTO profiles (user_id, email, confirmed_at) VALUES (?, ?, 1)", `client${i}`, clientEmail);
    const { id } = await answer(await post("/admin/trips/create", trip({ clientEmail }), "owner"));
    await answer(await post("/admin/trips/share", { id, shared: true }, "owner"));
  }
  await settle();
  assert.equal(clientEmails.length, 12);
});

test("an old copy of a trip or of the settings can't overwrite a newer one", async () => {
  await makeOwner();
  const { id } = await answer(await post("/admin/trips/create", trip(), "owner"));
  await answer(await post("/admin/trips/update", { ...trip({ title: "New" }), id, version: 1 }, "owner"));
  await answer(await post("/admin/trips/update", { ...trip({ title: "Old" }), id, version: 1 }, "owner"), 409);
  assert.equal((await answer(await post("/admin/settings", { version: 0, settings: { notice: "One" } }, "owner"))).version, 1);
  await answer(await post("/admin/settings", { version: 0, settings: { notice: "Two" } }, "owner"), 409);
  await answer(await post("/admin/settings", { version: 1, settings: { notice: "Three" } }, "owner"));
  assert.deepEqual((await answer(await get("/admin", "owner"))).settings, { notice: "Three" });
});

test("a trip that can't be right is refused", async () => {
  await makeOwner();
  for (const wrong of [{ title: " " }, { clientEmail: "pat" }, { startDate: "2027-02-30" }, { guide: "../x" }, { plan: { bookings: [{ what: "" }] } }, { plan: { days: Array(61).fill({}) } }]) {
    await answer(await post("/admin/trips/create", trip(wrong), "owner"), 400);
  }
});

test("visitors get the settings, only the known ones are kept, and closing stops the contact form", async (context) => {
  await makeOwner();
  const site = async () => {
    const response = await worker.fetch(new Request(`${SITE}/api/site.js`), env);
    const page = { window: {}, document: { documentElement: { dataset: {} } }, setTimeout: () => {} };
    runInNewContext(await response.text(), page);
    assert.equal(page.document.documentElement.dataset.changing, Object.keys(page.window.siteChanges).join(" ") || undefined);
    return JSON.parse(JSON.stringify(page.window.siteChanges));
  };
  assert.deepEqual(await site(), {});
  const settings = { headline: "  Go  places ", aboutText: "One\n\nTwo", longTripFee: 400, hiddenGuides: ["paris", "paris"], faq: [{ q: "Q", a: "A", link: "x" }], feesNote: "Real prices", bookingClosed: true };
  await answer(await post("/admin/settings", { version: 0, settings }, "owner"));
  assert.deepEqual(await site(), { headline: "Go places", aboutText: "One\n\nTwo", longTripFee: 400, hiddenGuides: ["paris"], faq: [{ q: "Q", a: "A" }], bookingClosed: true });
  assert.equal((await contact({})).status, 409);
  assert.equal(ownerEmails.length, 0);
  // A database that never answers must not hold up the page.
  const { DB } = env;
  env.DB = { prepare: () => ({ first: () => new Promise(() => {}) }) };
  context.mock.method(console, "error", () => {});
  assert.deepEqual(await site(), {});
  env.DB = DB;
  for (const wrong of [{ shortTripFee: -1 }, { shortTripFee: 1.5 }, { hiddenGuides: ["<b>"] }, { faq: [{ q: "", a: "A" }] }, { headline: "x".repeat(101) }]) {
    await answer(await post("/admin/settings", { version: 1, settings: wrong }, "owner"), 400);
  }
});

test("a client's download has their trips and requests, and deleting the account deletes them", async () => {
  await makeOwner();
  await contact({}, "pat");
  const { id } = await answer(await post("/admin/trips/create", trip(), "owner"));
  await answer(await post("/admin/trips/share", { id, shared: true }, "owner"));
  await answer(await post("/planned/message", { id, text: "Hello" }, "pat"));
  const data = await answer(await get("/data", "pat"));
  assert.equal(data.plannedTrips[0].messages[0].text, "Hello");
  assert.equal(data.requestsWeReceived[0].message, "Slow days\nplease");
  await answer(await post("/delete", {}, "pat"));
  const { requests, trips } = await answer(await get("/admin", "owner"));
  assert.deepEqual([requests, trips], [[], []]);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS count FROM trip_messages").first()).count, 0);
});
