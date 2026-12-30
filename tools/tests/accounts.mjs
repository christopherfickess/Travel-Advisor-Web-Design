// Customer accounts from start to finish: a real browser with a pretend fingerprint reader,
// against the real Worker and a throwaway local database. Nothing leaves this machine.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { codeAt, stepAt } from "../../worker/account/authenticator.js";

const PORT = 4522, BASE = `http://localhost:${PORT}`;
const folder = mkdtempSync(join(tmpdir(), "accounts-"));
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const migrated = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--local", "--persist-to", folder], { encoding: "utf8" });
assert.equal(migrated.status, 0, migrated.stderr);
// Stands in for Resend, and keeps the emails, and for Cloudflare's bot check, whose tokens work once.
const emails = [];
const botTokens = new Set();
const resend = createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part)).on("end", () => {
    response.setHeader("content-type", "application/json");
    if (request.url === "/siteverify") return response.end(JSON.stringify({ success: botTokens.delete(new URLSearchParams(body).get("response")), hostname: "localhost" }));
    emails.push(JSON.parse(body)); response.end('{"id":"1"}');
  });
}).listen(4523);
async function emailAbout(subject) {
  for (let i = 0; i < 50; i++) { const at = emails.findIndex((email) => email.subject.includes(subject)); if (at >= 0) return emails.splice(at, 1)[0]; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`No email about "${subject}" came`);
}
const linkIn = (email) => email.text.match(/http\S+/)[0];
const server = spawn(process.execPath, [wrangler, "dev", "--port", String(PORT), "--host", `localhost:${PORT}`, "--upstream-protocol", "http", "--persist-to", folder, "--var", "CONTACT_TO:owner@example.com", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://localhost:4523/", "--var", "TURNSTILE_URL:http://localhost:4523/siteverify", "--var", "TURNSTILE_SITE_KEY:site-key", "--var", "TURNSTILE_SECRET:bot-secret", "--show-interactive-dev-session=false"], { stdio: "ignore" });
process.on("exit", () => { server.kill(); rmSync(folder, { recursive: true, force: true }); });
for (let i = 0; ; i++) { try { if ((await fetch(`${BASE}/api/account`)).ok) break; } catch {} if (i > 120) throw new Error("wrangler dev did not start"); await new Promise((r) => setTimeout(r, 500)); }

{
  // Only the page with the sign-up form may load Cloudflare's bot check.
  const policyOf = async (path) => (await fetch(BASE + path)).headers.get("content-security-policy");
  const [form, other] = [await policyOf("/account/"), await policyOf("/account/security/")];
  assert.equal(form.replace(" https://challenges.cloudflare.com", "").replace(" frame-src https://challenges.cloudflare.com;", ""), other);
  assert.ok(!other.includes("challenges"));
}

const ok = (message) => console.log("ok " + message);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });

let addresses = 0;
// A device of its own: separate cookies and a separate fingerprint reader.
async function device() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  // The bot check's script. It hands out a token shortly after it is shown or reset.
  await context.exposeFunction("newBotToken", () => { const token = `token-${Math.random()}`; botTokens.add(token); return token; });
  await context.route("https://challenges.cloudflare.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: `
    window.turnstile = { render(box, options) { this.go = () => setTimeout(async () => options.callback(await newBotToken()), 200); this.go(); return "1"; }, reset() { this.go(); } };` }));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  const fingerprint = (isUserVerified) => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified });
  await page.goto(`${BASE}/account/`);
  const heading = (text) => page.locator(".account h2", { hasText: text }).waitFor();
  const status = (text) => page.locator(".account-status, .form-error, .field-error", { hasText: text }).first().waitFor().catch(async () => { throw new Error(`Expected "${text}", but the page says "${(await page.locator(".account-status, .form-error, .field-error").allTextContents()).join(" ")}"`); });
  // Every request counts towards one visitor's limit of 30 a minute, and this run is faster than any person.
  const newAddress = () => context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.0.0.${++addresses}` });
  await newAddress();
  const close = async () => { assert.deepEqual(errors, []); await context.close(); };
  return { page, context, fingerprint, heading, status, newAddress, close };
}

