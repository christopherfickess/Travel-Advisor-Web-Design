// Turns a planned trip, as the server keeps it, into what the pages show, and
// the admin page's text boxes into a plan.
import { resolve } from "../core.js";
import { ADVISOR } from "../components/client-portal.js";

// Dates without a time are handled as UTC, so no time zone can move them by a day.
function dayAfter(startDate, days) {
  const date = new Date(`${startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}
const inWords = (date, parts) => date.toLocaleDateString("en-US", { ...parts, timeZone: "UTC" });

// "June 12 to 19, 2027", or "" without a start date.
export function tripDates(startDate, days) {
  if (!startDate) return "";
  const first = dayAfter(startDate, 0);
  const last = dayAfter(startDate, Math.max(days - 1, 0));
  const full = { month: "long", day: "numeric", year: "numeric" };
  if (days < 2) return inWords(first, full);
  if (first.getUTCFullYear() !== last.getUTCFullYear()) return `${inWords(first, full)} to ${inWords(last, full)}`;
  const sameMonth = first.getUTCMonth() === last.getUTCMonth();
  return `${inWords(first, { month: "long", day: "numeric" })} to ${sameMonth ? `${last.getUTCDate()}, ${last.getUTCFullYear()}` : inWords(last, full)}`;
}

const when = (seconds) => new Date(seconds * 1000).toLocaleString("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

export const messageView = (messages, client = "You") => messages.map(({ fromAdvisor, text, createdAt }) => ({ from: fromAdvisor ? ADVISOR : client, when: when(createdAt), text }));

// The shape tripPortal() draws, the same as js/sample-trip.js.
export function tripView({ title, travellers, guide, startDate, plan, done, messages }) {
  const place = resolve("destinations")[guide];
  return {
    title,
    travellers,
    dates: tripDates(startDate, plan.days.length) || "Dates to be decided",
    photo: place?.scenes?.[0] || place?.photo || place?.cardPhoto || resolve("backdrops.destinations"),
    days: plan.days.map((day, index) => ({ ...day, day: index + 1, date: startDate ? inWords(dayAfter(startDate, index), { weekday: "short", month: "long", day: "numeric" }) : "" })),
    bookings: plan.bookings,
    checklist: plan.checklist.map((text) => ({ text, done: done.includes(text) })),
    messages: messageView(messages),
  };
}

// A guide's sample plan as a first draft. "Days 1–2" becomes two days, with the note on the first.
export function draftFromGuide(place) {
  const days = place.itinerary.stops.flatMap((stop) => {
    const [first, last = first] = stop.days.match(/\d+/g).map(Number);
    return Array.from({ length: last - first + 1 }, (_, index) => ({ place: stop.place, items: index ? [] : [{ time: "", text: stop.note }] }));
  });
  return { days, bookings: [], checklist: [] };
}

// One stop per line, with an optional time in front: "09:30 The Louvre".
export const stopsAsText = (items) => items.map(({ time, text }) => (time ? `${time} ${text}` : text)).join("\n");
export const lines = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
export const stopsFromText = (text) =>
  lines(text).map((line) => {
    const [, time, rest] = line.match(/^((?:[01]?\d|2[0-3]):[0-5]\d)\s+(\S.*)$/) || [];
    return time ? { time, text: rest } : { time: "", text: line };
  });
