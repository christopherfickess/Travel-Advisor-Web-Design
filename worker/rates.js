// Exchange rates for the guides' daily costs, from the European Central Bank. It
// publishes them free, without a key, around 16:00 in Frankfurt on working days.
// The last good answer is kept in Cloudflare's cache, so the bank is asked at most
// every few hours in each Cloudflare location, and an outage there doesn't show here.
// With no answer at all, pages use the rates written in public/js/lib/currency.js.
import { FLOATING, BUILT_IN_RATES } from "../public/js/lib/currency.js";
import { json, now } from "./account/http.js";

const REFRESH_SECONDS = 3 * 3600;
const RETRY_SECONDS = 10 * 60; // after a failure
const KEEP_SECONDS = 30 * 86400;
const TIMEOUT_MS = 5000;

// The bank's XML as { date: "2026-12-24", perDollar: { EUR, GBP } }. Throws if anything looks wrong.
export function readRates(xml) {
  const date = xml.match(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  if (!date) throw new Error("no date");
  const perEuro = { EUR: 1 };
  for (const [, code, rate] of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) perEuro[code] = Number(rate);
  const perDollar = {};
  for (const code of FLOATING) {
    const rate = perEuro[code] / perEuro.USD;
    const usual = BUILT_IN_RATES.perDollar[code];
    // Half or double the usual rate is far likelier to be a mistake than a market move.
    if (!(rate > usual / 2 && rate < usual * 2)) throw new Error(`unlikely rate for ${code}: ${rate}`);
    perDollar[code] = Number(rate.toFixed(6));
  }
  return { date, perDollar };
}

async function askBank(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return readRates(await response.text());
}

export async function handleRates(request, env) {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
  const key = new URL("/api/rates", request.url).href; // without any ?query, which would get around the cache
  const saved = await (await caches.default.match(key))?.json();
  let rates = saved?.rates ?? null;
  if (!saved || saved.refreshAt <= now()) {
    let wait = REFRESH_SECONDS;
    try {
      rates = await askBank(env.RATES_URL);
    } catch (error) {
      console.error("Exchange rates not updated:", error.message);
      wait = RETRY_SECONDS;
    }
    const entry = json({ rates, refreshAt: now() + wait });
    entry.headers.set("cache-control", `public, max-age=${KEEP_SECONDS}`);
    await caches.default.put(key, entry);
  }
  if (!rates) return json({ error: "No exchange rates right now." }, { status: 503 });
  const answer = json(rates);
  answer.headers.set("cache-control", "public, max-age=3600");
  return answer;
}
