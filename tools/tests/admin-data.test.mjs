// Tests of what the admin page works out by itself (public/js/lib/admin-data.js). Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { callOf, clientsOf, eventsOf, fillReply, matches, needsYou, spreadsheet } from "../../public/js/lib/admin-data.js";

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

test("search ignores accents and word order, and replies use the first name", () => {
  assert.ok(matches("curacao lee", ["Pat Lee", null, "Curaçao"]));
  assert.ok(!matches("rome", ["Pat Lee"]));
  assert.equal(fillReply("Hi {name}!", " Pat Lee"), "Hi Pat!");
  assert.equal(fillReply("Hi {name}!", ""), "Hi there!");
});

test("a spreadsheet can't run what a visitor typed", () => {
  assert.equal(spreadsheet({ a: "A", b: "B" }, [{ a: '=HYPERLINK("x")', b: 'Say "hi"\nthere', c: "left out" }]), '\ufeff"A","B"\r\n"\'=HYPERLINK(""x"")","Say ""hi""\nthere"\r\n');
});
