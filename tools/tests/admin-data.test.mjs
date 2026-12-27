// Tests of what the admin page works out by itself (public/js/lib/admin-data.js). Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, callOf, clientsOf, countdown, eventsOf, fillReply, matches, initials, needsYou, spreadsheet, stageOf } from "../../public/js/lib/admin-data.js";

const request = (more) => ({ id: 1, name: "Pat Lee", email: "Pat@example.com", destination: "Paris", callTime: "Monday, June 14, 2027, morning", status: "new", createdAt: 5, ...more });
const trip = (more) => ({ id: 7, title: "Paris", clientName: "Pat", clientEmail: "pat@example.com", startDate: "2027-06-20", days: 4, shared: false, openBookings: 1, waiting: false, updatedAt: 9, ...more });
const data = (more) => ({ requests: [request()], trips: [trip()], guides: { waiting: {} }, ...more });

test("a client is one email address, however it is typed", () => {
  const clients = clientsOf(data({ requests: [request(), request({ id: 2, email: "x@example.com", createdAt: 20 })], trips: [trip(), trip({ clientEmail: "" })] }));
  assert.deepEqual(clients.map(({ email, requests, trips }) => [email, requests.length, trips.length]), [["x@example.com", 1, 0], ["pat@example.com", 1, 1]]);
});

test("the calendar has calls and the first and last day of trips", () => {
  assert.deepEqual(callOf(request()), { day: "2027-06-14", time: "morning" });
  assert.equal(callOf(request({ callTime: "Any day, any time" })), null);
  assert.deepEqual(eventsOf(data()).map(({ day, kind }) => [day, kind]), [["2027-06-14", "call"], ["2027-06-20", "leave"], ["2027-06-23", "return"]]);
  assert.equal(eventsOf(data({ requests: [request({ status: "closed" })], trips: [trip({ startDate: "" })] })).length, 0);
});

test("the overview lists only what needs someone", () => {
  const titles = (day, more) => needsYou(data(more), day).map(({ title }) => title);
  assert.deepEqual(titles("2027-06-10"), ["New requests", "Calls in the next 7 days", "Leaving in the next 30 days"]);
  assert.match(needsYou(data(), "2027-06-10")[2].items[0].note, /not shared yet, 1 booking still waiting/);
  assert.deepEqual(titles("2027-06-23", { requests: [] }), ["Travelling now"]);
  assert.deepEqual(titles("2027-06-24", { requests: [] }), []);
  assert.deepEqual(titles("2027-07-24", { requests: [], trips: [trip({ waiting: true })], published: {}, guides: { waiting: { "new-york": {} } } }), ["Messages to answer", "Waiting for review on GitHub"]);
});

test("reminders are on the calendar until they are done, and on the overview once they are due", () => {
  const reminders = [{ day: "2027-06-15", text: "Call the hotel", trip: 7, done: false }, { day: "", text: "No day", done: false }, { day: "2027-06-15", text: "Done", done: true }];
  const mine = { requests: [], trips: [], reminders };
  assert.deepEqual(eventsOf(mine), [{ day: "2027-06-15", kind: "reminder", text: "Call the hotel", hash: "#trip=7" }]);
  assert.deepEqual(needsYou({ ...data(), ...mine }, "2027-06-14"), []);
  assert.equal(needsYou({ ...data(), ...mine }, "2027-06-16")[0].title, "Reminders due");
  assert.deepEqual(eventsOf(data({ requests: [] }), { between: true }).map(({ day, kind }) => [day.slice(8), kind]), [["20", "leave"], ["21", "away"], ["22", "away"], ["23", "return"]]);
});

test("a trip says where it stands and how long until it starts", () => {
  const on = (day, more) => [stageOf(trip({ shared: true, ...more }), day), countdown(trip(more), day)];
  assert.deepEqual(on("2027-06-10"), ["upcoming", "Leaves in 10 days"]);
  assert.deepEqual(on("2027-06-19"), ["upcoming", "Leaves tomorrow"]);
  assert.deepEqual(on("2027-06-20"), ["travelling", "Leaves today"]);
  assert.deepEqual(on("2027-06-22"), ["travelling", "Travelling, 1 more day"]);
  assert.deepEqual(on("2027-06-23"), ["travelling", "Last day today"]);
  assert.deepEqual(on("2027-06-24"), ["past", "Ended Jun 23, 2027"]);
  assert.deepEqual(on("2027-06-10", { startDate: "" }), ["planning", ""]);
  assert.equal(stageOf(trip(), "2027-06-10"), "draft");
  const now = new Date(2027, 5, 10, 9);
  assert.deepEqual([0, 1, 5].map((days) => ago(now / 1000 - days * 86400, now)), ["today", "yesterday", "5 days ago"]);
  assert.deepEqual(["Pat Lee", "pat@example.com", ""].map(initials), ["PL", "P", "?"]);
});

test("search ignores accents and word order, and replies use the first name", () => {
  assert.ok(matches("curacao lee", ["Pat Lee", null, "Curaçao"]));
  assert.ok(!matches("rome", ["Pat Lee"]));
  assert.equal(fillReply("Hi {name}!", " Pat Lee"), "Hi Pat!");
  assert.equal(fillReply("Hi {name}!", ""), "Hi there!");
});

test("a spreadsheet can't run what a visitor typed", () => {
  assert.equal(spreadsheet({ a: "A", b: "B" }, [{ a: '=HYPERLINK("x")', b: 'Say "hi"\nthere', c: "left out" }]), '\ufeff"A","B"\r\n"\'=HYPERLINK(""x"")","Say ""hi""\nthere"\r\n');
});
