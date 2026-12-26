// Tests of the exchange rates (worker/rates.js), with the bank, the cache and the clock faked.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import worker from "../../worker/index.js";

const HOUR = 3600 * 1000;
const env = { RATES_URL: "https://bank.example/daily.xml" };
// The layout of the bank's real file.
const bankFile = ({ date = "2026-12-28", dollars = "1.0700", pounds = "0.8400" } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
  <gesmes:subject>Reference rates</gesmes:subject>
  <Cube><Cube time='${date}'>
    <Cube currency='USD' rate='${dollars}'/>
    <Cube currency='JPY' rate='168.20'/>
    <Cube currency='GBP' rate='${pounds}'/>
  </Cube></Cube>
</gesmes:Envelope>`;

let bank; // answers, or throws, like the bank would
let asked;
beforeEach((context) => {
  asked = 0;
  bank = () => new Response(bankFile());
  const store = new Map();
  globalThis.caches = { default: { match: async (key) => store.get(key)?.clone(), put: async (key, response) => void store.set(key, response) } };
  context.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-28T18:00:00Z") });
  context.mock.method(globalThis, "fetch", async () => (asked++, bank()));
  context.mock.method(console, "error", () => {});
});

const getRates = (query = "", options) => worker.fetch(new Request(`https://travel.example/api/rates${query}`, options), env);

test("rates are turned into what one dollar buys, with their date", async () => {
  const response = await getRates();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { date: "2026-12-28", perDollar: { EUR: 0.934579, GBP: 0.785047 } });
});

test("the bank is asked once every three hours, whatever the address ends in", async (context) => {
  await getRates();
  await getRates("?x=1");
  assert.equal(asked, 1);
  context.mock.timers.tick(3 * HOUR);
  bank = () => new Response(bankFile({ date: "2026-12-29" }));
  assert.equal((await (await getRates()).json()).date, "2026-12-29");
  assert.equal(asked, 2);
});

test("an outage or a strange file keeps the last good rates, and isn't retried on every visit", async (context) => {
  await getRates();
  const failures = [
    () => { throw new Error("offline"); },
    () => new Response("Busy", { status: 503 }),
    () => new Response("<html>Maintenance</html>"),
    () => new Response(bankFile({ dollars: "0" })),
    () => new Response(bankFile({ pounds: "84.00" })),
  ];
  for (const failure of failures) {
    context.mock.timers.tick(3 * HOUR);
    bank = failure;
    asked = 0;
    for (let visit = 0; visit < 3; visit++) assert.equal((await (await getRates()).json()).date, "2026-12-28", String(failure));
    assert.equal(asked, 1, String(failure));
  }
});

test("with no good rates yet the answer is an error, until the bank is back", async (context) => {
  bank = () => { throw new Error("offline"); };
  assert.equal((await getRates()).status, 503);
  assert.equal((await getRates()).status, 503);
  assert.equal(asked, 1);
  bank = () => new Response(bankFile());
  context.mock.timers.tick(HOUR);
  assert.equal((await getRates()).status, 200);
});

test("only reading is allowed", async () => {
  assert.equal((await getRates("", { method: "POST" })).status, 405);
  assert.equal(asked, 0);
});
