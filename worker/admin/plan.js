// Checks a trip before it is saved, and turns a database row back into one.
import { ApiError, EMAIL_PATTERN, FieldError, optionalText, tidyText } from "../account/http.js";

export const GUIDE_PATTERN = /^[a-z][a-z-]{0,39}$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]?\d|2[0-3]):[0-5]\d$/;
const MOST = { days: 60, stops: 30, bookings: 60, tasks: 60 };
const STATUSES = ["confirmed", "waiting"];

function list(value, most, what) {
  const items = Array.isArray(value) ? value : [];
  if (items.length > most) throw new ApiError(400, `A trip can have up to ${most} ${what}.`);
  return items.map((item) => item ?? {});
}

function checkPlan(typed) {
  return {
    days: list(typed?.days, MOST.days, "days").map((day) => ({
      place: optionalText(day.place, 100, "place"),
      items: list(day.items, MOST.stops, "stops in a day").map(({ time, text }) => ({
        time: TIME_PATTERN.test(time) ? time : "",
        text: tidyText(text, 300, "what happens at each time"),
      })),
    })),
    bookings: list(typed?.bookings, MOST.bookings, "bookings").map((booking) => ({
      what: tidyText(booking.what, 150, "what each booking is for"),
      when: optionalText(booking.when, 100, "booking time"),
      code: optionalText(booking.code, 60, "confirmation code"),
      status: STATUSES.includes(booking.status) ? booking.status : "waiting",
      note: optionalText(booking.note, 200, "booking note"),
    })),
    checklist: [...new Set(list(typed?.checklist, MOST.tasks, "things to do").map((task) => tidyText(task, 200, "each thing to do")))],
  };
}

// A day like "2027-06-12", or "" for none. field is where the page shows a problem.
export function checkDay(value, field) {
  const day = String(value ?? "");
  if (!day) return "";
  const date = new Date(`${day}T00:00:00Z`);
  if (!DAY_PATTERN.test(day) || Number.isNaN(date.getTime()) || !date.toISOString().startsWith(day)) throw new FieldError(field, "Pick a real date.");
  return day;
}

export function checkTrip(typed) {
  const clientEmail = optionalText(typed.clientEmail, 254, "email address");
  if (clientEmail && !EMAIL_PATTERN.test(clientEmail)) throw new FieldError("clientEmail", "Enter a valid email address, or leave it empty.");
  const guide = String(typed.guide ?? "");
  if (guide && !GUIDE_PATTERN.test(guide)) throw new ApiError(400, "That guide can't be used.");
  return {
    title: tidyText(typed.title, 100, "a name for the trip"),
    clientName: optionalText(typed.clientName, 200, "client's name"),
    clientEmail,
    travellers: optionalText(typed.travellers, 60, "number of travellers"),
    guide,
    startDate: checkDay(typed.startDate, "startDate"),
    plan: checkPlan(typed.plan),
  };
}

// The part of a plan that fits another client too.
export const planToReuse = ({ days, bookings, checklist }) => ({ days, bookings: bookings.map(({ what, note }) => ({ what, when: "", code: "", status: "waiting", note })), checklist });

export const readTrip = (row) => ({ ...row, plan: JSON.parse(row.plan), done: JSON.parse(row.done), shared: Boolean(row.shared) });

// Several lines of text. Keeps the line breaks.
export function messageText(value) {
  const text = String(value ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) throw new FieldError("text", "Write a message first.");
  if (text.length > 1000) throw new FieldError("text", "Keep a message to 1,000 characters.");
  return text;
}
