// Turns what an admin changed on the site into pull requests, and asks the repository's owner
// to review them. One is for the site settings (public/site-settings.json), and one for the
// guides (public/js/guide-edits.js, new photos, and the pages the build writes). Run by
// .github/workflows/settings.yml. The site itself has no access to GitHub.
// Each change has its own number and branch. Once it has a pull request it is left
// alone, so closing one without merging rejects that change for good.
// The logs are public: only the names of what changed are printed, and nothing about clients is read.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { guideEdits } from "../public/js/guide-edits.js";
import { PHOTO_SIZES, samePart } from "../public/js/lib/guide-fields.js";
import { checkGuide, waitingGuides } from "../worker/admin/guides.js";
import { checkSettings, waitingChange } from "../worker/admin/settings.js";
import { cloudflareClient } from "./setup-cloudflare.mjs";

const SETTINGS_FILE = "public/site-settings.json";
const GUIDES_FILE = "public/js/guide-edits.js";
const NAMES = {
  headline: "home page headline", intro: "home page introduction", aboutTitle: "about heading", aboutText: "about text",
  included: "what's included", faq: "questions and answers", shortTripFee: "example fee, up to a week", longTripFee: "example fee, longer trip",
  hiddenGuides: "hidden destinations", featuredGuides: "sample trips on the home page",
};
const GUIDE_NAMES = {
  summary: "summary", intro: "introduction", seasons: "when to go", seasonNote: "about the seasons", budget: "costs", itinerary: "sample plan",
  neighbourhoods: "where to stay", gettingAround: "getting around", dayTrips: "worth the trip out", airlines: "getting there", shopping: "shopping",
  basics: "before you go", caution: "hurricane season", advisory: "travel advisory", cardPhoto: "card photo", scenes: "photos at the top", gallery: "from our trip",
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

// Returns a function that runs one database query.
export async function findDatabase(call, domain, database) {
  const [zone] = (await call(`/zones?name=${domain}`)) || [];
  if (!zone) throw new Error(`The API token can't see ${domain}.`);
  const path = `/accounts/${zone.account.id}/d1/database`;
  const found = ((await call(`${path}?name=${database}`)) || []).find(({ name }) => name === database);
  if (!found) throw new Error("The database isn't there yet. Deploy the site first.");
  return async (sql, params = []) => (await call(`${path}/${found.uuid}/query`, { sql, params }))[0].results;
}

// waiting is the change to propose, or null. describe() is only called when it needs a new pull request, and
// returns its title, the names of what changed, and its files as [path, content in base64].
export async function propose({ github, repo, base, prefix, waiting, describe, log, warn }) {
  const [owner] = repo.split("/");
  const branch = waiting && `${prefix}${waiting.change}`;

  // A newer change, or dropping one on the admin page, replaces what was still open.
  const open = await github("GET", "/pulls?state=open&per_page=100");
  for (const { number, head } of open) {
    if (head.repo?.full_name !== repo || !head.ref.startsWith(prefix) || head.ref === branch) continue;
    await github("PATCH", `/pulls/${number}`, { state: "closed" });
    await github("DELETE", `/git/refs/heads/${head.ref}`);
    log(`Closed pull request ${number}, because there is a newer change.`);
  }
  if (!waiting) return log(`${prefix} nothing is waiting for a review.`);
  if ((await github("GET", `/pulls?state=all&head=${owner}:${branch}`)).length) return log(`${branch} already has a pull request.`);

  const { title, changed, files } = await describe();
  const tree = [];
  for (const [path, content] of files) tree.push({ path, mode: "100644", type: "blob", sha: (await github("POST", "/git/blobs", { content, encoding: "base64" })).sha });
  const { sha: treeSha } = await github("POST", "/git/trees", { base_tree: base, tree });
  const { sha } = await github("POST", "/git/commits", { message: title, tree: treeSha, parents: [base] });
  // Left over from a run that stopped halfway.
  await github("DELETE", `/git/refs/heads/${branch}`).catch((error) => {
    if (![404, 422].includes(error.status)) throw error;
  });
  await github("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha });

  let pull;
  try {
    pull = await github("POST", "/pulls", {
      title,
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

const base64 = (text) => Buffer.from(text).toString("base64");

export async function readWaitingSettings(query, published) {
  const [row] = await query("SELECT value, change FROM site_settings");
  return row ? waitingChange({ settings: checkSettings(JSON.parse(row.value)), change: row.change }, published) : null;
}

export function describeSettings(waiting, published) {
  return {
    title: `Change the site settings (${waiting.change})`,
    changed: Object.keys(NAMES).filter((name) => JSON.stringify(waiting.settings[name]) !== JSON.stringify(published.settings[name])).map((name) => NAMES[name]),
    files: [[SETTINGS_FILE, base64(`${JSON.stringify(waiting, null, 2)}\n`)]],
  };
}

export async function readWaitingGuides(query, published, destinations) {
  const rows = (await query("SELECT guide, value, change FROM guide_edits")).filter(({ guide }) => Object.hasOwn(destinations, guide));
  return waitingGuides(rows.map(({ guide, value, change }) => ({ guide, change, edits: checkGuide(JSON.parse(value)) })), published);
}

// Everything that was merged before stays, with the new edits over it.
export function mergeGuides(waiting, published) {
  const guides = { ...published.guides };
  for (const [guide, edits] of Object.entries(waiting.guides)) guides[guide] = { ...guides[guide], ...edits };
  return { change: waiting.change, guides };
}

export const guidesFile = (edits) => `// Changes to the guides from the admin page. Written by tools/review-pr.mjs, so don't edit it by hand.
// data.js puts them over what destinations.js and travel-info.js say.
export const guideEdits = ${JSON.stringify(edits, null, 2)};
`;

const photosIn = (guides) => [...new Set([...JSON.stringify(guides).matchAll(/"file":"([^"]+)"/g)].map(([, file]) => file))];

// Writes the new photos into the working copy. exists says whether a path is there already.
export async function fetchPhotos(query, guides, { exists, write }) {
  for (const file of photosIn(guides)) {
    if (exists(`public/${file}-${PHOTO_SIZES[0]}.webp`)) continue;
    const rows = await query("SELECT size, data FROM guide_photos WHERE file = ?", [file]);
    for (const size of PHOTO_SIZES) {
      const bytes = Buffer.from(rows.find((row) => row.size === size)?.data ?? "", "base64");
      if (bytes.toString("latin1", 0, 4) !== "RIFF" || bytes.toString("latin1", 8, 12) !== "WEBP") throw new Error("A new photo is missing or broken. Pick it again on the admin page.");
      write(`public/${file}-${size}.webp`, bytes);
    }
  }
}

async function describeGuides(query, waiting, destinations) {
  const changed = Object.entries(waiting.guides).flatMap(([guide, edits]) =>
    Object.keys(edits).filter((name) => !samePart(name, edits[name], guideEdits.guides[guide]?.[name])).map((name) => `${destinations[guide].name}: ${GUIDE_NAMES[name]}`));
  await fetchPhotos(query, waiting.guides, {
    exists: existsSync,
    write(path, bytes) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, bytes);
    },
  });
  writeFileSync(GUIDES_FILE, guidesFile(mergeGuides(waiting, guideEdits)));
  // The build writes some of the text into public/. The checks run here, because GitHub doesn't start them on this pull request.
  for (const script of ["build", "integrity", "security:site"]) {
    if (spawnSync("npm", ["run", script], { stdio: "ignore" }).status !== 0) throw new Error(`The changed guides don't pass "npm run ${script}", so there is no pull request. Look at the last change on the admin page.`);
  }
  const paths = execFileSync("git", ["ls-files", "--modified", "--others", "--exclude-standard", "-z", "public"], { encoding: "utf8" }).split("\0").filter(Boolean);
  return { title: `Change the guides (${waiting.change})`, changed, files: paths.map((path) => [path, readFileSync(path).toString("base64")]) };
}

// Photos that are in the repository don't have to be in the database any more.
async function dropMergedPhotos(query) {
  for (const { file } of await query("SELECT DISTINCT file FROM guide_photos")) {
    if (existsSync(`public/${file}-${PHOTO_SIZES[0]}.webp`)) await query("DELETE FROM guide_photos WHERE file = ?", [file]);
  }
}

async function main() {
  const { CLOUDFLARE_API_TOKEN, GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
  const { unstable_readConfig: readConfig } = await import("wrangler");
  const config = readConfig({ config: "wrangler.jsonc" });
  const { destinations } = await import("../public/js/destinations.js");
  const query = await findDatabase(cloudflareClient(CLOUDFLARE_API_TOKEN), config.vars.CONTACT_FROM.split("@")[1], config.d1_databases[0].database_name);
  const shared = {
    github: githubClient(GITHUB_TOKEN, GITHUB_REPOSITORY),
    repo: GITHUB_REPOSITORY,
    base: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    log: console.log,
    warn: (message) => console.log(`::warning::${message}`),
  };
  await dropMergedPhotos(query);
  const published = JSON.parse(readFileSync(SETTINGS_FILE, "utf8"));
  const settings = await readWaitingSettings(query, published);
  await propose({ ...shared, prefix: "site-settings/", waiting: settings, describe: () => describeSettings(settings, published) });
  const guides = await readWaitingGuides(query, guideEdits, destinations);
  await propose({ ...shared, prefix: "guides/", waiting: guides, describe: () => describeGuides(query, guides, destinations) });
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((error) => {
    console.log(`::error::${error.message}`);
    process.exit(1);
  });
}
