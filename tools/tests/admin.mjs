// The admin page from start to finish in a real browser: adding an admin, planning a trip from
// a request, the client's side of it, and the site settings. Runs against the real Worker and a
// throwaway local database, and nothing leaves this machine. SHOTS=folder saves screenshots.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const PORT = 4524, BASE = `http://localhost:${PORT}`;
const folder = mkdtempSync(join(tmpdir(), "admin-"));
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const migrated = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--local", "--persist-to", folder], { encoding: "utf8" });
assert.equal(migrated.status, 0, migrated.stderr);
const until = async (what, check) => {
  for (let i = 0; i < 240; i++) { const found = await check(); if (found) return found; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`Waited too long for ${what}`);
};
// Stands in for Resend, which sends the emails to customers.
const clientEmails = [];
const resend = createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part)).on("end", () => { clientEmails.push(JSON.parse(body)); response.setHeader("content-type", "application/json"); response.end('{"id":"1"}'); });
}).listen(4525);
const pinFor = (address) => until(`a PIN for ${address}`, () => clientEmails.find(({ to, subject }) => to[0] === address && subject.includes("is your PIN"))?.subject.slice(0, 6));

const server = spawn(process.execPath, [wrangler, "dev", "--port", String(PORT), "--host", `localhost:${PORT}`, "--upstream-protocol", "http", "--persist-to", folder, "--var", "CONTACT_TO:inbox@example.com", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://localhost:4525/", "--var", "REPLIES_ON:yes", "--show-interactive-dev-session=false"], { stdio: "pipe" });
const standardSettings = readFileSync("public/site-settings.json");
writeFileSync("dist/site-settings.json", standardSettings);
process.on("exit", () => { server.kill(); writeFileSync("dist/site-settings.json", standardSettings); rmSync(folder, { recursive: true, force: true }); });
// wrangler dev writes the emails to the site's inbox to files, and says where.
let log = "";
for (const stream of [server.stdout, server.stderr]) stream.on("data", (part) => (log += part));
const inboxEmail = (text) => until(`an email with "${text}"`, () => [...log.matchAll(/(\/\S+\.txt)/g)].map(([path]) => { try { return readFileSync(path, "utf8"); } catch { return ""; } }).find((email) => email.includes(text)));
await until("wrangler dev", async () => { try { return (await fetch(`${BASE}/api/account`)).ok; } catch { return false; } });

const ok = (message) => console.log("ok " + message);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
let addresses = 0;

// A person with a browser of their own, signed up with a passkey and a confirmed email address.
async function person(name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  // Every request counts towards one visitor's limit of 30 a minute, and this run is faster than any person.
  const newAddress = () => context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.1.0.${++addresses}` });
  await newAddress();
  const heading = (text) => page.locator("main h2", { hasText: text }).first().waitFor();
  const status = (text) => page.locator(".account-status, .form-error, .field-error", { hasText: text }).first().waitFor().catch(async () => { throw new Error(`Expected "${text}", but the page says "${(await page.locator(".account-status, .form-error, .field-error").allTextContents()).join(" ")}"`); });
  const email = `${name.toLowerCase()}@example.com`;
  await page.goto(`${BASE}/account/#sign-up`);
  await page.fill("[name=username]", name);
  await page.fill("[name=email]", email);
  await page.click("[data-action=passkey]");
  await heading("Save your backup codes");
  await page.check("[data-form=saved] input");
  await page.click("[data-form=saved] button");
  await page.fill("[name=code]", await pinFor(email));
  await page.click("[data-form=email-pin] [type=submit]");
  await status("address is confirmed");
  return { page, heading, status, newAddress, close: async () => { assert.deepEqual(errors, []); await context.close(); } };
}
async function shot(page, name, { width = 1280 } = {}) {
  if (!process.env.SHOTS) return;
  await page.setViewportSize({ width, height: 900 });
  await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
}
const noSidewaysScroll = async (page) => {
  await page.setViewportSize({ width: 390, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "the page fits a phone");
  await page.setViewportSize({ width: 1280, height: 900 });
};
const axeSource = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
async function accessible(page) {
  // A button that lands under the mouse changes color for a moment, and can't be measured then.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.evaluate(axeSource);
  const { violations } = await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }));
  assert.deepEqual(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(", ")}`), []);
}

try {
  const [gwen, pat] = await Promise.all([person("Gwen"), person("Pat")]);
  {
    // To everyone, the page is one that doesn't exist, whether or not they are signed in.
    const look = async ({ request }, path) => { const response = await request.get(BASE + path, { maxRedirects: 0 }); return [response.status(), await response.text(), response.headers()["content-security-policy"]]; };
    const missing = await look(pat.page.context(), "/nothing-here/");
    assert.equal(missing[0], 404);
    assert.ok(missing[2]);
    const stranger = await browser.newContext();
    for (const context of [stranger, pat.page.context(), gwen.page.context()]) for (const path of ["/admin", "/admin/", "/admin/index.html"]) assert.deepEqual(await look(context, path), missing, path);
    await stranger.close();
    // The workflow adds admins by username, however it is capitalised.
    const admins = (action, username) => {
      writeFileSync(join(folder, "event.json"), JSON.stringify({ inputs: { action, username } }));
      return spawnSync(process.execPath, ["tools/admins.mjs", "--local", "--persist-to", folder], { encoding: "utf8", env: { ...process.env, GITHUB_EVENT_PATH: join(folder, "event.json") } });
    };
    for (const wrong of ["nobody-here", "x' OR '1'='1", ""]) assert.equal(admins("add", wrong).status, 1, wrong);
    for (const [action, count] of [["add", 1], ["remove", 0], ["add", 1]]) {
      const { status, stdout, stderr } = admins(action, " gwen ");
      assert.equal(status, 0, stdout + stderr);
      assert.match(stdout, new RegExp(`Admins now: ${count}`));
      assert.ok(!/gwen/i.test(stdout.replace(/::add-mask::.*/g, "") + stderr), "the log doesn't name the admin");
    }
    await gwen.page.goto(`${BASE}/account/`);
    await gwen.page.click("text=Admin page");
    await gwen.heading("Overview");
    // With nothing in them yet, the tabs say what they are for and what to do first.
    for (const [tab, text] of [["overview", "All caught up"], ["requests", "No requests yet"], ["trips", "No trips yet"], ["clients", "No clients yet"], ["calendar", "Nothing is planned"], ["replies", "Ready-made replies"], ["guides", "Paris"]]) {
      await gwen.page.goto(`${BASE}/admin/#${tab}`);
      await gwen.page.locator("main", { hasText: text }).waitFor();
      await accessible(gwen.page);
      await noSidewaysScroll(gwen.page);
      await shot(gwen.page, `empty-${tab}-phone`, { width: 390 });
    }
    await gwen.page.goto(`${BASE}/admin/#new-trip-from=barcelona`);
    await gwen.heading("New trip");
    assert.equal(await gwen.page.inputValue("[name=guide]"), "barcelona");
    await pat.page.goto(`${BASE}/account/`);
    await pat.heading("Hello, Pat");
    assert.equal(await pat.page.locator("text=Admin page").count(), 0);
    assert.equal((await look(pat.page.context(), "/admin/"))[0], 404);
    ok("only an account added from the repository gets the admin page, and nobody else can see there is one");
  }
  {
    const { page } = pat;
    await page.goto(`${BASE}/contact/?to=Paris`);
    await page.fill(".contact-form [name=name]", "Pat Lee");
    await page.fill(".contact-form [name=email]", "pat@example.com");
    await page.fill(".contact-form [name=dates]", "Mid June, about a week");
    await page.click(".form-more summary");
    await page.fill(".contact-form [name=message]", "Slow mornings, please.");
    await page.selectOption(".contact-form [name=travellers]", "Two of us");
    await page.click(".contact-form [type=submit]");
    await page.locator(".form-status", { hasText: "in your account" }).waitFor();
  }
  let tripId;
  {
    const { page, heading, status } = gwen;
    await gwen.newAddress();
    await page.goto(`${BASE}/admin/`);
    await page.locator(".admin-links li", { hasText: "Pat Lee" }).waitFor();
    await accessible(page);
    await shot(page, "overview-busy");
    await page.locator(".admin-links li", { hasText: "Pat Lee" }).locator("a").click();
    await page.locator(".admin-card", { hasText: "Slow mornings" }).waitFor();
    assert.match(await page.textContent(".admin-tabs"), /Requests\s*1/);
    await accessible(page);
    await noSidewaysScroll(page);
    await shot(page, "requests");
    // A reply goes out from the page, and what the client writes back shows up under the request.
    const card = page.locator(".admin-card", { hasText: "Slow mornings" });
    await card.locator(".talk-reply summary").click();
    await card.locator("textarea").fill("Hi Pat,\n\n<b>gladly</b>.");
    await card.locator(".talk-reply [type=submit]").click();
    await status("Sent to Pat Lee");
    const reply = await until("the reply", () => clientEmails.find(({ subject }) => subject === "Your trip request"));
    assert.deepEqual(reply.to, ["pat@example.com"]);
    await card.locator(".talk-entry.is-mine", { hasText: "<b>gladly</b>" }).waitFor();
    assert.equal(await page.locator(".admin-tabs .admin-count").count(), 0);
    const answered = await fetch(`${BASE}/cdn-cgi/local/email?from=pat%40example.com&to=${encodeURIComponent(reply.reply_to)}`, { method: "POST", body: ["From: Pat <pat@example.com>", `To: ${reply.reply_to}`, "Subject: Re: Your trip request", "Message-ID: <1@mail.example>", "Content-Type: text/plain; charset=utf-8", "", "How <i>nice</i>!", "", "> gladly"].join("\r\n") });
    assert.ok(answered.ok, await answered.text());
    await page.goto(`${BASE}/admin/`);
    await page.locator(".admin-links li", { hasText: "How <i>nice</i>!" }).locator("a").click();
    await card.locator("text=New reply").waitFor();
    assert.equal(await card.locator(".talk-entry").count(), 2);
    await card.locator(".talk-reply summary").click();
    await accessible(page);
    await noSidewaysScroll(page);
    await shot(page, "conversation");
    await shot(page, "conversation-phone", { width: 390 });
    await pat.newAddress();
    // Pat reads the reply on the account page and answers it there.
    const mine = pat.page.locator(".account-talk").first();
    await pat.page.goto(`${BASE}/account/`);
    await pat.page.locator(".talk-notice a", { hasText: "You have a new reply" }).waitFor();
    assert.ok(!(await mine.locator("textarea").isVisible()));
    await pat.page.click(".talk-notice a");
    await mine.locator(".talk-entry", { hasText: "gladly" }).waitFor();
    await mine.locator("textarea").fill("Tuesday,\n<b>please</b>");
    await accessible(pat.page);
    await noSidewaysScroll(pat.page);
    await shot(pat.page, "account-conversation");
    await shot(pat.page, "account-conversation-phone", { width: 390 });
    await pat.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await pat.page.waitForTimeout(300);
    assert.match(await mine.locator("textarea").inputValue(), /^Tuesday/, "coming back to the tab keeps what is typed");
    await mine.locator("[type=submit]").click();
    await pat.status("Sent.");
    await mine.locator(".talk-entry.is-mine", { hasText: "<b>please</b>" }).waitFor();
    assert.deepEqual([await mine.locator("textarea").inputValue(), await pat.page.locator(".talk-notice").count()], ["", 0]);
    // The link in the emails opens the conversation, and asks to sign in first if needed.
    await pat.page.goto("about:blank");
    await pat.page.goto(`${BASE}/account/#replies`);
    await mine.locator("textarea").waitFor();
    const elsewhere = await browser.newContext();
    const signedOut = await elsewhere.newPage();
    await signedOut.goto(`${BASE}/account/#replies`);
    await signedOut.locator(".account h2", { hasText: "Sign in" }).waitFor();
    await elsewhere.close();
    await gwen.newAddress();
    await page.reload();
    await card.locator(".talk-entry", { hasText: "Tuesday" }).waitFor();
    assert.equal(await card.locator(".talk-entry").count(), 3);
    await card.locator("[data-action=answered-0]").click();
    await status("Marked as answered");
    await page.click("text=Plan this trip");
    await heading("New trip");
    assert.deepEqual([await page.inputValue("[name=clientEmail]"), await page.inputValue("[name=guide]")], ["pat@example.com", "paris"]);
    await page.fill("[name=title]", "A slow week in Paris");
    await page.fill("[name=startDate]", "2027-06-12");
    await page.click("[data-form=new-trip] [type=submit]");
    await heading("A slow week in Paris");
    await status("Draft created");
    tripId = new URL(page.url()).hash.match(/\d+/)[0];
    assert.ok((await page.locator("[data-row=day]").count()) > 1, "the days come from the guide's sample plan");

    const day = page.locator("[data-row=day]").first();
    await day.locator("[data-part=stops]").fill("09:30 The Louvre\nDinner in <b>Le Marais</b>");
    await page.click("[data-add=booking]");
    await page.click("[data-form=trip] > [type=submit]");
    await status("Fill this in");
    await page.locator("[data-part=what]").fill("Hotel in Le Marais");
    await page.locator("[data-part=code]").fill("ABC123");
    await page.locator("[data-part=status]").selectOption("confirmed");
    await page.fill("[name=checklist]", "Check passports\nPack an adapter");
    await page.click("[data-action=share]");
    await status("Save your changes first");
    await page.click(".admin-tabs a[href='#trips']");
    await status("aren't saved");
    await page.click("[data-form=trip] > [type=submit]");
    await status("Trip saved");
    assert.equal(await day.locator("[data-part=stops]").inputValue(), "09:30 The Louvre\nDinner in <b>Le Marais</b>");
    // Move the second day to the front and back again.
    const second = page.locator("[data-row=day]").nth(1);
    const place = await second.locator("[data-part=place]").inputValue();
    await second.locator("[data-row-action=up]").click();
    assert.equal(await page.locator("[data-row=day]").first().locator("[data-part=place]").inputValue(), place);
    await page.locator("[data-row=day]").nth(1).locator("[data-row-action=up]").click();
    await page.click("[data-form=trip] > [type=submit]");
    await status("Trip saved");
    await accessible(page);
    await noSidewaysScroll(page);
    await shot(page, "trip-editor");
    await shot(page, "trip-editor-phone", { width: 390 });
    await page.click("text=See it as the client");
    await page.locator(".admin-preview", { hasText: "The Louvre" }).waitFor();
    await accessible(page);
    await page.click("text=Back to editing");
    await page.click("[data-action=share]");
    await status("The trip is shared");
    await until("the email to the client", () => clientEmails.find(({ to, subject, text }) => to[0] === "pat@example.com" && subject === "Your trip plan is ready" && text.includes(`/account/trip/#${tripId}`)));
    ok("a request becomes a trip that starts from the guide, can be edited, and is shared with the client");
  }
  {
    const { page, status } = pat;
    await pat.newAddress();
    await page.goto(`${BASE}/account/`);
    await page.click("text=A slow week in Paris");
    await page.locator(".portal-head h1", { hasText: "A slow week in Paris" }).waitFor();
    assert.match(await page.textContent(".portal-head"), /June 12 to \d+, 2027\. Two of us\./);
    assert.match(await page.locator(".portal-day").first().textContent(), /Sat, June 12[\s\S]*09:30[\s\S]*The Louvre[\s\S]*<b>Le Marais<\/b>/);
    assert.match(await page.textContent(".booking"), /ABC123[\s\S]*Confirmed/);
    await page.check(".todo-list li:first-child input");
    await page.locator("[data-todo-count]", { hasText: "1 of 2 done" }).waitFor();
    await page.fill("[data-form=message] [name=text]", "Looks great. Could day two start later?");
    await page.click("[data-form=message] [type=submit]");
    await status("Message sent");
    assert.match(await inboxEmail("Could day two start later?"), new RegExp(`/admin/#trip=${tripId}`));
    await page.reload();
    await page.locator("[data-todo-count]", { hasText: "1 of 2 done" }).waitFor();
    await accessible(page);
    await noSidewaysScroll(page);
    await shot(page, "client-trip");
    await shot(page, "client-trip-phone", { width: 390 });
    // Somebody who isn't signed in.
    const stranger = await browser.newPage();
    await stranger.goto(`${BASE}/account/trip/#${tripId}`);
    await stranger.locator("text=Sign in to see the trip").waitFor();
    assert.ok(!(await stranger.content()).includes("Louvre"));
    await stranger.close();
    ok("the client sees the trip, ticks a task and sends a message, and a stranger sees nothing");
  }
  {
    const { page, status } = gwen;
    await gwen.newAddress();
    await page.goto(`${BASE}/admin/#trips`);
    await page.locator(".admin-card", { hasText: "New message from the client" }).waitFor();
    await shot(page, "trips");
    await page.click(".admin-card h3 a");
    await page.locator(".message", { hasText: "Could day two start later?" }).waitFor();
    await page.locator("text=Ticked by the client: Check passports").waitFor();
    await page.fill("[data-form=message] [name=text]", "Of course. It now starts at 11.");
    await page.click("[data-form=message] [type=submit]");
    await status("Message sent");
    await until("the email about the answer", () => clientEmails.find(({ subject }) => subject === "Your advisor sent you a message"));
    ok("the owner sees the message and the ticked task, and can answer");
  }
  {
    const { page, status, heading } = gwen;
    const look = async (name) => { await accessible(page); await noSidewaysScroll(page); await shot(page, name); await shot(page, `${name}-phone`, { width: 390 }); };
    await gwen.newAddress();
    await page.goto(`${BASE}/admin/#replies`);
    await page.click("[data-action=starter-1]");
    await page.locator(".admin-card h3", { hasText: "Ask for more details" }).waitFor();
    await page.fill("[data-form=new-reply] [name=name]", "First answer");
    await page.fill("[data-form=new-reply] [name=text]", "Hi {name}, thanks & talk soon.");
    await page.click("[data-form=new-reply] [type=submit]");
    await status("Reply saved");
    await look("replies");
    await page.goto(`${BASE}/admin/#requests`);
    await page.locator(".talk-reply summary").click();
    await page.locator("[data-reply]").selectOption({ label: "First answer" });
    assert.equal(await page.inputValue(".talk-reply textarea"), "Hi Pat, thanks & talk soon.");
    await page.goto(`${BASE}/admin/#trip=${tripId}`);
    await page.locator("[data-form=message] [data-reply]").selectOption({ label: "First answer" });
    assert.equal(await page.inputValue("[data-form=message] [name=text]"), "Hi Pat, thanks & talk soon.");
    await page.reload();

    await page.click("text=Save as a template");
    await page.fill("[data-form=template] [name=name]", "Slow Paris");
    await page.click("[data-form=template] [type=submit]");
    await status("Template saved");
    await look("trips-templates");
    await page.click("text=New trip");
    await page.fill("[name=title]", "Lee family");
    await page.selectOption("[name=template]", { label: "Template: Slow Paris" });
    await page.click("[data-form=new-trip] [type=submit]");
    await status("Draft created");
    assert.equal(await page.locator("[data-part=stops]").first().inputValue(), "09:30 The Louvre\nDinner in <b>Le Marais</b>");
    assert.equal(await page.locator("[data-part=code]").inputValue(), "", "a confirmation code isn't copied");
    await page.goto(`${BASE}/admin/#trip=${tripId}`);
    await heading("A slow week in Paris");
    await page.click("[data-action=copy]");
    await heading("Copy of A slow week in Paris");

    await gwen.newAddress();
    await page.goto(`${BASE}/admin/#clients`);
    await look("clients");
    await page.fill("[data-find]", "zzz");
    assert.equal(await page.locator(".admin-client:visible").count(), 0);
    await page.fill("[data-find]", "lee");
    await page.click(".admin-client h3 a");
    await heading("Pat Lee");
    await page.click("text=New trip for them");
    await heading("New trip");
    assert.equal(await page.inputValue("[name=clientEmail]"), "pat@example.com");
    await page.goBack();
    await heading("Pat Lee");
    await page.fill("[data-form=notes] [name=text]", "Prefers trains.");
    await page.click("[data-form=notes] [type=submit]");
    await status("Notes saved");
    assert.equal(await page.inputValue("[data-form=notes] [name=text]"), "Prefers trains.");
    await page.locator(".message", { hasText: "Could day two start later?" }).waitFor();
    await look("client");

    await page.goto(`${BASE}/admin/#reminders`);
    await page.fill("[data-form=reminder] [name=text]", "Check the <b>hotel</b>");
    await page.fill("[data-form=reminder] [name=day]", "2027-06-10");
    await page.selectOption("[data-form=reminder] [name=trip]", tripId);
    await page.click("[data-form=reminder] [type=submit]");
    await status("Reminder added");
    await page.goto(`${BASE}/admin/#trips`);
    await page.click("[data-filter=upcoming]");
    assert.equal(await page.locator(".admin-trip:visible").count(), 1);
    await page.goto(`${BASE}/admin/#calendar=2027-06`);
    await heading("June 2027");
    const starts = page.locator(".calendar li", { hasText: "Leaves: A slow week in Paris (Pat Lee)" });
    assert.match(await starts.textContent(), /Sat\s*12/);
    await page.locator(".calendar li", { hasText: "Check the <b>hotel</b>" }).waitFor();
    await look("calendar");
    await page.click("text=Later");
    await heading("July 2027");

    await page.goto(`${BASE}/admin/#search`);
    await page.fill("[data-search]", "lee paris");
    await page.locator("[data-count]", { hasText: /^[1-9]\d* results?\.$/ }).waitFor();
    await look("search");
    await page.fill("[data-search]", "zzz");
    await page.locator("[data-count]", { hasText: "0 results." }).waitFor();
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("[data-action=download-requests]")]);
    assert.match(readFileSync(await download.path(), "utf8"), /"Pat Lee","pat@example\.com"/);

    await page.goto(`${BASE}/admin/#activity`);
    await heading("Activity");
    const log = await page.textContent(".admin-day");
    for (const text of ["Downloaded a spreadsheet", "Changed the notes on a client", "Shared the trip A slow week in Paris", "An admin was added on GitHub"]) assert.ok(log.includes(text), text);
    await look("activity");
    await page.goto(`${BASE}/admin/#overview`);
    await heading("Overview");
    await look("overview");
    await page.check("[data-tick]");
    await status("Done.");
    await page.click("[data-action=delete-reminder-0]");
    await status("Reminder deleted");
    ok("clients with notes, templates, copies, replies, the calendar, search, spreadsheets and the activity list work");
  }
  {
    const { page, status, heading } = gwen;
    await gwen.newAddress();
    await page.goto(`${BASE}/admin/#guides`);
    await page.click(".admin-guides a:has-text(\"Paris\")");
    await heading("Guide: Paris");
    await page.click("[data-form=guide] > [type=submit]");
    await status("Nothing is different");
    await shot(page, "guide-closed-phone", { width: 390 });
    const openAll = () => page.locator(".guide-part").evaluateAll((parts) => parts.forEach((part) => (part.open = true)));
    await openAll();
    await accessible(page);
    await noSidewaysScroll(page);
    await shot(page, "guide");
    await shot(page, "guide-phone", { width: 390 });
    const section = (name) => page.locator(`[data-guide-part=${name}]`);
    await section("summary").locator("textarea").fill("A <b>slow</b> city.");
    await section("budget").locator("[type=number]").fill("321");
    await section("shopping").locator("[data-add-item]").click();
    await page.locator(".guide-part").evaluateAll((parts) => parts.forEach((part) => (part.open = false)));
    await page.click("[data-form=guide] > [type=submit]");
    await status("Fill this in");
    assert.deepEqual(await page.locator(".guide-part[open]").count(), 1, "only the part with the problem opens");
    await section("shopping").locator("li").last().locator("[data-item-action=remove]").click();
    await openAll();
    const photos = section("gallery").locator("[data-photo]");
    const before = await photos.count();
    await section("gallery").locator("[data-add-photo]").setInputFiles("public/img/paris/paris-pantheon-1600.webp");
    await status("The photo is ready");
    assert.equal(await photos.count(), before + 1);
    await photos.last().locator("[data-part=alt]").fill("The Panthéon");
    await photos.last().locator("[data-part=caption]").fill("Again");
    await page.click("[data-form=guide] > [type=submit]");
    await status("Guide saved");
    await heading("Waiting for review");
    assert.match(await page.textContent("section[aria-labelledby=waiting-title]"), /yet: summary, costs, from our trip\./);
    // From the database now, not from this browser.
    await openAll();
    await photos.last().scrollIntoViewIfNeeded();
    await until("the new photo", () => photos.last().locator("img").evaluate((image) => image.naturalWidth === 640));
    const { guides } = await page.evaluate(async () => (await fetch("/api/account/admin")).json());
    assert.deepEqual(Object.keys(guides.waiting.paris), ["summary", "budget", "gallery"]);
    assert.equal(guides.waiting.paris.gallery.length, before + 1);
    await shot(page, "guide-waiting");
    assert.ok(!(await (await fetch(`${BASE}/destinations/paris/`)).text()).includes("slow</b> city"), "visitors don't see it before the review");
    await page.goto(`${BASE}/admin/#overview`);
    await page.locator(".admin-links li", { hasText: "Guide: paris" }).waitFor();
    await page.goto(`${BASE}/admin/#guide=paris`);
    await page.click("[data-action=drop]");
    await status("Changes dropped");
    assert.equal(await photos.count(), before);
    ok("a guide's text, costs and photos can be changed, and wait for a review");
  }
  {
    const { page, status, heading } = gwen;
    await page.goto(`${BASE}/admin/#settings`);
    await heading("Site settings");
    await accessible(page);
    await noSidewaysScroll(page);
    await shot(page, "settings");
    // Saving without a change stores nothing, so the standard wording can still be updated in the code.
    await page.click("[data-form=settings] > [type=submit]");
    await status("Settings saved");
    assert.match(await (await fetch(`${BASE}/api/site.js`)).text(), /\(\{\}\);/);
    const openParts = () => page.locator(".guide-part").evaluateAll((parts) => parts.forEach((part) => (part.open = true)));
    await openParts();
    await accessible(page);
    await page.fill("[name=headline]", "Small trips, <i>planned well</i>.");
    await page.fill("[name=notice]", "Closed January 1 to 5.");
    await page.fill("[name=longTripFee]", "450");
    await page.fill("[name=aboutText]", "First.\n\nSecond.");
    await page.uncheck("[name=shown][value=london]");
    await page.click("[data-add-question]");
    await page.locator("[data-question]").last().locator("[data-part=q]").fill("Do you plan honeymoons?");
    await page.locator("[data-question]").last().locator("[data-part=a]").fill("Yes.");
    await page.click("[data-form=settings] > [type=submit]");
    await status("will be on GitHub soon");
    await heading("Waiting for review");
    await accessible(page);
    await shot(page, "settings-waiting");
    const onSite = async () => (await fetch(`${BASE}/api/site.js`)).text();
    assert.match(await onSite(), /\(\{"notice":"Closed January 1 to 5\."\}\);/, "only the notice is on the site before the review");
    const publish = async () => {
      // What merging the pull request and deploying does, in dist/ only.
      const { settings, change } = await page.evaluate(async () => (await fetch("/api/account/admin")).json());
      const { notice, bookingClosed, closedMessage, ...reviewed } = settings;
      writeFileSync("dist/site-settings.json", JSON.stringify({ change, settings: reviewed }));
      await until("the published settings", async () => (await onSite()).includes(reviewed.headline));
    };
    await publish();
    await page.reload();
    await heading("Site settings");
    assert.equal(await page.locator("text=Waiting for review").count(), 0);
    // A second change can be dropped, and the notice stays.
    await openParts();
    await page.fill("[name=headline]", "Never mind");
    await page.click("[data-form=settings] > [type=submit]");
    await heading("Waiting for review");
    await page.click("[data-discard]");
    await status("Changes dropped");
    assert.equal(await page.inputValue("[name=headline]"), "Small trips, <i>planned well</i>.");
    assert.equal(await page.inputValue("[name=notice]"), "Closed January 1 to 5.");

    // The old headline must never be on screen, not even while the scripts are still loading.
    const visitor = await browser.newPage();
    const headline = () => visitor.$eval(".hero h1", (h1) => ({ text: h1.textContent, visible: getComputedStyle(h1).visibility === "visible" }));
    let carryOn;
    await visitor.route("**/js/main.js", async (route) => { await new Promise((r) => (carryOn = r)); await route.continue(); });
    await visitor.goto(BASE, { waitUntil: "commit" });
    await visitor.waitForSelector(".hero h1", { state: "attached" });
    assert.deepEqual(await headline(), { text: "Trips planned by a person who has been there.", visible: false });
    await until("the page's script", () => carryOn);
    carryOn();
    await visitor.locator(".site-notice", { hasText: "Closed January 1 to 5." }).waitFor();
    assert.equal(await visitor.textContent(".hero h1"), "Small trips, <i>planned well</i>.");
    assert.equal(await visitor.locator(".about-copy p").count(), 2);
    assert.equal(await visitor.locator("#destinations a[href='/destinations/london/']").count(), 0);
    assert.match(await visitor.textContent(".proof-strip"), /10destination guides/);
    await visitor.unroute("**/js/main.js");
    await visitor.goto(`${BASE}/included/`);
    await visitor.locator("#fees", { hasText: /Example prices[\s\S]*For example, \$150 for up to a week and \$450/ }).waitFor();
    await visitor.goto(`${BASE}/questions/`);
    await visitor.locator("gta-faq", { hasText: "honeymoons" }).waitFor();
    assert.equal(await visitor.locator("gta-faq a").count(), 1, "the unchanged question keeps its link");
    await visitor.goto(`${BASE}/destinations/paris/`);
    await visitor.locator(".site-notice").waitFor();
    assert.equal(await visitor.locator("a[href='/destinations/london/']").count(), 0);

    await page.check("[name=bookingClosed]");
    await page.click("[data-form=settings] > [type=submit]");
    await status("Settings saved");
    const later = await browser.newPage();
    await later.goto(`${BASE}/contact/`);
    await later.locator(".contact-closed", { hasText: "aren't taking new trips" }).waitFor();
    assert.ok(!(await later.locator(".contact-form").isVisible()));
    ok("reviewed settings change the public pages once merged, fees stay marked as examples, and bookings can be closed");
  }
  await gwen.close();
  await pat.close();
} finally { await browser.close(); server.kill(); resend.close(); }
console.log("admin checks passed");
process.exit(0);
