// Tests for tools/settings-pr.mjs against a fake Cloudflare and a fake GitHub. Run: npm test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { proposeSettings } from "../settings-pr.mjs";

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
  if (path === "/git/ref/heads/main") return { object: { sha: "main" } };
  if (path === "/git/refs") return branches.add(body.ref.replace("refs/heads/", ""));
  if (method === "GET") return { sha: "old" };
  if (method === "PUT") return files.push(JSON.parse(Buffer.from(body.content, "base64")));
  if (path === "/pulls") { const pull = { number: pulls.length + 1, state: "open", head: { ref: body.head, repo: { full_name: REPO } }, body: body.body }; pulls.push(pull); return pull; }
  if (path.endsWith("/requested_reviewers")) return reviewers.push(...body.reviewers);
  throw new Error(`Unexpected ${method} ${path}`);
}
const run = () => proposeSettings({ call, github, domain: "x", database: "db", published, repo: REPO, log: (text) => messages.push(text), warn: (text) => warnings.push(text) });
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
