// Accessibility (axe, WCAG 2 A/AA, including colour contrast) in the browser's light and dark mode,
// on the front page and one guide. Serves public/ with the real security headers.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const PORT = process.env.TM_PORT || "4491";
const server = spawn(process.execPath, ["tools/quality/serve.mjs"], { env: { ...process.env, PORT }, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const axeSource = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });

const jobs = ["/", "/destinations/paris/"].flatMap((path) => ["light", "dark"].map((colorScheme) => ({ label: `${path} ${colorScheme} mode`, path, colorScheme })));

const failures = [];
try {
  for (const j of jobs) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: j.colorScheme });
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${PORT}${j.path}`, { waitUntil: "networkidle" });
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } scrollTo(0, 0); });
    await page.waitForTimeout(400);
    await page.evaluate(async () => { await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {}))); });
    await page.evaluate(axeSource);
    const axe = await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }));
    for (const v of axe.violations) failures.push(`${j.label}: ${v.id} (${v.impact}), ${v.nodes.length} element(s): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" ; ")}. ${(v.nodes[0].any[0]?.message || "").slice(0, 150)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.kill(); }
console.log(`Checked ${jobs.length} colour setups.`);
if (failures.length) { console.error(failures.map((f) => "FAIL " + f).join("\n")); process.exit(1); }
console.log("ok accessibility holds in light and dark mode");