const PASSWORD = "correct horse battery";
try {
  const phone = await device();
  let codes;
  {
    // The menu on a phone, signed out.
    const { page, heading } = phone;
    await heading("Welcome");
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(BASE);
    assert.ok(await page.locator(".account-link .person-icon").isVisible(), "the person icon is at the top without opening the menu");
    await page.click(".menu-toggle");
    assert.deepEqual(await page.locator(".nav-account-links a").allTextContents(), ["Sign in", "Sign up"]);
    await page.click(".nav-account-links >> text=Sign up");
    await heading("Create account");
    await page.click(".menu-toggle");
    await page.click(".nav-account-links >> text=Sign in");
    await heading("Sign in");
    await page.setViewportSize({ width: 1280, height: 900 });
    ok("the menu has plain sign in and sign up links that open the right form");
  }
  {
    const { page, heading, status } = phone;
    await page.click("text=Create an account");
    await heading("Create account");
    // Every empty field says so, and the first one is ready to type in.
    const errorFor = (name) => page.locator(`#sign-up-${name}-error`);
    await page.click("[data-form=sign-up] [type=submit]");
    assert.deepEqual(await page.locator(".field-error").allTextContents(), ["Enter your username.", "Enter your email address.", "Choose a password.", "Type the password a second time."]);
    assert.equal(await page.evaluate(() => document.activeElement.name), "username");
    // An error follows what is typed, and goes away once it is right.
    for (const [typed, answer] of [["pa", /at least 3/], ["pat lee", /spaces/], ["pat@home", /can't have an @/], ["-pat", /Start with/], ["p\u00e1t", /accents/]]) {
      await page.fill("[name=username]", typed);
      assert.match(await errorFor("username").textContent(), answer);
    }
    assert.match(await page.getAttribute("[name=username]", "aria-describedby"), /sign-up-username-error/);
    await page.fill("[name=username]", "Pat ");
    await page.click("[data-form=sign-up] [type=submit]");
    assert.equal(await errorFor("username").count(), 0, "a space at the end is dropped");
    assert.equal(await page.getAttribute("[name=username]", "aria-invalid"), null);
    for (const [typed, answer] of [["pat", /needs an @/], ["pat@home", /isn't complete/]]) {
      await page.fill("[name=email]", typed);
      assert.match(await errorFor("email").textContent(), answer);
    }
    await page.fill("[name=email]", "pat@example.com");
    await page.fill("[name=password]", "short");
    assert.match(await errorFor("password").textContent(), /This has 5/);
    await page.fill("[name=password]", "pat likes trains");
    await page.fill("[name=passwordAgain]", "pat likes trians");
    await page.click("[data-form=sign-up] [type=submit]");
    assert.match(await errorFor("passwordAgain").textContent(), /are different/, "different passwords can't be sent");
    assert.equal(await page.textContent(".account-status"), "");
    await page.fill("[name=passwordAgain]", "pat likes trains");
    await page.locator("[data-password-match]", { hasText: "passwords match" }).waitFor();
    await page.click("[data-form=sign-up] [type=submit]");
    await status("Don't use your username");
    await page.fill("[name=password]", PASSWORD);
    await page.fill("[name=passwordAgain]", PASSWORD);
    for (const [name, label] of [["password", "Show password"], ["passwordAgain", "Show confirm password"]]) {
      const show = page.getByRole("button", { name: label, exact: true });
      for (const type of ["text", "password"]) {
        await show.click();
        assert.equal(await page.getAttribute(`[name=${name}]`, "type"), type);
      }
    }
    await page.fill("[name=airport]", "DEN");
    await page.click("[data-form=sign-up] [type=submit]");
    await heading("Save your backup codes");
    codes = await page.locator(".code-list code").allTextContents();
    assert.equal(codes.length, 10);
    const download = page.waitForEvent("download");
    await page.click("[data-action=download]");
    assert.equal((await download).suggestedFilename(), "gredin-backup-codes.txt");
    await page.click("[data-form=saved] button");
    await heading("Save your backup codes"); // still here: the box isn't ticked
    await page.check("[data-form=saved] input");
    await page.click("[data-form=saved] button");
    // The last step: the PIN from the email, or later.
    await heading("Confirm your email");
    await page.click("[data-action=later]");
    await heading("Hello, Pat");
    const cookies = await phone.context.cookies();
    assert.deepEqual(cookies.map((cookie) => [cookie.name, cookie.httpOnly, cookie.secure]), [["__Host-session", true, true], ["__Host-device", true, true]], "only these cookies are left, out of reach of scripts");
    ok("sign up with a password, save the backup codes, and land in the account");
  }
  {
    // The menu on a phone, signed in: signing out from the home page and from the account page.
    const { page, heading, status } = phone;
    const signIn = async () => {
      await page.click(".nav-account-links >> text=Sign in");
      await page.fill("[name=username]", "pat");
      await page.fill("[name=password]", PASSWORD);
      await page.click("[data-form=sign-in] [type=submit]");
      await heading("Hello, Pat");
    };
    const isOpen = () => page.getAttribute(".menu-toggle", "aria-expanded");
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(BASE);
    await page.click(".menu-toggle");
    assert.deepEqual(await page.locator(".nav-account-links :is(a, button)").allTextContents(), ["Your account", "Sign out"]);
    // A failure is said in the menu, and the button works again.
    await page.route("**/api/account/sign-out", (route) => route.abort(), { times: 1 });
    await page.click("[data-sign-out]");
    await page.locator(".nav-account-links [role=alert]", { hasText: "Check your connection" }).waitFor();
    await page.click("[data-sign-out]");
    await status("You're signed out");
    await heading("Welcome");
    assert.equal(new URL(page.url()).hash, "");
    assert.equal((await (await page.request.get(`${BASE}/api/account`)).json()).signedIn, false, "the server ended the session too");
    await page.click(".menu-toggle");
    await signIn();
    assert.equal(await isOpen(), "false");
    await page.click(".menu-toggle");
    await page.click("[data-sign-out]");
    await status("You're signed out");
    assert.equal(await isOpen(), "false", "the menu closes over the account page");
    await page.click(".menu-toggle");
    await signIn();
    await page.setViewportSize({ width: 1280, height: 900 });
    ok("the menu signs out, from any page");
  }
  {
    const { page, heading, status } = phone;
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await heading("Welcome");
    await page.click(".account-start a[href='#sign-in']");
    await page.fill("[name=username]", "pat@example.com");
    await page.fill("[name=password]", PASSWORD);
    await page.click("[data-form=sign-in] [type=submit]");
    await status("once it is confirmed");
    await page.fill("[name=password]", "not my password");
    await page.fill("[name=username]", "pat");
    await page.click("[data-form=sign-in] [type=submit]");
    await status("don't match");
    await page.fill("[name=password]", PASSWORD);
    await page.click("[data-form=sign-in] [type=submit]");
    await heading("Hello, Pat");
    ok("signing out and back in with the password works, and a wrong one doesn't");
  }
  {
    // Confirm the address with the PIN, forget the password, and reset it from another device.
    const { page, heading, status, newAddress } = phone;
    await newAddress();
    await heading("Confirm your email");
    await emailAbout("is your PIN");
    await page.click("[data-action=send-pin]");
    await status("new PIN is on its way");
    const pin = (await emailAbout("is your PIN")).subject.slice(0, 6);
    await page.fill("[name=code]", "12345");
    await page.click("[data-form=email-pin] [type=submit]");
    await status("PIN is six digits");
    await page.fill("[name=code]", pin === "000000" ? "000001" : "000000");
    await page.click("[data-form=email-pin] [type=submit]");
    await status("PIN isn't right");
    await page.fill("[name=code]", pin);
    await page.click("[data-form=email-pin] [type=submit]");
    await status("address is confirmed");
    assert.equal(await page.locator("[data-form=email-pin]").count(), 0);
    const tablet = await device();
    await tablet.page.click(".account-start a[href='#sign-in']");
    await tablet.page.click("summary");
    await tablet.page.fill("[name=login]", "pat@example.com");
    await tablet.page.click("[data-form=forgot] [type=submit]");
    await tablet.status("reset link is on its way");
    // Opened in a tab that already has the page, so only the part after # changes.
    await tablet.page.goto(linkIn(await emailAbout("Reset your password")));
    await tablet.heading("Choose a new password");
    await tablet.page.fill("[name=password]", PASSWORD);
    await tablet.page.fill("[name=passwordAgain]", PASSWORD);
    await tablet.page.click("[data-form=reset] [type=submit]");
    await tablet.status("new password is saved");
    await emailAbout("password was changed");
    await emailAbout("new device");
    await tablet.close();
    await page.reload();
    await page.click(".account-start a[href='#sign-in']");
    await page.fill("[name=username]", "pat@example.com");
    await page.fill("[name=password]", PASSWORD);
    await page.click("[data-form=sign-in] [type=submit]");
    await heading("Hello, Pat");
    ok("an emailed PIN confirms the address, a link resets the password, and changes send an alert");
  }
  {
    const { page, status } = phone;
    const details = page.locator(".account-details");
    assert.match(await details.textContent(), /pat@example\.com \(confirmed\)[\s\S]*Not added[\s\S]*DEN/);
    await page.click("summary:text('Edit details')");
    await page.fill("[name=phone]", "+1 (555) 010-0199");
    await page.fill("[name=city]", "<b>Denver</b>");
    await page.click("[data-form=profile] [type=submit]");
    await status("details are saved");
    assert.match(await details.textContent(), /\+1 \(555\) 010-0199[\s\S]*<b>Denver<\/b>/);
    ok("the details from sign-up show in the account and can be changed");
  }
  {
    const { page, status } = phone;
    // On a phone, where the button is far above the end of the page. The answer has to be in view.
    await page.setViewportSize({ width: 390, height: 800 });
    const inView = () => page.evaluate(() => { const { top, bottom } = document.querySelector(".account-status").getBoundingClientRect(); return top > 0 && bottom <= document.querySelector(".action-bar").getBoundingClientRect().top; });
    await page.locator(".photo-button").scrollIntoViewIfNeeded();
    await page.setInputFiles("[data-photo]", { name: "a.heic", mimeType: "image/heic", buffer: Buffer.from("\0\0\0\x18ftypheic") });
    await status("couldn't be converted");
    assert.ok(await inView(), "the problem is said where it can be seen");
    // HEIC photos, which Chrome can't open, from a phone held upright. The second holds a small copy too.
    for (const name of ["sideways", "sideways-small-copy"]) {
      await page.setInputFiles("[data-photo]", `tools/tests/fixtures/${name}.heic`);
      await status("Photo saved");
      const colours = await page.evaluate(async () => {
        const picture = await createImageBitmap(await (await fetch(document.querySelector(".account-picture img").src)).blob());
        const context = new OffscreenCanvas(256, 256).getContext("2d");
        context.drawImage(picture, 0, 0);
        return [[20, 128], [236, 20], [236, 236]].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3).map((value) => Math.round(value / 255)).join(""));
      });
      assert.deepEqual(colours, ["001", "100", "010"], `${name}: blue on the left, red above green on the right`);
      await page.click("[data-action=remove-photo]");
      await status("Photo removed");
    }
    // A photo too large for the first way of opening it.
    await page.evaluate(() => { window.createImageBitmap = async () => { throw new Error("out of memory"); }; });
    await page.setInputFiles("[data-photo]", "public/img/og/paris.jpg");
    await status("Photo saved");
    assert.ok(await inView());
    await page.setViewportSize({ width: 1280, height: 900 });
    const loaded = () => page.waitForFunction(() => document.querySelector(".account-link .person-photo")?.naturalWidth === 256);
    await loaded();
    await page.goto(`${BASE}/packing/`);
    await loaded();
    await page.goto(`${BASE}/account/`);
    await page.click("[data-action=remove-photo]");
    await status("Photo removed");
    await page.locator(".account-link .person-icon").waitFor();
    ok("a profile photo replaces the icon on every page, and can be removed");
  }
  {
    // Add a passkey, and use it from then on.
    const { page, heading, status, fingerprint } = phone;
    await phone.newAddress();
    await page.click("text=Security settings");
    await heading("Passkeys");
    await page.click("[data-action=add-passkey]");
    await status("Passkey added");
    await page.click("[data-action=add-passkey]");
    await status("already has a passkey");
    await page.click(".account-back a");
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await page.click(".account-start a[href='#sign-in']");
    await fingerprint(false);
    await page.click("[data-action=passkey]");
    await status("No passkey was used");
    await fingerprint(true);
    await page.click("[data-action=passkey]");
    await heading("Hello, Pat");
    ok("a passkey can be added and signs in, and the wrong finger doesn't");
  }
  {
    const laptop = await device();
    const { page, heading, status } = laptop;
    await page.click(".account-start a[href='#sign-up']");
    await page.fill("[name=username]", "PAT");
    await page.fill("[name=email]", "sam@example.com");
    await page.click("[data-action=passkey]");
    await status("taken");
    assert.match(await page.textContent("#sign-up-username-error"), /taken/, "the server's answer is under its field");
    await page.fill("[name=username]", "Sam");
    await page.click("[data-action=passkey]");
    await heading("Save your backup codes");
    await page.check("[data-form=saved] input");
    await page.click("[data-form=saved] button");
    await heading("Confirm your email");
    await page.fill("[name=code]", (await emailAbout("is your PIN")).subject.slice(0, 6));
    await page.click("[data-form=email-pin] [type=submit]");
    await status("address is confirmed");
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await page.click(".account-start a[href='#sign-in']");
    await page.click("summary");
    await page.fill("[name=code]", "0000-0000-0000-0000");
    await page.click("[data-form=recover] button");
    await status("isn't right");
    await page.fill("[name=code]", codes[3].toLowerCase());
    await page.click("[data-form=recover] button");
    await heading("Choose a new password");
    await page.fill("[name=password]", PASSWORD + " staple");
    await page.fill("[name=passwordAgain]", PASSWORD + " staple");
    await page.click("[data-form=new-password] [type=submit]");
    await status("new password is saved");
    await heading("Hello, Pat");
    await laptop.close();
    await phone.page.reload();
    await phone.heading("Welcome");
    ok("sign up with only a passkey works, and a backup code resets a forgotten password and signs out other devices");
  }
  {
    // The same signed answer sent twice: the second one must fail.
    const { page, heading } = phone;
    await phone.newAddress();
    await page.click(".account-start a[href='#sign-in']");
    const sent = page.waitForRequest((request) => request.url().endsWith("/api/account/sign-in"));
    await page.click("[data-action=passkey]");
    await heading("Hello");
    const answer = (await sent).postData();
    const again = await page.evaluate(async (body) => (await fetch("/api/account/sign-in", { method: "POST", body })).status, answer);
    assert.equal(again, 400);
    ok("a sign-in that was already used can't be replayed");
  }
  {
    const { page, heading, status } = phone;
    await phone.newAddress();
    const step = stepAt(Date.now() / 1000);
    await page.click("text=Security settings");
    await heading("Passkeys");
    assert.equal(await page.locator("[aria-labelledby=passkeys-title] li").count(), 1);
    await page.click("[data-action=app]");
    await heading("Set up your authenticator app");
    const secret = (await page.textContent(".setup-key")).replaceAll(" ", "");
    await page.fill("[name=code]", await codeAt(secret, step));
    await page.click("[data-form=app-code] [type=submit]");
    await status("app is on");
    await page.click(".account-back a");
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await page.click(".account-start a[href='#sign-in']");
    await page.fill("[name=username]", "Pat");
    await page.fill("[name=password]", PASSWORD + " staple");
    await page.click("[data-form=sign-in] [type=submit]");
    await heading("Enter your code");
    await page.fill("[name=code]", "000 000");
    await page.click("[data-form=code] [type=submit]");
    await status("isn't right");
    await page.fill("[name=code]", await codeAt(secret, step + 1));
    await page.click("[data-form=code] [type=submit]");
    await heading("Hello");
    ok("an authenticator app can be turned on, and is then asked for after the password");
  }
  {
    // A sign-in from a while ago: the password or passkey is asked for again, and the change goes through.
    const { page, heading, status } = phone;
    await phone.newAddress();
    await page.click("text=Security settings");
    await heading("Passkeys");
    let refused = 0;
    await page.route("**/api/account/authenticator/turn-off", (route) =>
      refused++ ? route.continue() : route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: "It has been a while", code: "verify" }) })
    );
    await page.click("[data-action=app]");
    await page.locator(".confirm-dialog").waitFor();
    await page.click(".confirm-dialog [data-cancel]");
    await status("Nothing was changed");
    refused = 0;
    await page.click("[data-action=app]");
    await page.fill(".confirm-dialog [name=password]", "not my password");
    await page.click(".confirm-dialog [type=submit]");
    await page.locator(".confirm-dialog", { hasText: "don't match" }).waitFor();
    await page.click(".confirm-dialog [data-use-passkey]");
    await status("app is off");
    assert.equal(refused, 2);
    await page.click("[data-action=codes]");
    await heading("Save your backup codes");
    await page.check("[data-form=saved] input");
    await page.click("[data-form=saved] button");
    await heading("Passkeys");
    await page.locator("summary", { hasText: "Rename or remove" }).first().click();
    await page.fill("[data-form=rename-0] input", "My phone");
    await page.click("[data-form=rename-0] [type=submit]");
    await status("Name saved");
    await page.click("summary:text('Change password')");
    await page.click("[data-action=remove-password]");
    await status("password is removed");
    await page.locator("summary", { hasText: "Rename or remove" }).first().click();
    assert.match(await page.textContent("[aria-labelledby=passkeys-title]"), /My phone[\s\S]*only way to sign in/);
    ok("the password or passkey is asked for again when needed; new codes, renaming and going passkey-only work");
  }
  {
    // The same account in a second tab stands in for a second device.
    const { page, heading, status } = phone;
    await phone.newAddress();
    await page.goto(`${BASE}/destinations/paris/`);
    await page.click("gta-save-trip button");
    await page.locator(".save-status", { hasText: "Saved to your account" }).waitFor();
    await page.goto(`${BASE}/account/`);
    await heading("Saved trips");
    const other = await phone.context.newPage();
    await other.goto(`${BASE}/account/`);
    await other.click("summary:has-text('Dates and notes')");
    await page.click("summary:has-text('Dates and notes')");
    await page.fill("[name=dates]", "Late June");
    await page.fill("[name=notes]", "<b>Louvre</b> first");
    await page.click("[data-form=trip-0] [type=submit]");
    await status("Trip saved");
    assert.equal(await page.textContent(".trip-notes"), "<b>Louvre</b> first");
    await other.fill("[name=dates]", "May");
    await other.click("[data-form=trip-0] [type=submit]");
    await other.locator(".form-error", { hasText: "changed or removed on another device" }).waitFor();
    assert.equal(await other.inputValue("[name=dates]"), "May", "what was typed is still there");
    await other.reload();
    await other.locator(".security-when", { hasText: "Late June" }).waitFor();
    await other.click("summary:has-text('Dates and notes')");
    await other.click("[data-action=remove-trip-0]");
    await other.locator(".account-status", { hasText: "Trip removed" }).waitFor();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.locator("text=Nothing saved yet").waitFor();
    await other.close();
    ok("a guide can be saved and edited, changes reach the other device, and an old copy doesn't overwrite a new one");
  }
  {
    // The email is only written to a local file by wrangler dev.
    const { page, heading } = phone;
    await page.goto(`${BASE}/contact/?to=Paris`);
    await page.fill("[name=name]", "Pat Lee");
    await page.fill("[name=email]", "pat@example.com");
    await page.click(".contact-form [type=submit]");
    const answer = page.locator(".contact-form .form-status", { hasText: /account|sent|set up/ });
    await answer.waitFor();
    assert.match(await answer.textContent(), /You can see it in your account/);
    await page.goto(`${BASE}/account/`);
    await heading("Past requests");
    await page.locator("[aria-labelledby=requests-title] li", { hasText: "Paris" }).waitFor();
    ok("a planning call asked for while signed in shows up under past requests");
  }
  {
    const { page, heading, status } = phone;
    await page.click("text=Security settings");
    const download = page.waitForEvent("download");
    await page.click("[data-action=download-data]");
    assert.equal((await download).suggestedFilename(), "gredin-account.json");
    await page.click("summary:text('Delete this account')");
    await page.check("[data-form=delete] input");
    await page.click("[data-form=delete] button");
    await status("is deleted");
    await page.goto(`${BASE}/account/`);
    await page.click(".account-start a[href='#sign-in']");
    await heading("Sign in");
    await page.click("[data-action=passkey]");
    await status("doesn't know that passkey");
    ok("the data downloads, and a deleted account can't be signed in to");
  }
  await phone.close();
} finally { await browser.close(); server.kill(); resend.close(); }
console.log("account checks passed");
process.exit(0);
