// The owner's side of the trips they plan. The client's side is in client.js.
import { ApiError, json, now } from "../account/http.js";
import { later, sendTripNews } from "../account/emails.js";
import { addMessage, listMessages } from "./messages.js";
import { checkTrip, messageText, planToReuse, readTrip } from "./plan.js";

const MOST = 1000;
const COLUMNS = "client_trips.id, client_name AS clientName, client_email AS clientEmail, title, travellers, guide, start_date AS startDate, shared, version, updated_at AS updatedAt";
// The account that sees a trip: the one it was made for, or whoever confirmed the client's address.
const CLIENT = "COALESCE(client_trips.user_id, (SELECT user_id FROM profiles WHERE lower(email) = lower(client_email) AND confirmed_at IS NOT NULL))";
const ACCOUNT = `(SELECT name FROM users WHERE id = ${CLIENT}) AS account`;

export async function listClientTrips(env) {
  const { results } = await env.DB.prepare(
    `SELECT ${COLUMNS}, ${ACCOUNT}, json_array_length(plan, '$.days') AS days, json_array_length(plan, '$.bookings') AS bookings, json_array_length(plan, '$.checklist') AS tasks, json_array_length(done) AS tasksDone, (SELECT COUNT(*) FROM json_each(plan, '$.bookings') WHERE json_extract(value, '$.status') = 'waiting') AS openBookings, (SELECT from_advisor FROM trip_messages WHERE trip_id = client_trips.id ORDER BY trip_messages.id DESC LIMIT 1) = 0 AS waiting FROM client_trips ORDER BY updated_at DESC, id DESC`
  ).all();
  return results.map((trip) => ({ ...trip, shared: Boolean(trip.shared), waiting: Boolean(trip.waiting) }));
}

async function findTrip(env, id) {
  const trip = await env.DB.prepare(`SELECT ${COLUMNS}, plan, done, ${ACCOUNT} FROM client_trips WHERE id = ?`).bind(Number(id) || 0).first();
  if (!trip) throw new ApiError(404, "That trip isn't there any more.");
  return readTrip(trip);
}

export async function showTrip(request, env) {
  const trip = await findTrip(env, new URL(request.url).searchParams.get("id"));
  return json({ ...trip, messages: await listMessages(env, trip.id) });
}

// request is the id of the contact form request it starts from. If that was sent while signed in, the trip belongs to that account.
export async function createTrip(request, env, body) {
  const trip = checkTrip(body);
  const inquiry = body.request && (await env.DB.prepare("SELECT id, user_id, email FROM inquiries WHERE id = ?").bind(Number(body.request) || 0).first());
  const userId = inquiry && inquiry.email.toLowerCase() === trip.clientEmail.toLowerCase() ? inquiry.user_id : null;
  const [added] = await env.DB.batch([
    env.DB.prepare("INSERT INTO client_trips (user_id, client_name, client_email, title, travellers, guide, start_date, plan, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM client_trips) < ? RETURNING id")
      .bind(userId, trip.clientName, trip.clientEmail, trip.title, trip.travellers, trip.guide, trip.startDate, JSON.stringify(trip.plan), now(), MOST),
    env.DB.prepare("UPDATE inquiries SET status = 'planning' WHERE id = ? AND status IN ('new', 'answered')").bind(inquiry?.id ?? 0),
  ]);
  if (!added.results.length) throw new ApiError(400, `There is room for ${MOST} trips. Delete an old one first.`);
  return json({ id: added.results[0].id });
}

// A draft with the same plan, for another client.
export async function copyTrip(request, env, body) {
  const { title, guide, travellers, plan } = await findTrip(env, body.trip);
  return createTrip(request, env, { title: `Copy of ${title}`.slice(0, 100).trim(), guide, travellers, plan: planToReuse(plan) });
}

export async function updateTrip(request, env, body) {
  const trip = checkTrip(body);
  // Another address means another person, so the trip no longer belongs to the old account.
  const { meta } = await env.DB.prepare(
    "UPDATE client_trips SET user_id = CASE WHEN lower(client_email) = lower(?2) THEN user_id END, client_name = ?1, client_email = ?2, title = ?3, travellers = ?4, guide = ?5, start_date = ?6, plan = ?7, updated_at = ?8, version = version + 1 WHERE id = ?9 AND version = ?10"
  ).bind(trip.clientName, trip.clientEmail, trip.title, trip.travellers, trip.guide, trip.startDate, JSON.stringify(trip.plan), now(), Number(body.id) || 0, Number(body.version) || 0).run();
  if (!meta.changes) throw new ApiError(409, "This trip was changed or deleted somewhere else, so your edit wasn't saved.", "changed");
  return json({ ok: true });
}

export async function shareTrip(request, env, body, ctx) {
  const shared = Boolean(body.shared);
  const { id, account } = await findTrip(env, body.id);
  const { meta } = await env.DB.prepare("UPDATE client_trips SET shared = ?1 WHERE id = ?2 AND shared <> ?1").bind(Number(shared), id).run();
  if (shared && meta.changes && account) later(ctx, tellClient(request, env, id, "Your trip plan is ready"));
  return json({ ok: true });
}

export async function messageClient(request, env, body, ctx) {
  const text = messageText(body.text);
  const trip = await findTrip(env, body.id);
  if (!trip.shared) throw new ApiError(400, "Share the trip first, or the client can't see your message.");
  if (await addMessage(env, trip.id, text, true)) later(ctx, tellClient(request, env, trip.id, "Your advisor sent you a message"));
  return json({ messages: await listMessages(env, trip.id) });
}

export async function deleteTrip(request, env, body) {
  await env.DB.prepare("DELETE FROM client_trips WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}

// Only a confirmed address gets email, so nobody can have the site write to a stranger.
async function tellClient(request, env, tripId, what) {
  const client = await env.DB.prepare(`SELECT title, email FROM client_trips JOIN profiles ON profiles.user_id = ${CLIENT} WHERE client_trips.id = ? AND confirmed_at IS NOT NULL`).bind(tripId).first();
  if (client) await sendTripNews(request, env, { to: client.email, what, title: client.title, tripId });
}
