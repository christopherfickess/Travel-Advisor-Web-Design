// Deploys the site to Cloudflare. The pipeline runs this on every merge to main (see README.md).
// First it brings the accounts database up to date with migrations/. If that fails, nothing is deployed.
// wrangler.jsonc describes everything the deploy sets up. The one thing it can't hold is the
// contact form's inbox, so that is passed along here from the CONTACT_TO secret.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (wranglerArguments) => spawnSync("npx", wranglerArguments, { stdio: "inherit" }).status ?? 1;

const migrated = process.argv.includes("--dry-run") ? 0 : run(["wrangler", "d1", "migrations", "apply", "DB", "--remote"]);
if (migrated !== 0) {
  console.error("The accounts database could not be updated, so nothing was deployed.");
  process.exit(migrated);
}

const inbox = process.env.CONTACT_TO?.trim();
const wranglerArguments = ["wrangler", "deploy", ...process.argv.slice(2)];
const folder = mkdtempSync(join(tmpdir(), "deploy-"));
try {
  if (inbox) {
    const secretsFile = join(folder, "secrets.json");
    writeFileSync(secretsFile, JSON.stringify({ CONTACT_TO: inbox }), { mode: 0o600 });
    wranglerArguments.push("--secrets-file", secretsFile);
  } else {
    console.warn("CONTACT_TO is not set. The contact form keeps the inbox from an earlier deploy, or shows an error if there was none.");
  }
  process.exitCode = run(wranglerArguments);
} finally {
  rmSync(folder, { recursive: true });
}
