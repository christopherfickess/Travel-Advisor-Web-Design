// Turns the settings an admin saved on the site into a pull request that changes
// public/site-settings.json, and asks the repository's owner to review it. Run by
// .github/workflows/settings.yml. The site itself has no access to GitHub.
// Each change has its own number and branch. Once it has a pull request it is left
// alone, so closing one without merging rejects that change for good.
// The logs are public: only the names of settings are printed, and nothing else is read from the database.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { checkSettings, waitingChange } from "../worker/admin/settings.js";
import { cloudflareClient } from "./setup-cloudflare.mjs";

const FILE = "public/site-settings.json";
const BRANCHES = "site-settings/";
const NAMES = {
  headline: "home page headline", intro: "home page introduction", aboutTitle: "about heading", aboutText: "about text",
  included: "what's included", faq: "questions and answers", shortTripFee: "example fee, up to a week", longTripFee: "example fee, longer trip",
  hiddenGuides: "hidden destinations", featuredGuides: "sample trips on the home page",
};

export function githubClient(token, repo) {
  return async function github(method, path, body) {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: body && JSON.stringify(body),
    });
    if (response.ok) return response.status === 204 ? null : response.json();
    const { message } = await response.json().catch(() => ({}));
    throw Object.assign(new Error(`GitHub refused ${method} ${path.split("?")[0]} (HTTP ${response.status}) ${message ?? ""}`.trim()), { status: response.status });
  };
}

async function readSaved(call, domain, database) {
  const [zone] = (await call(`/zones?name=${domain}`)) || [];
  if (!zone) throw new Error(`The API token can't see ${domain}.`);
  const path = `/accounts/${zone.account.id}/d1/database`;
  const found = ((await call(`${path}?name=${database}`)) || []).find(({ name }) => name === database);
  if (!found) throw new Error("The database isn't there yet. Deploy the site first.");
  const [{ results }] = await call(`${path}/${found.uuid}/query`, { sql: "SELECT value, change FROM site_settings" });
  return results[0] && { settings: JSON.parse(results[0].value), change: results[0].change };
}

export async function proposeSettings({ call, github, domain, database, published, repo, log, warn }) {
  const [owner] = repo.split("/");
  const saved = await readSaved(call, domain, database);
  const waiting = saved && waitingChange({ ...saved, settings: checkSettings(saved.settings) }, published);
  const branch = waiting && `${BRANCHES}${waiting.change}`;

  // A newer change, or dropping one on the admin page, replaces what was still open.
  const open = await github("GET", "/pulls?state=open&per_page=100");
  for (const { number, head } of open) {
    if (head.repo?.full_name !== repo || !head.ref.startsWith(BRANCHES) || head.ref === branch) continue;
    await github("PATCH", `/pulls/${number}`, { state: "closed" });
    await github("DELETE", `/git/refs/heads/${head.ref}`);
    log(`Closed pull request ${number}, because the settings were changed again.`);
  }
  if (!waiting) return log("No settings are waiting for a review.");
  if ((await github("GET", `/pulls?state=all&head=${owner}:${branch}`)).length) return log(`Change ${waiting.change} already has a pull request.`);

  // Left over from a run that stopped halfway.
  await github("DELETE", `/git/refs/heads/${branch}`).catch((error) => {
    if (![404, 422].includes(error.status)) throw error;
  });
  const { object } = await github("GET", "/git/ref/heads/main");
  await github("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: object.sha });
  const { sha } = await github("GET", `/contents/${FILE}?ref=${branch}`);
  const content = Buffer.from(`${JSON.stringify(waiting, null, 2)}\n`).toString("base64");
  await github("PUT", `/contents/${FILE}`, { message: `Change the site settings (${waiting.change})`, content, sha, branch });

  const changed = Object.keys(NAMES).filter((name) => JSON.stringify(waiting.settings[name]) !== JSON.stringify(published.settings[name])).map((name) => NAMES[name]);
  let pull;
  try {
    pull = await github("POST", "/pulls", {
      title: `Change the site settings (${waiting.change})`,
      head: branch,
      base: "main",
      body: `An admin changed these on the site's admin page:\n\n${changed.map((name) => `- ${name}`).join("\n")}\n\nThe exact text is under **Files changed**. Merging puts it on the site in about five minutes. Closing this without merging rejects it.\n`,
    });
  } catch (error) {
    if (error.status !== 403) throw error;
    throw new Error(`GitHub doesn't let workflows open pull requests here yet. Turn on "Allow GitHub Actions to create and approve pull requests" at https://github.com/${repo}/settings/actions, then run this again. ${error.message}`);
  }
  log(`Opened pull request ${pull.number}: ${changed.join(", ")}.`);
  try {
    await github("POST", `/pulls/${pull.number}/requested_reviewers`, { reviewers: [owner] });
  } catch (error) {
    warn(`Nobody was asked to review it. ${error.message}`);
  }
}

async function main() {
  const { CLOUDFLARE_API_TOKEN, GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
  const { unstable_readConfig: readConfig } = await import("wrangler");
  const config = readConfig({ config: "wrangler.jsonc" });
  await proposeSettings({
    call: cloudflareClient(CLOUDFLARE_API_TOKEN),
    github: githubClient(GITHUB_TOKEN, GITHUB_REPOSITORY),
    domain: config.vars.CONTACT_FROM.split("@")[1],
    database: config.d1_databases[0].database_name,
    published: JSON.parse(readFileSync(FILE, "utf8")),
    repo: GITHUB_REPOSITORY,
    log: console.log,
    warn: (message) => console.log(`::warning::${message}`),
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((error) => {
    console.log(`::error::${error.message}`);
    process.exit(1);
  });
}
