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
import { PROTECTED_PATHS } from "../../worker/admin/index.js";
import worker from "../../worker/index.js";

const SITE = "https://travel.example";
const folder = mkdtempSync(join(tmpdir(), "admin-"));
let platform, env, published, ownerEmails, clientEmails, background;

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
const makeAdmin = () => run("INSERT INTO admins (user_id, since) VALUES ('owner', 1)");
const trip = (more = {}) => ({ title: "A week in Paris", clientName: "Pat", clientEmail: "pat@example.com", travellers: "Two", guide: "paris", startDate: "2027-06-12", plan: { days: [{ place: "Paris", items: [{ time: "09:30", text: "The Louvre" }] }], bookings: [{ what: "Hotel", status: "confirmed", code: "X1" }], checklist: ["Check passports", "Pack"] }, ...more });

// Three accounts without a password, which counts as a passkey-only account: the owner, a client whose address is confirmed, and a stranger.
beforeEach(async () => {
  ownerEmails = [];
  clientEmails = [];
  background = [];
  globalThis.fetch = async (url, options) => (clientEmails.push(JSON.parse(options.body)), Response.json({ id: "1" }));
  published = { change: 0, settings: {} };
  env = {
    ASSETS: { fetch: async () => Response.json(published) },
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

test("to anyone but an admin, every admin action and the page itself don't exist", async () => {
  await makeAdmin();
  assert.ok(PROTECTED_PATHS.length >= 9);
  for (const who of ["nobody", "eve"]) {
    for (const name of ["GET /api/account/admin", ...PROTECTED_PATHS]) {
      const [method, path] = name.split(" ");
      const response = method === "GET" ? await get(path.replace("/api/account", ""), who) : await post(path.replace("/api/account", ""), {}, who);
      assert.deepEqual([await answer(response, 404)], [await answer(await get("/nothing-here", who), 404)], `${name} as ${who}`);
    }
  }
  assert.ok(!("admin" in (await answer(await get("", "eve")))));
  assert.equal((await answer(await get("", "owner"))).admin, true);
});

test("the page goes to admins only, isn't kept by the browser, and stays shut when the database is down", async (context) => {
  await makeAdmin();
  env.ASSETS = { fetch: async (request) => new URL(request.url).pathname === "/admin/" ? new Response("the page") : new Response("missing", { status: 404 }) };
  const page = (who, path = "/admin/") => worker.fetch(new Request(`${SITE}${path}`, { headers: as(who) }), env);
  for (const path of ["/admin", "/admin/", "/admin/index.html"]) {
    for (const who of ["nobody", "eve"]) assert.equal((await page(who, path)).status, 404);
  }
  const shown = await page("owner");
  assert.deepEqual([shown.status, await shown.text(), shown.headers.get("cache-control")], [200, "the page", "private, no-store"]);
  await run("DELETE FROM admins");
  assert.equal((await page("owner")).status, 404, "a removed admin is out at once");
  context.mock.method(console, "error", () => {});
  env.DB = { prepare: () => { throw new Error("D1_ERROR"); } };
  assert.equal((await page("owner")).status, 404);
});

test("an admin with a password needs the authenticator app too", async () => {
  await makeAdmin();
  await run("INSERT INTO passwords (user_id, hash, changed_at) VALUES ('owner', 'x', 1)");
  assert.deepEqual(await answer(await get("/admin", "owner")), { state: "needs-two-steps" });
  await answer(await post("/admin/trips/create", trip(), "owner"), 403);
  await run("INSERT INTO authenticators (user_id, secret, confirmed_at) VALUES ('owner', 'x', 1)");
  assert.equal((await answer(await get("/admin", "owner"))).state, "ok");
});

test("requests are kept in full for the owner, can be closed and deleted, and go after a year", async () => {
  await makeAdmin();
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
  await makeAdmin();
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
  await makeAdmin();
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
  await makeAdmin();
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
  await makeAdmin();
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
  await makeAdmin();
  const { id } = await answer(await post("/admin/trips/create", trip(), "owner"));
  await answer(await post("/admin/trips/update", { ...trip({ title: "New" }), id, version: 1 }, "owner"));
  await answer(await post("/admin/trips/update", { ...trip({ title: "Old" }), id, version: 1 }, "owner"), 409);
  assert.equal((await answer(await post("/admin/settings", { version: 0, settings: { notice: "One" } }, "owner"))).version, 1);
  await answer(await post("/admin/settings", { version: 0, settings: { notice: "Two" } }, "owner"), 409);
  await answer(await post("/admin/settings", { version: 1, settings: { notice: "Three" } }, "owner"));
  assert.deepEqual((await answer(await get("/admin", "owner"))).settings, { notice: "Three" });
});

test("a trip that can't be right is refused", async () => {
  await makeAdmin();
  for (const wrong of [{ title: " " }, { clientEmail: "pat" }, { startDate: "2027-02-30" }, { guide: "../x" }, { plan: { bookings: [{ what: "" }] } }, { plan: { days: Array(61).fill({}) } }]) {
    await answer(await post("/admin/trips/create", trip(wrong), "owner"), 400);
  }
});

const siteChanges = async () => {
  const response = await worker.fetch(new Request(`${SITE}/api/site.js`), env);
  const page = { window: {}, document: { documentElement: { dataset: {} } }, setTimeout: () => {} };
  runInNewContext(await response.text(), page);
  assert.equal(page.document.documentElement.dataset.changing, Object.keys(page.window.siteChanges).join(" ") || undefined);
  return [JSON.parse(JSON.stringify(page.window.siteChanges)), response.headers.get("cache-control")];
};
const KEPT = "public, max-age=300";

test("pausing trips and the notice work at once, everything else waits until it is merged", async () => {
  await makeAdmin();
  assert.deepEqual(await siteChanges(), [{}, KEPT]);
  const typed = { headline: "  Go  places ", aboutText: "One\n\nTwo", longTripFee: 400, hiddenGuides: ["paris", "paris"], faq: [{ q: "Q", a: "A", link: "x" }], feesNote: "Real prices", notice: "Closed", bookingClosed: true };
  const reviewed = { headline: "Go places", aboutText: "One\n\nTwo", faq: [{ q: "Q", a: "A" }], longTripFee: 400, hiddenGuides: ["paris"] };
  const saved = await answer(await post("/admin/settings", { version: 0, settings: typed }, "owner"));
  assert.deepEqual(saved, { settings: { notice: "Closed", bookingClosed: true, ...reviewed }, version: 1, change: 1, published: {} });
  assert.deepEqual(await siteChanges(), [{ notice: "Closed", bookingClosed: true }, KEPT]);
  assert.equal((await contact({})).status, 409);
  assert.equal(ownerEmails.length, 0);
  // A change to the first panel alone isn't a new one to review.
  assert.equal((await answer(await post("/admin/settings", { version: 1, settings: { ...saved.settings, bookingClosed: false } }, "owner"))).change, 1);

  // Merged, with an edit by the reviewer. That is what counts from now on.
  published = { change: 1, settings: { ...reviewed, headline: "Go further" } };
  assert.deepEqual((await siteChanges())[0], { notice: "Closed", bookingClosed: false, ...published.settings });
  const now = await answer(await get("/admin", "owner"));
  assert.equal(now.settings.headline, "Go further");
  assert.ok(!("published" in now));
  // Saving that again changes nothing, and the next real change gets the next number.
  assert.equal((await answer(await post("/admin/settings", { version: 2, settings: now.settings }, "owner"))).change, 1);
  assert.equal((await answer(await post("/admin/settings", { version: 3, settings: { ...now.settings, headline: "Home" } }, "owner"))).change, 2);
  // Going back to what is on the site drops the change.
  const dropped = await answer(await post("/admin/settings", { version: 4, settings: now.settings }, "owner"));
  assert.ok(!("published" in dropped));
});

test("wrong settings are refused, and a page never waits for a slow database", async (context) => {
  await makeAdmin();
  for (const wrong of [{ shortTripFee: -1 }, { shortTripFee: 1.5 }, { hiddenGuides: ["<b>"] }, { faq: [{ q: "", a: "A" }] }, { headline: "x".repeat(101) }]) {
    await answer(await post("/admin/settings", { version: 0, settings: wrong }, "owner"), 400);
  }
  published = { change: 1, settings: { headline: "Reviewed" } };
  env.DB = { prepare: () => ({ first: () => new Promise(() => {}) }) };
  context.mock.method(console, "error", () => {});
  assert.deepEqual(await siteChanges(), [{ headline: "Reviewed" }, "no-store"]);
});

test("a client's download has their trips and requests, and deleting the account deletes them", async () => {
  await makeAdmin();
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
