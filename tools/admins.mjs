// Adds or removes an admin of the site by username. Run by .github/workflows/admins.yml.
// The repository's logs are public, so the username is never printed. It is read from
// the workflow's event file, because GitHub shows the variables a step gets.
// Extra arguments go to wrangler (the test uses --local).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const fail = (message) => {
  console.log(`::error::${message}`);
  process.exit(1);
};

const { action, username: typed } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).inputs;
const username = String(typed ?? "").trim();
if (!username) fail("Type the username of an account on the site.");
console.log(`::add-mask::${username}`); // GitHub hides it from the log from here on

const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const where = process.argv.length > 2 ? process.argv.slice(2) : ["--remote"];
const user = `(SELECT id FROM users WHERE lower(name) = lower('${username.replaceAll("'", "''")}'))`;
const change = {
  add: `INSERT INTO admins (user_id, since) SELECT id, unixepoch() FROM users WHERE id = ${user} ON CONFLICT DO NOTHING`,
  remove: `DELETE FROM admins WHERE user_id = ${user}`,
}[action];
if (!change) fail("Choose add or remove.");

const note = `INSERT INTO admin_activity (action, subject, created_at) SELECT 'admin-${action === "add" ? "added" : "removed"}', '', unixepoch() WHERE ${user} IS NOT NULL`;

const { status, stdout } = spawnSync(process.execPath, [wrangler, "d1", "execute", "DB", "--json", "--yes", ...where, "--command", `${change}; ${note}; SELECT ${user} IS NOT NULL AS found, (SELECT COUNT(*) FROM admins) AS count`], { encoding: "utf8" });
// Its own output repeats the command, so it isn't shown.
if (status !== 0) fail("The database couldn't be changed. Check that the site has been deployed and that the Cloudflare token works.");
const [{ found, count }] = JSON.parse(stdout).at(-1).results;
if (!found) fail("There is no account with that username. Sign up on the site first, and check the spelling.");
console.log(`Done. Admins now: ${count}.`);
