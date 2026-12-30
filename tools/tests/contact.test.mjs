// Tests of the contact form's server code (worker/), with email and the rate limit faked.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import worker from "../../worker/index.js";

const SITE = "https://travel.example";
const goodForm = { name: "Pat Lee", email: "pat@example.com", destination: "Paris", dates: "Late June", message: "Two of us", "bot-field": "" };

let sentEmails;
let env;
beforeEach(() => {
  sentEmails = [];
  env = {
    CONTACT_FROM: "form@travel.example",
    CONTACT_TO: "owner@travel.example",
    CONTACT_EMAIL: { send: async (message) => sentEmails.push(message) },
    CONTACT_RATE_LIMIT: { limit: async () => ({ success: true }) },
  };
});

const postForm = (fields, origin = SITE) =>
  worker.fetch(new Request(`${SITE}/api/contact`, { method: "POST", headers: { origin }, body: new URLSearchParams(fields) }), env);

test("a good request is emailed with every field, and replies go to the visitor", async () => {
  assert.equal((await postForm(goodForm)).status, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, "owner@travel.example");
  assert.deepEqual(sentEmails[0].replyTo, { email: "pat@example.com", name: "Pat Lee" });
  for (const text of ["Pat Lee", "pat@example.com", "Paris", "Late June", "Two of us", "travel.example"]) assert.ok(sentEmails[0].text.includes(text), text);
});

test("the trip planner's answers and the call time are in the email", async () => {
  const fields = new URLSearchParams({ ...goodForm, travellers: "Two of us", budget: "$1,500 to $3,000", pace: "Slow", "call-day": "2027-06-14", "call-time": "Morning (9 to 12)", "time-zone": "America/New_York" });
  fields.append("interests", "Food");
  fields.append("interests", "Museums");
  assert.equal((await postForm(fields)).status, 200);
  for (const text of ["Budget per person: $1,500 to $3,000", "Pace: Slow", "Would like more of: Food, Museums", "Call: Monday, June 14, 2027, Morning (9 to 12)", "America/New_York"]) assert.ok(sentEmails[0].text.includes(text), text);
});

test("a call day that isn't a date is refused, and none at all is fine", async () => {
  for (const day of ["tomorrow", "2027-02-31", "2027-13-01"]) assert.equal((await postForm({ ...goodForm, "call-day": day })).status, 400, day);
  assert.equal(sentEmails.length, 0);
  assert.equal((await postForm(goodForm)).status, 200);
  assert.ok(sentEmails[0].text.includes("Call: Any day, any time"));
});

test("the email doesn't pose as the visitor, which spam filters distrust", async () => {
  await postForm(goodForm);
  assert.deepEqual(sentEmails[0].from, { email: "form@travel.example", name: "Gredin Travel Advisor" });
  assert.doesNotMatch(sentEmails[0].text, /^From:/m);
});

test("bad input, other sites, bots and floods send nothing", async (context) => {
  context.mock.method(console, "warn", () => {});
  assert.equal((await postForm({ ...goodForm, email: "not-an-email" })).status, 400);
  assert.equal((await postForm({ ...goodForm, name: " " })).status, 400);
  assert.equal((await postForm({ ...goodForm, message: "x".repeat(5001) })).status, 400);
  assert.equal((await postForm(goodForm, "https://evil.example")).status, 403);
  assert.equal((await postForm({ ...goodForm, "bot-field": "spam" })).status, 200);
  assert.equal((await worker.fetch(new Request(`${SITE}/api/contact`), env)).status, 405);
  env.CONTACT_RATE_LIMIT.limit = async () => ({ success: false });
  assert.equal((await postForm(goodForm)).status, 429);
  assert.equal(sentEmails.length, 0);
});

test("line breaks in a name cannot add email headers", async () => {
  await postForm({ ...goodForm, name: "Pat\r\nBcc: someone@example.com" });
  assert.doesNotMatch(sentEmails[0].subject, /[\r\n]/);
});

test("a missing inbox or a failed send is reported as an error", async (context) => {
  context.mock.method(console, "error", () => {});
  env.CONTACT_EMAIL.send = async () => { throw new Error("not verified"); };
  assert.equal((await postForm(goodForm)).status, 502);
  delete env.CONTACT_TO;
  assert.equal((await postForm(goodForm)).status, 503);
});

test("the form's hidden field is the one checked here, and isn't a name browsers autofill", () => {
  const page = readFileSync(new URL("../../public/contact/index.html", import.meta.url), "utf8");
  const hiddenField = page.match(/class="honeypot"[\s\S]*?name="([^"]+)"/)[1];
  assert.equal(hiddenField, "bot-field");
});
