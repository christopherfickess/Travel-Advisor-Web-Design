// Turns the guides' US dollar costs into the money used at each destination.
// The euro and pound follow the European Central Bank's daily rates, which the
// site's server passes on (worker/rates.js). BUILT_IN_RATES show until those
// arrive, and stay if they don't, so there is always a price.
//   perDollar: how much of a currency one US dollar buys
//   pegged:    fixed to the dollar, so the rate doesn't drift
// The bank's rates for this date: 1 euro = 1.0695 dollars = 0.83718 pounds.
export const BUILT_IN_RATES = { date: "2026-12-24", perDollar: { EUR: 1 / 1.0695, GBP: 0.83718 / 1.0695 } };

const CURRENCIES = {
  EUR: { symbol: "€", name: "euros" },
  GBP: { symbol: "£", name: "pounds" },
  XCG: { symbol: "XCG ", name: "Caribbean guilders", pegged: 1.79 },
  XCD: { symbol: "EC$", name: "Eastern Caribbean dollars", pegged: 2.7 },
};

// The currencies that need a daily rate.
export const FLOATING = Object.keys(CURRENCIES).filter((code) => !CURRENCIES[code].pegged);

const longDate = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

// { amount: "€234", name, rateNote } for a place's currency code, or null
// where people pay in US dollars.
export function localCost(dollars, code, rates = BUILT_IN_RATES) {
  if (!code || code === "USD") return null;
  const currency = CURRENCIES[code];
  if (!currency) throw new Error(`No exchange rate for ${code}: add it to js/lib/currency.js`);
  const perDollar = currency.pegged || rates.perDollar[code];
  const amount = Math.round(dollars * perDollar).toLocaleString("en-US");
  const rateNote = currency.pegged
    ? `The local figure uses the currency's fixed rate to the US dollar, ${currency.pegged.toFixed(2)} to one.`
    : `The two figures are compared at the European Central Bank's rate for ${longDate(rates.date)}.`;
  return { amount: `${currency.symbol}${amount}`, name: currency.name, rateNote };
}

// Newer rates than the built-in ones, or null when there are none or the currency doesn't need them.
export async function newerRates(code) {
  if (!FLOATING.includes(code)) return null;
  try {
    const response = await fetch("/api/rates");
    const rates = response.ok ? await response.json() : null;
    return rates?.date > BUILT_IN_RATES.date && rates.perDollar?.[code] > 0 ? rates : null;
  } catch {
    return null; // offline, or not an answer from our server
  }
}
