// Tests for tools/review-pr.mjs against a fake Cloudflare and a fake GitHub. Run: npm test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { describeSettings, fetchPhotos, findDatabase, guidesFile, mergeGuides, propose, readWaitingGuides, readWaitingSettings } from "../review-pr.mjs";

const REPO = "sam/site";
let row, published, branches, pulls, reviewers, files, messages, warnings, refuse;
beforeEach(() => {
  row = { value: JSON.stringify({ notice: "Private until saved", headline: "Hello" }), change: 1 };
  published = { change: 0, settings: {} };
  branches = new Set();
  [pulls, reviewers, files, messages, warnings] = [[], [], [], [], []];
  refuse = null;
});

async function call(path, body) {
  if (path.startsWith("/zones")) return [{ account: { id: "a" } }];
  if (path.endsWith("/query")) return assert.match(body.sql, /^SELECT value, change FROM site_settings$/), [{ results: row ? [row] : [] }];
  return [{ name: "db", uuid: "u" }];
}
const refused = (status) => Object.assign(new Error("refused"), { status });
async function github(method, path, body) {
  if (refuse === `${method} ${path}`) throw refused(403);
  const url = new URL(path, "https://fake");
  const branch = decodeURIComponent(url.pathname).split("/heads/")[1];
  if (method === "GET" && url.pathname === "/pulls") {
    const head = url.searchParams.get("head");
    return pulls.filter((pull) => (head ? `sam:${pull.head.ref}` === head : pull.state === "open"));
  }
  if (method === "PATCH") return Object.assign(pulls.find(({ number }) => path === `/pulls/${number}`), body);
  if (method === "DELETE") { if (!branches.delete(branch)) throw refused(422); return null; }
  if (path === "/git/blobs") return files.push(JSON.parse(Buffer.from(body.content, "base64"))), { sha: "blob" };
  if (path === "/git/trees") return assert.deepEqual(body, { base_tree: "main", tree: [{ path: "public/site-settings.json", mode: "100644", type: "blob", sha: "blob" }] }), { sha: "tree" };
  if (path === "/git/commits") return assert.deepEqual(body.parents, ["main"]), { sha: "commit" };
  if (path === "/git/refs") return assert.equal(body.sha, "commit"), branches.add(body.ref.replace("refs/heads/", ""));
  if (path === "/pulls") { const pull = { number: pulls.length + 1, state: "open", head: { ref: body.head, repo: { full_name: REPO } }, body: body.body }; pulls.push(pull); return pull; }
  if (path.endsWith("/requested_reviewers")) return reviewers.push(...body.reviewers);
  throw new Error(`Unexpected ${method} ${path}`);
}
async function run() {
  const waiting = await readWaitingSettings(await findDatabase(call, "x", "db"), published);
  await propose({ github, repo: REPO, base: "main", prefix: "site-settings/", waiting, describe: () => describeSettings(waiting, published), log: (text) => messages.push(text), warn: (text) => warnings.push(text) });
}
const states = () => pulls.map(({ state }) => state);

test("a saved change becomes one pull request that the owner is asked to review", async () => {
  await run();
  await run();
  assert.deepEqual(files, [{ change: 1, settings: { headline: "Hello" } }], "the notice isn't part of it");
  assert.deepEqual([states(), reviewers], [["open"], ["sam"]]);
  assert.match(pulls[0].body, /- home page headline\n\n/);
  assert.ok(!/Hello|Private/.test(messages.join()), "the log doesn't show the text");
  published = files[0];
  pulls[0].state = "closed";
  await run();
  assert.equal(pulls.length, 1);
});

test("a rejected change isn't proposed again, and a newer one replaces an open one", async () => {
  await run();
  pulls[0].state = "closed";
  await run();
  assert.equal(pulls.length, 1);
  row = { value: JSON.stringify({ headline: "Hi" }), change: 2 };
  await run();
  row = { value: JSON.stringify({ headline: "Hey" }), change: 3 };
  // Pull requests of others, forks included, are left alone.
  pulls.push({ number: 3, state: "open", head: { ref: "site-settings/9", repo: { full_name: "eve/site" } } }, { number: 4, state: "open", head: { ref: "design", repo: { full_name: REPO } } });
  await run();
  assert.deepEqual(states(), ["closed", "closed", "open", "open", "open"]);
  // Dropped on the admin page.
  row = { value: "{}", change: 4 };
  await run();
  assert.deepEqual(states(), ["closed", "closed", "open", "open", "closed"]);
});

test("nothing saved means nothing to do, and values that can't be right never get to GitHub", async () => {
  row = null;
  await run();
  row = { value: JSON.stringify({ hiddenGuides: ["<script>"] }), change: 1 };
  await assert.rejects(run());
  assert.equal(pulls.length, 0);
});

test("it says which setting to turn on, and carries on from there", async () => {
  refuse = "POST /pulls";
  await assert.rejects(run(), /Allow GitHub Actions to create and approve pull requests.*sam\/site\/settings\/actions/);
  refuse = "POST /pulls/1/requested_reviewers";
  await run();
  assert.deepEqual([states(), warnings.length], [["open"], 1]);
});

test("changed guides join the ones that were merged before, and unknown guides are left out", async () => {
  const live = { change: 2, guides: { paris: { summary: "Old", intro: "Kept" }, london: { intro: "Kept too" } } };
  const rows = [
    { guide: "paris", value: JSON.stringify({ summary: "New </script>" }), change: 3 },
    { guide: "london", value: JSON.stringify({ intro: "Merged already" }), change: 1 },
    { guide: "atlantis", value: JSON.stringify({ summary: "Sunk" }), change: 4 },
  ];
  const waiting = await readWaitingGuides(async () => rows, live, { paris: {}, london: {} });
  const merged = mergeGuides(waiting, live);
  assert.deepEqual(merged, { change: 3, guides: { paris: { summary: "New </script>", intro: "Kept" }, london: { intro: "Kept too" } } });
  assert.deepEqual((await import(`data:text/javascript,${encodeURIComponent(guidesFile(merged))}`)).guideEdits, merged);
  await assert.rejects(readWaitingGuides(async () => [{ guide: "paris", value: '{"budget":{"dollars":"1"}}', change: 5 }], live, { paris: {} }));
});

test("new photos are written in every size, and a broken one stops the pull request", async () => {
  const webp = Buffer.from("RIFF0000WEBPVP8 ").toString("base64");
  const guides = { paris: { cardPhoto: { file: "img/paris/new" }, gallery: [{ file: "img/paris/old" }] } };
  const written = [];
  const work = { exists: (path) => path.includes("/old-"), write: (path) => written.push(path) };
  await fetchPhotos(async () => [640, 960, 1600].map((size) => ({ size, data: webp })), guides, work);
  assert.deepEqual(written, [640, 960, 1600].map((size) => `public/img/paris/new-${size}.webp`));
  await assert.rejects(fetchPhotos(async () => [{ size: 640, data: webp }], guides, work), /missing or broken/);
});
