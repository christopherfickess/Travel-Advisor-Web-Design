// Deploys the site to Cloudflare. Cloudflare runs this after building main (see README.md).
// wrangler.jsonc describes everything the deploy sets up. The one thing it can't hold is the
// contact form's inbox, so that is passed along here from the CONTACT_TO build secret.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const inbox = process.env.CONTACT_TO?.trim();
const wranglerArguments = ["wrangler", "deploy", ...process.argv.slice(2)];
const folder = mkdtempSync(join(tmpdir(), "deploy-"));
try {
  if (inbox) {
    const secretsFile = join(folder, "secrets.json");
    writeFileSync(secretsFile, JSON.stringify({ CONTACT_TO: inbox }), { mode: 0o600 });
    wranglerArguments.push("--secrets-file", secretsFile);
  } else {
    console.warn("CONTACT_TO is not set in this build. The contact form keeps the inbox from an earlier deploy, or shows an error if there was none.");
  }
  process.exitCode = spawnSync("npx", wranglerArguments, { stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(folder, { recursive: true });
}
