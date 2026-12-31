// Behaviour of the site in a real browser, served from dist/ with its real headers.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const PORT = 4521, BASE = `http://localhost:${PORT}`;
const srv = spawn(process.execPath, ["tools/quality/serve.mjs"], { env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
const stop = () => srv.kill();
process.on("exit", stop);
for (let i = 0; ; i++) { try { if ((await fetch(BASE + "/")).ok) break; } catch {} if (i > 60) throw new Error("server did not start"); await new Promise((r) => setTimeout(r, 250)); }

const ok = (m) => console.log("ok " + m);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
// Every test gets a fresh context, fails on any console or page error, and keeps third-party requests off the network.
async function open(path, { reducedMotion = "no-preference" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text()) && errors.push(m.text()));
  await page.goto(BASE + path, { waitUntil: "load" });
  return { page, ctx, errors, done: async () => { assert.deepEqual(errors, [], `${path}: ${errors.join(" | ")}`); await ctx.close(); } };
}
try {
  // ---------- lightbox, slideshow, seasons ----------
  {
    const t = await open("/destinations/paris/");
    const { page } = t;
    await page.waitForSelector(".photo-hero-slide.is-active img[data-full]");
    const imgs = await page.$$("img[data-full]");
    assert.ok(imgs.length >= 2, "paris has several enlargeable photos");
    await page.click(".photo-hero-enlarge");
    await page.waitForSelector("dialog.lightbox[open]");
    const count = await page.textContent(".lightbox-count");
    assert.match(count, /1\s*(\/|of)\s*\d+/);
    const at = (n) => page.waitForFunction((n) => new RegExp("^\\s*" + n + "\\s*(/|of)").test(document.querySelector(".lightbox-count")?.textContent || ""), n, { timeout: 5000 });
    await page.keyboard.press("ArrowRight"); await at(2).catch(() => { throw new Error("the right arrow did not move to photo 2"); });
    await page.keyboard.press("ArrowLeft"); await at(1);
    await page.keyboard.press("ArrowLeft"); await at(count.match(/(\d+)\s*$/)[1]).catch(() => { throw new Error("going back from the first photo did not wrap to the last"); });
    assert.ok(await page.$eval(".lightbox-close", (b) => b.getAttribute("aria-label")), "the close button is labelled");
    const focusInside = await page.evaluate(() => document.querySelector("dialog.lightbox").contains(document.activeElement) || document.activeElement === document.body);
    assert.ok(focusInside, "focus is in the viewer, not on the page behind it");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog.lightbox")?.open);
    assert.equal(await page.locator("dialog.lightbox[open]").count(), 0, "Escape closes the viewer");
    await page.click(".photo-hero-enlarge"); await page.click(".lightbox-close");
    await page.waitForFunction(() => !document.querySelector("dialog.lightbox")?.open);
    assert.equal(await page.locator("dialog.lightbox[open]").count(), 0, "the close button closes it");
    await t.done(); ok("lightbox opens, steps with arrow keys, wraps, closes with Escape and the button");
  }
  {
    const t = await open("/destinations/paris/", { reducedMotion: "reduce" });
    const { page } = t;
    await page.waitForSelector(".photo-hero-slide.is-active");
    const first = await page.$eval(".photo-hero-slide.is-active img", (i) => i.currentSrc || i.src);
    await page.waitForTimeout(1500);
    assert.equal(await page.$eval(".photo-hero-slide.is-active img", (i) => i.currentSrc || i.src), first, "with reduced motion the slideshow never advances by itself");
    await page.click('.photo-hero-arrow[data-step="1"]');
    assert.notEqual(await page.$eval(".photo-hero-slide.is-active img", (i) => i.currentSrc || i.src), first, "the arrow still moves it");
    assert.equal(await page.locator('.photo-hero-slide[aria-hidden="false"]').count(), 1, "exactly one slide is exposed to screen readers");
    await page.click('.photo-hero-arrow[data-step="-1"]');
    assert.equal(await page.$eval(".photo-hero-slide.is-active img", (i) => i.currentSrc || i.src), first, "previous returns to the first photo");
    await t.done(); ok("slideshow does not auto-advance with reduced motion, arrows work, one slide is exposed at a time");
  }
  {
    const t = await open("/");
    const r = await t.page.evaluate(async () => {
      const { Seasons } = await import("/js/lib/seasons.js");
      const out = {};
      out.range = new Seasons([2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]).bestRanges();
      out.split = new Seasons([0, 0, 2, 2, 2, 0, 0, 0, 2, 2, 0, 0]).bestRanges();
      out.all = new Seasons(Array(12).fill(2)).bestRanges();
      out.none = new Seasons(Array(12).fill(1)).bestRanges();
      out.single = new Seasons([0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0]).bestRanges();
      for (const bad of [[], [1, 2], null, "x", Array(13).fill(1)]) { try { new Seasons(bad); out["bad" + JSON.stringify(bad)] = "accepted"; } catch (e) { out["bad" + JSON.stringify(bad)] = "refused"; } }
      const { Slideshow } = await import("/js/lib/slideshow.js");
      const seen = []; const s = new Slideshow({ count: 3, onChange: (i) => seen.push(i) });
      s.goTo(-1); s.next(); s.next(); s.prev(); s.stop();
      out.seen = seen; out.single1 = (() => { const o = new Slideshow({ count: 1, onChange() {} }); o.start(); return o.timer; })();
      return out;
    });
    assert.equal(r.range, "Dec–Feb", "a best run that wraps from December to January reads as one range");
    assert.equal(r.split, "Mar–May, Sep–Oct"); assert.equal(r.all, "All year"); assert.equal(r.none, ""); assert.equal(r.single, "Jun");
    for (const [k, v] of Object.entries(r)) if (k.startsWith("bad")) assert.equal(v, "refused", `Seasons ${k}`);
    assert.deepEqual(r.seen, [2, 0, 1, 0], "the slideshow wraps both ways");
    assert.equal(r.single1, null, "one slide never starts a timer");
    await t.done(); ok("seasons ranges (wrapping, split, all year, none, bad input) and slideshow wrap-around");
  }
  {
    const t = await open("/destinations/paris/");
    const { page } = t;
    const button = page.locator(".photo-hero-pause");
    const running = () => page.$eval("gta-photo-hero", (hero) => hero.show.timer !== null);
    assert.ok(await running(), "the slideshow starts by itself");
    await button.click();
    assert.equal(await button.textContent(), "Play");
    await page.mouse.move(640, 1);
    await page.evaluate(() => document.activeElement.blur());
    assert.equal(await running(), false, "after Pause it stays still when the pointer and focus leave");
    await button.click();
    assert.equal(await button.textContent(), "Pause");
    assert.ok(await running(), "Play starts it again");
    await t.done(); ok("slideshow can be paused and played");
  }
  // ---------- phone menu ----------
  {
    const t = await open("/");
    const { page } = t;
    await page.setViewportSize({ width: 390, height: 800 });
    const covered = () => page.$eval("main", (main) => main.inert);
    await page.click(".menu-toggle");
    assert.ok(await covered(), "the page behind the open menu can't be reached");
    await page.keyboard.press("Escape");
    assert.equal(await covered(), false, "Escape closes the menu");
    await page.click(".menu-toggle");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForFunction(() => !document.querySelector("main").inert, null, { timeout: 5000 });
    await t.done(); ok("phone menu keeps the keyboard inside, and lets go when closed or when the screen widens");
  }
  // ---------- how it works ----------
  {
    const t = await open("/");
    const { page } = t;
    const steps = () => page.$$eval(".steps details", (all) => all.map((step) => step.open));
    assert.deepEqual(await steps(), [true, true, true, true], "a wide screen shows every step");
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForFunction(() => !document.querySelector(".steps details[open]"), null, { timeout: 5000 });
    await page.click(".steps summary >> nth=1");
    assert.deepEqual(await steps(), [false, true, false, false], "a tap opens one step");
    await t.done(); ok("how it works: steps are closed on phones and open with a tap");
  }
  // ---------- content without scripts, and missing pages ----------
  {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    for (const [path, text] of [["/", "How it works"], ["/questions/", "Who holds my money?"], ["/included/", "What you pay"], ["/contact/", "Roughly when"], ["/destinations/paris/", "Where to stay and wander"], ["/field-notes/seattle-by-light-rail/", "Westlake"], ["/privacy/", "What the form collects"], ["/security/", "Signing in"]]) {
      await page.goto(BASE + path);
      assert.ok(await page.getByText(text).first().isVisible(), `${path} shows its content without scripts`);
      assert.equal(await page.locator("h1").count(), 1, path);
      for (const data of await page.locator('script[type="application/ld+json"]').allTextContents()) JSON.parse(data);
    }
    const missing = await page.goto(BASE + "/some/old/address/");
    assert.equal(missing.status(), 404);
    assert.ok(await page.getByRole("link", { name: "Paris" }).first().isVisible(), "a missing page offers the destinations");
    assert.equal(await page.getByRole("link", { name: "Go to the home page" }).getAttribute("href"), "/", "its links work from any address");
    await ctx.close(); ok("pages show their content without scripts, and a wrong address gets a helpful page");
  }
  // ---------- daily costs in local money ----------
  {
    const costs = { london: ["£189", "$241"], paris: ["€234", "$250"], valencia: ["€152", "$163"], curacao: ["XCG 594", "$332"], antigua: ["EC$1,096", "$406"], seattle: ["$205"] };
    for (const [slug, [main, dollars]] of Object.entries(costs)) {
      const t = await open(`/destinations/${slug}/`);
      assert.equal(await t.page.textContent(".cost-line strong"), main, slug);
      const beside = t.page.locator(".cost-dollars");
      if (dollars) assert.ok((await beside.textContent()).includes(dollars), `${slug} shows dollars beside the local amount`);
      else assert.equal(await beside.count(), 0, `${slug} is only in dollars`);
      await t.done();
    }
    ok("daily costs show local money with dollars beside it, and only dollars in the US");

    // Each answer /api/rates can give, and what the page then shows.
    const rates = { date: "2027-03-01", perDollar: { EUR: 0.8, GBP: 0.7 } };
    const answers = [
      ["newer rates", { json: rates }, "€200", "March 1, 2027"],
      ["older rates", { json: { ...rates, date: "2026-01-05" } }, "€234", "December 24, 2026"],
      ["an outage", { status: 503, json: { error: "No exchange rates right now." } }, "€234", "December 24, 2026"],
      ["a page that isn't rates", { body: "<p>Blocked</p>" }, "€234", "December 24, 2026"],
    ];
    for (const [what, answer, amount, date] of answers) {
      const t = await open("/");
      await t.page.route("**/api/rates", (route) => route.fulfill(answer));
      await t.page.goto(`${BASE}/destinations/paris/`, { waitUntil: "networkidle" });
      assert.equal(await t.page.textContent(".cost-line strong"), amount, what);
      assert.ok((await t.page.textContent(".cost-rate")).includes(date), `${what}: the date of the rate is shown`);
      await t.done();
    }
    ok("daily costs follow newer exchange rates, and keep the built-in ones when there are none");
  }
  // ---------- contact form ----------
  {
    const t = await open("/contact/?to=Paris");
    const { page } = t;
    let answer = { status: 502, body: "The message could not be sent." };
    const posted = [];
    await page.route("**/api/contact", (route) => { posted.push(new URLSearchParams(route.request().postData())); return route.fulfill({ contentType: "text/plain", ...answer }); });
    const submit = page.locator(".contact-form button[type=submit]");
    const status = page.locator(".form-status");
    await submit.click();
    assert.equal(posted.length, 0, "an empty form is not sent");
    await page.fill("[name=name]", "Pat Lee"); await page.fill("[name=email]", "pat@example.com");
    await page.click(".form-more summary");
    await page.check("[name=pace][value=Slow]"); await page.check("[name=interests][value=Food]"); await page.check("[name=interests][value=Beaches]");
    await page.selectOption("[name=call-time]", { index: 1 });
    await page.fill("[name=call-day]", "2020-01-01");
    await page.click(".form-more summary");
    await submit.click();
    assert.ok(await page.isVisible("[name=call-day]"), "a mistake inside the closed details opens them");
    assert.equal(posted.length, 0, "a call day in the past is not sent");
    await page.fill("[name=call-day]", await page.getAttribute("[name=call-day]", "min"));
    await submit.click();
    await status.filter({ hasText: "could not be sent" }).waitFor();
    assert.deepEqual(posted[0].getAll("interests"), ["Food", "Beaches"], "every ticked interest is sent");
    assert.equal(posted[0].get("pace"), "Slow");
    assert.ok(posted[0].get("time-zone"), "the visitor's time zone goes with the call time");
    assert.equal(posted[0].get("destination"), "Paris", "a guide's link fills in the destination");
    assert.equal(posted[0].get("bot-field"), "", "the hidden honeypot is sent empty");
    assert.equal(await page.inputValue("[name=email]"), "pat@example.com", "a failed send keeps what was typed");
    answer = { status: 200, body: "Thanks, your request is on its way." };
    await submit.click();
    await status.filter({ hasText: "on its way" }).waitFor();
    assert.equal(await page.inputValue("[name=email]"), "", "a good send clears the form");
    assert.ok(await page.inputValue("[name=time-zone]"), "the time zone survives the reset");
    await t.done(); ok("contact form: blocks empty input, keeps the form after a failure, and confirms a good send");
  }
  // ---------- sample client portal ----------
  {
    const t = await open("/sample-trip/");
    const { page } = t;
    const sent = [];
    page.on("request", (request) => request.method() !== "GET" && sent.push(request.url()));
    await page.locator(".portal-demo").filter({ hasText: "This is a demo" }).waitFor();
    assert.equal(await page.textContent("[data-todo-count]"), "2 of 5 done");
    await page.locator(".todo-list input").nth(2).check();
    assert.equal(await page.textContent("[data-todo-count]"), "3 of 5 done", "ticking a task updates the count");
    await page.fill("[data-form=message] [name=text]", "<img src=x> hello");
    await page.click(".message-form button");
    assert.match(await page.textContent(".message:last-child"), /not sent.*<img src=x> hello/, "a message is added as plain text and marked as not sent");
    assert.equal(await page.locator(".message img").count(), 0);
    await page.evaluate(() => { window.print = () => { window.printed = true; }; });
    await page.click("[data-action=print]");
    assert.ok(await page.evaluate(() => window.printed), "the print button prints");
    assert.deepEqual(sent, [], "the demo sends nothing");
    await t.done(); ok("sample portal: demo notice, checklist count, local messages, print");
  }
} finally { await browser.close(); stop(); }
console.log("behaviour checks passed");
