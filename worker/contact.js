// POST /api/contact: checks the contact form and emails it to the site owner
// through Cloudflare Email Service. A copy is kept for the admin page (see
// admin/requests.js), and a signed-in visitor gets the trip details in their
// account too (see account/trips.js).
import { EMAIL_PATTERN } from "./account/http.js";
import { rememberRequest } from "./account/trips.js";
import { keepInquiry } from "./admin/requests.js";
import { bookingClosed } from "./admin/settings.js";

const MAX_BODY_BYTES = 30000;
const MAX_LENGTH = {
  name: 200, email: 254, destination: 200, dates: 200, message: 5000,
  travellers: 60, budget: 60, pace: 60, interests: 300, "call-day": 10, "call-time": 60, "time-zone": 60,
};
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const THANKS = "Thanks, your request is on its way.";

function reply(status, text) {
  return new Response(text, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" },
  });
}

// "2027-06-14" as "Monday, June 14, 2027", or "" if it isn't a real date.
function readableDay(day) {
  if (!DAY_PATTERN.test(day)) return "";
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(day)) return "";
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export async function handleContact(request, env) {
  if (request.method !== "POST") return reply(405, "Use POST.");
  // Browsers always send Origin on a POST, so this refuses forms on other sites.
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply(403, "Not allowed.");

  const visitorAddress = request.headers.get("cf-connecting-ip") || "unknown";
  const { success: withinLimit } = await env.CONTACT_RATE_LIMIT.limit({ key: visitorAddress });
  if (!withinLimit) return reply(429, "Too many messages. Try again in a minute.");

  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return reply(413, "That message is too long.");
  const form = new URLSearchParams(await request.text());
  // Checkboxes with the same name (interests) arrive as several values.
  const field = (name) => form.getAll(name).join(", ").trim();
  // Line breaks are removed, because these go in the email's subject or on a line of their own.
  const line = (name) => field(name).replace(/\s+/g, " ");

  // Hidden field that people never see. Bots fill it in, and get a
  // normal-looking answer so they don't try again. Its name must not be one that
  // browsers autofill, like "company", or real messages are dropped too.
  if (field("bot-field")) {
    console.warn("Contact message dropped: the hidden field was filled in.");
    return reply(200, THANKS);
  }

  for (const [name, maxLength] of Object.entries(MAX_LENGTH)) {
    if (field(name).length > maxLength) return reply(400, `The ${name} field is too long.`);
  }
  const name = line("name");
  const email = field("email");
  if (!name || !EMAIL_PATTERN.test(email)) return reply(400, "Enter your name and a valid email address.");

  const callDay = readableDay(field("call-day"));
  if (field("call-day") && !callDay) return reply(400, "Pick a valid day for the call.");
  const callTime = [callDay || "Any day", line("call-time") || "any time"].join(", ");

  if (await bookingClosed(env)) return reply(409, "We aren't taking new trips right now, so nothing was sent.");

  if (!env.CONTACT_TO) {
    console.error("Contact email not sent: the CONTACT_TO secret is not set.");
    return reply(503, "The contact form isn't set up yet.");
  }
  // Spam filters distrust short, bare messages and ones that seem to come from
  // someone else. So the email says what it is and which site sent it, and the
  // visitor's address is listed as a detail, not as a "From:" line.
  try {
    await env.CONTACT_EMAIL.send({
      from: { email: env.CONTACT_FROM, name: "Gredin Travel Advisor" },
      to: env.CONTACT_TO,
      replyTo: { email, name },
      subject: `New trip request from ${name}`,
      text: [
        `${name} asked for a planning call through the contact form on ${new URL(request.url).host}.`,
        "",
        `Name: ${name}`,
        `Email: ${email}`,
        `Where to: ${line("destination") || "(not given)"}`,
        `Roughly when: ${line("dates") || "(not given)"}`,
        `Who's going: ${line("travellers") || "(not given)"}`,
        `Budget per person: ${line("budget") || "(not given)"}`,
        `Pace: ${line("pace") || "(not given)"}`,
        `Would like more of: ${line("interests") || "(not given)"}`,
        "",
        `Call: ${callTime}`,
        `Their time zone: ${line("time-zone") || "(not known)"}`,
        "",
        "Message:",
        field("message") || "(no message)",
        "",
        `Reply to this email to answer ${name}.`,
      ].join("\n"),
    });
  } catch (error) {
    // Shown in the Worker's logs in the Cloudflare dashboard.
    console.error("Contact email failed:", error.code, error.message);
    return reply(502, "The message could not be sent.");
  }
  const trip = {
    destination: line("destination"), dates: line("dates"), travellers: line("travellers"), budget: line("budget"),
    pace: line("pace"), interests: line("interests"), callTime,
  };
  const receivedId = await keepInquiry(request, env, { name, email, ...trip, timeZone: line("time-zone"), message: field("message") });
  const remembered = await rememberRequest(request, env, trip, receivedId);
  return reply(200, remembered ? `${THANKS} You can see it in your account.` : THANKS);
}
