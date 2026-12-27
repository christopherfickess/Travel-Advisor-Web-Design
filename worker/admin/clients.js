// Clients are the people behind the requests and trips, told apart by email address.
// The page groups them itself. Only the admins' notes and the messages come from here.
import { ApiError, EMAIL_PATTERN, FieldError, json } from "../account/http.js";

const MOST_TEXT = 5000;

const addressOf = (value) => {
  const email = String(value ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) throw new ApiError(404, "That client isn't there any more.");
  return email;
};

// Notes go once the last request and trip of that person are gone.
export const dropLooseNotes = (env) =>
  env.DB.prepare("DELETE FROM client_notes WHERE email NOT IN (SELECT lower(email) FROM inquiries) AND email NOT IN (SELECT lower(client_email) FROM client_trips)").run();

export async function showClient(request, env) {
  const email = addressOf(new URL(request.url).searchParams.get("email"));
  const [notes, messages] = await env.DB.batch([
    env.DB.prepare("SELECT text, version FROM client_notes WHERE email = ?").bind(email),
    env.DB.prepare("SELECT trip_id AS tripId, title, from_advisor AS fromAdvisor, text, created_at AS createdAt FROM trip_messages JOIN client_trips ON client_trips.id = trip_id WHERE lower(client_email) = ? ORDER BY trip_messages.id DESC LIMIT 50").bind(email),
  ]);
  return json({ notes: notes.results[0] ?? { text: "", version: 0 }, messages: messages.results.map((message) => ({ ...message, fromAdvisor: Boolean(message.fromAdvisor) })) });
}

export async function saveNotes(request, env, body) {
  const email = addressOf(body.email);
  const text = String(body.text ?? "").replace(/\r\n?/g, "\n").trim();
  if (text.length > MOST_TEXT) throw new FieldError("text", "Keep the notes to 5,000 characters.");
  const { meta } = await env.DB.prepare(
    "INSERT INTO client_notes (email, text) SELECT ?1, ?2 WHERE (?3 = 0 OR EXISTS (SELECT 1 FROM client_notes WHERE email = ?1)) AND (EXISTS (SELECT 1 FROM inquiries WHERE lower(email) = ?1) OR EXISTS (SELECT 1 FROM client_trips WHERE lower(client_email) = ?1)) ON CONFLICT (email) DO UPDATE SET text = ?2, version = version + 1 WHERE version = ?3"
  ).bind(email, text, Number(body.version) || 0).run();
  if (!meta.changes) throw new ApiError(409, "These notes were changed on another device, or the client is gone, so your edit wasn't saved.", "changed");
  return json({ ok: true });
}
