// Turns the guides' US dollar costs into the money used at each destination.
//   perDollar: how much of it one US dollar buys
//   pegged:    fixed to the dollar, so the rate doesn't drift
// The euro and pound come from the Banque de France rates for RATES_DATE
// (1 euro = 1.0678 dollars = 0.8367 pounds). Update them and the date together.
export const RATES_DATE = "December 23, 2026";

const CURRENCIES = {
  EUR: { symbol: "€", name: "euros", perDollar: 1 / 1.0678 },
  GBP: { symbol: "£", name: "pounds", perDollar: 0.8367 / 1.0678 },
  XCG: { symbol: "XCG ", name: "Caribbean guilders", perDollar: 1.79, pegged: true },
  XCD: { symbol: "EC$", name: "Eastern Caribbean dollars", perDollar: 2.7, pegged: true },
};

// { amount: "€234", name, rateNote } for a place's currency code, or null
// where people pay in US dollars.
export function localCost(dollars, code) {
  if (!code || code === "USD") return null;
  const currency = CURRENCIES[code];
  if (!currency) throw new Error(`No exchange rate for ${code}: add it to js/lib/currency.js`);
  const amount = Math.round(dollars * currency.perDollar).toLocaleString("en-US");
  const rateNote = currency.pegged
    ? `The local figure uses the currency's fixed rate to the US dollar, ${currency.perDollar.toFixed(2)} to one.`
    : `The two figures are compared at the ${RATES_DATE} exchange rate, which changes daily.`;
  return { amount: `${currency.symbol}${amount}`, name: currency.name, rateNote };
}
