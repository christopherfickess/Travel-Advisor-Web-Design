// Customer accounts from start to finish: a real browser with a pretend fingerprint reader,
// against the real Worker and a throwaway local database. Nothing leaves this machine.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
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
const server = spawn(process.execPath, [wrangler, "dev", "--port", String(PORT), "--host", `localhost:${PORT}`, "--upstream-protocol", "http", "--persist-to", folder, "--show-interactive-dev-session=false"], { stdio: "ignore" });
process.on("exit", () => { server.kill(); rmSync(folder, { recursive: true, force: true }); });
for (let i = 0; ; i++) { try { if ((await fetch(`${BASE}/api/account`)).ok) break; } catch {} if (i > 120) throw new Error("wrangler dev did not start"); await new Promise((r) => setTimeout(r, 500)); }

const ok = (message) => console.log("ok " + message);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });

let addresses = 0;
// A device of its own: separate cookies and a separate fingerprint reader.
async function device() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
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
  const status = (text) => page.locator(".account-status", { hasText: text }).waitFor().catch(async () => { throw new Error(`Expected "${text}", but the page says "${await page.locator(".account-status").textContent()}"`); });
  // Every request counts towards one visitor's limit of 30 a minute, and this run is faster than any person.
  const newAddress = () => context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.0.0.${++addresses}` });
  await newAddress();
  const close = async () => { assert.deepEqual(errors, []); await context.close(); };
  return { page, context, fingerprint, heading, status, newAddress, close };
}

try {
  const phone = await device();
  let codes;
  {
    const { page, heading } = phone;
    await heading("Create an account");
    await page.fill("[name=name]", "<b>Pat</b>");
    await page.click("[data-form=sign-up] button");
    await heading("Save your recovery codes");
    codes = await page.locator(".code-list code").allTextContents();
    assert.equal(codes.length, 10);
    const download = page.waitForEvent("download");
    await page.click("[data-action=download]");
    assert.equal((await download).suggestedFilename(), "gredin-recovery-codes.txt");
    await page.click("[data-form=saved] button");
    await heading("Save your recovery codes"); // still here: the box isn't ticked
    await page.check("[data-form=saved] input");
    await page.click("[data-form=saved] button");
    await heading("Hello, <b>Pat</b>");
    const cookies = await phone.context.cookies();
    assert.deepEqual(cookies.map((cookie) => [cookie.name, cookie.httpOnly, cookie.secure]), [["__Host-session", true, true]], "only the session cookie is left, out of reach of scripts");
    ok("sign up with a passkey, save the recovery codes, and land in the account");
  }
  {
    const { page, heading, status } = phone;
    await page.reload();
    await heading("Hello");
    await page.click("[data-action=add-passkey]");
    await status("already has a passkey");
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await page.reload();
    await heading("Sign in");
    await page.click("[data-action=sign-in]");
    await heading("Hello, <b>Pat</b>");
    ok("the session survives a reload, signing out ends it, and the passkey signs in again");
  }
  {
    const { page, heading, status, fingerprint } = phone;
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await fingerprint(false);
    await page.click("[data-action=sign-in]");
    await status("No passkey was used");
    await fingerprint(true);
    await page.click("[data-action=sign-in]");
    await heading("Hello");
    ok("the wrong finger doesn't sign in");
  }
  {
    const laptop = await device();
    const { page, heading, status } = laptop;
    await heading("Sign in");
    await page.click("summary");
    await page.fill("[name=code]", "0000-0000-0000-0000");
    await page.click("[data-form=recover] button");
    await status("isn't right");
    await page.fill("[name=code]", codes[3].toLowerCase());
    await page.click("[data-form=recover] button");
    await status("that code is now used up");
    assert.match(await page.textContent(".account-facts"), /Recovery codes left\s*9/);
    await page.click("[data-action=add-passkey]");
    await status("You now have 2 passkeys");
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await page.click("[data-action=sign-in]");
    await heading("Hello, <b>Pat</b>");
    await laptop.close();
    ok("a new device gets in with a recovery code, adds its own passkey, and signs in with it");
  }
  {
    // The same signed answer sent twice: the second one must fail.
    const { page, heading, status } = phone;
    await page.click("[data-action=sign-out]");
    await status("signed out");
    const sent = page.waitForRequest((request) => request.url().endsWith("/api/account/sign-in"));
    await page.click("[data-action=sign-in]");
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
    assert.equal(await page.locator("[aria-labelledby=passkeys-title] li").count(), 2);
    await page.click("[data-action=app]");
    await heading("Set up your authenticator app");
    const secret = (await page.textContent(".setup-key")).replaceAll(" ", "");
    await page.fill("[name=code]", await codeAt(secret, step));
    await page.click("[data-form=app-code] [type=submit]");
    await status("app is on");
    await page.click(".account-back a");
    await page.click("[data-action=sign-out]");
    await status("signed out");
    await page.click("[data-action=sign-in]");
    await heading("Enter your code");
    await page.fill("[name=code]", "000 000");
    await page.click("[data-form=code] [type=submit]");
    await status("isn't right");
    await page.fill("[name=code]", await codeAt(secret, step + 1));
    await page.click("[data-form=code] [type=submit]");
    await heading("Hello");
    ok("an authenticator app can be turned on, and is then asked for after the passkey");
  }
  {
    // A sign-in from a while ago: the passkey is asked for again, and the change goes through.
    const { page, heading, status } = phone;
    await phone.newAddress();
    await page.click("text=Security settings");
    await heading("Passkeys");
    let refused = 0;
    await page.route("**/api/account/authenticator/turn-off", (route) =>
      refused++ ? route.continue() : route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: "It has been a while", code: "verify" }) })
    );
    await page.click("[data-action=app]");
    await status("app is off");
    assert.equal(refused, 2);
    await page.click("[data-action=codes]");
    await heading("Save your recovery codes");
    await page.check("[data-form=saved] input");
    await page.click("[data-form=saved] button");
    await heading("Passkeys");
    await page.locator("summary", { hasText: "Rename or remove" }).first().click();
    await page.fill("[data-form=rename-0] input", "My phone");
    await page.click("[data-form=rename-0] [type=submit]");
    await status("Name saved");
    await page.locator("summary", { hasText: "Rename or remove" }).nth(1).click();
    await page.click("[data-action=remove-1]");
    await status("Passkey removed");
    assert.match(await page.textContent("[aria-labelledby=passkeys-title]"), /My phone[\s\S]*only passkey/);
    ok("the passkey is asked for again when needed; new codes, renaming and removing work");
  }
  {
    const { page, heading, status } = phone;
    const download = page.waitForEvent("download");
    await page.click("[data-action=download-data]");
    assert.equal((await download).suggestedFilename(), "gredin-account.json");
    await page.click("summary:text('Delete this account')");
    await page.check("[data-form=delete] input");
    await page.click("[data-form=delete] button");
    await status("is deleted");
    await page.goto(`${BASE}/account/`);
    await page.click("[data-action=sign-in]");
    await status("doesn't know that passkey");
    await heading("Sign in");
    ok("the data downloads, and a deleted account can't be signed in to");
  }
  await phone.close();
} finally { await browser.close(); server.kill(); }
console.log("account checks passed");
process.exit(0);
