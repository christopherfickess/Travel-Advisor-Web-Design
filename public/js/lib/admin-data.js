// Works out what the admin page shows from the requests and trips it has: who the
// clients are, what is on the calendar, what needs attention, and the spreadsheets.
const DAY = 24 * 3600 * 1000;

// Days are written as "2027-06-12" and handled as UTC, so no time zone can move them.
export const addDays = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10);
export function today(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}
export const dayInWords = (day, parts = { weekday: "short", month: "long", day: "numeric" }) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { ...parts, timeZone: "UTC" });

export const lastDay = ({ startDate, days }) => addDays(startDate, Math.max(days - 1, 0));

// The contact form writes the call as "Monday, June 14, 2027, morning", or "Any day, any time".
export function callOf({ callTime }) {
  const [, date, time] = callTime.match(/^\w+, (\w+ \d{1,2}, \d{4}), (.*)$/) || [];
  const day = date && Date.parse(`${date} UTC`);
  return day ? { day: new Date(day).toISOString().slice(0, 10), time } : null;
}

// One entry for every email address, the newest first.
export function clientsOf({ requests, trips }) {
  const clients = new Map();
  const add = (address, name, account, time, kind, item) => {
    if (!address) return;
    const email = address.toLowerCase();
    if (!clients.has(email)) clients.set(email, { email, name: "", account: "", latest: 0, requests: [], trips: [] });
    const client = clients.get(email);
    client[kind].push(item);
    client.name ||= name;
    client.account ||= account ?? "";
    client.latest = Math.max(client.latest, time);
  };
  for (const trip of trips) add(trip.clientEmail, trip.clientName, trip.account, trip.updatedAt, "trips", trip);
  for (const request of requests) add(request.email, request.name, request.account, request.createdAt, "requests", request);
  return [...clients.values()].sort((one, other) => other.latest - one.latest);
}

// Everything with a day: planning calls people asked for, and the first and last day of each trip.
export function eventsOf({ requests, trips }) {
  const calls = requests.filter(({ status }) => status !== "closed").flatMap((request) => {
    const call = callOf(request);
    return call ? [{ day: call.day, kind: "call", text: `Call with ${request.name}, ${call.time}`, hash: `#client=${encodeURIComponent(request.email.toLowerCase())}` }] : [];
  });
  const travel = trips.filter(({ startDate }) => startDate).flatMap((trip) => {
    const who = trip.clientName ? ` (${trip.clientName})` : "";
    const event = (day, kind, what) => ({ day, kind, text: `${what}: ${trip.title}${who}`, hash: `#trip=${trip.id}` });
    return [event(trip.startDate, "leave", "Leaves"), ...(trip.days > 1 ? [event(lastDay(trip), "return", "Returns")] : [])];
  });
  return [...calls, ...travel].sort((one, other) => (one.day < other.day ? -1 : 1));
}

// What the first screen lists, as groups of links. Empty groups are left out.
export function needsYou(data, day = today()) {
  const { requests, trips } = data;
  const upcoming = trips.filter(({ startDate }) => startDate && startDate > day && startDate <= addDays(day, 30)).sort((one, other) => (one.startDate < other.startDate ? -1 : 1));
  const still = ({ shared, openBookings }) => [!shared && "not shared yet", openBookings && `${openBookings} ${openBookings === 1 ? "booking" : "bookings"} still waiting`].filter(Boolean).join(", ");
  const tripLink = (trip, note) => ({ text: trip.title, note: [trip.clientName, note].filter(Boolean).join(" · "), hash: `#trip=${trip.id}` });
  const guides = Object.keys(data.guides.waiting);
  return [
    { title: "New requests", items: requests.filter(({ status }) => status === "new").map((request) => ({ text: request.name, note: request.destination || "Not sure where yet", hash: "#requests" })) },
    { title: "Messages to answer", items: trips.filter(({ waiting }) => waiting).map((trip) => tripLink(trip, "")) },
    { title: "Calls in the next 7 days", items: eventsOf(data).filter((event) => event.kind === "call" && event.day >= day && event.day <= addDays(day, 7)).map(({ day: when, text, hash }) => ({ text, note: dayInWords(when), hash })) },
    { title: "Leaving in the next 30 days", items: upcoming.map((trip) => tripLink(trip, [dayInWords(trip.startDate), still(trip)].filter(Boolean).join(", "))) },
    { title: "Travelling now", items: trips.filter((trip) => trip.startDate && trip.startDate <= day && lastDay(trip) >= day).map((trip) => tripLink(trip, `until ${dayInWords(lastDay(trip))}`)) },
    { title: "Waiting for review on GitHub", items: [data.published && { text: "Site settings", note: "", hash: "#settings" }, ...guides.map((slug) => ({ text: `Guide: ${slug.replaceAll("-", " ")}`, note: "", hash: `#guide=${slug}` }))].filter(Boolean) },
  ].filter(({ items }) => items.length);
}

const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// Whether every word that was typed is somewhere in the texts.
export function matches(typed, texts) {
  const all = fold(texts.filter(Boolean).join(" "));
  return fold(typed).split(/\s+/).filter(Boolean).every((word) => all.includes(word));
}

// A spreadsheet file. A cell that starts like a formula gets a ' in front, because visitors write some of these texts.
export function spreadsheet(columns, rows) {
  const cell = (value) => {
    const text = String(value ?? "");
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  return `\ufeff${[Object.values(columns), ...rows.map((row) => Object.keys(columns).map((name) => row[name]))].map((cells) => cells.map(cell).join(",")).join("\r\n")}\r\n`;
}

// "{name}" in a saved reply becomes the client's first name.
export const fillReply = (text, name) => text.replaceAll("{name}", name.trim().split(/\s+/)[0] || "there");
