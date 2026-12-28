// The client's side of a trip the owner planned: reading it, ticking tasks and sending messages.
import { later } from "../account/emails.js";
import { ApiError, json } from "../account/http.js";
import { requireSession } from "../account/sessions.js";
import { exportConversation } from "../conversation/index.js";
import { emailOwner } from "../owner-email.js";
import { addMessage, listMessages } from "./messages.js";
import { messageText, readTrip } from "./plan.js";

// ?1 is the account. An address only counts once it is confirmed, because anyone can type any address.
const THEIRS = "(user_id = ?1 OR (user_id IS NULL AND lower(client_email) = (SELECT lower(email) FROM profiles WHERE user_id = ?1 AND confirmed_at IS NOT NULL)))";
const VISIBLE = `shared = 1 AND ${THEIRS}`;

export async function listPlannedTrips(env, userId) {
  const { results } = await env.DB.prepare(`SELECT id, title, start_date AS startDate, json_array_length(plan, '$.days') AS days FROM client_trips WHERE ${VISIBLE} ORDER BY start_date, id`).bind(userId).all();
  return results;
}

async function findPlannedTrip(env, userId, id) {
  const trip = await env.DB.prepare(`SELECT id, title, travellers, guide, start_date AS startDate, plan, done, shared FROM client_trips WHERE ${VISIBLE} AND id = ?2`).bind(userId, Number(id) || 0).first();
  if (!trip) throw new ApiError(404, "That trip isn't in your account.");
  return readTrip(trip);
}

export async function showPlannedTrip(request, env) {
  const session = await requireSession(request, env);
  const trip = await findPlannedTrip(env, session.user_id, new URL(request.url).searchParams.get("id"));
  return json({ ...trip, messages: await listMessages(env, trip.id) });
}

export async function tickTask(request, env, body) {
  const session = await requireSession(request, env);
  const { id, plan, done } = await findPlannedTrip(env, session.user_id, body.id);
  const task = String(body.task);
  if (!plan.checklist.includes(task)) throw new ApiError(400, "That isn't on the list any more. Reload the page.");
  const next = plan.checklist.filter((other) => (other === task ? Boolean(body.done) : done.includes(other)));
  await env.DB.prepare("UPDATE client_trips SET done = ? WHERE id = ?").bind(JSON.stringify(next), id).run();
  return json({ ok: true });
}

export async function messageAdvisor(request, env, body, ctx) {
  const session = await requireSession(request, env);
  const text = messageText(body.text);
  const { id, title } = await findPlannedTrip(env, session.user_id, body.id);
  if ((await addMessage(env, id, text, false)) && env.CONTACT_TO) {
    later(ctx, emailOwner(env, {
      subject: `New message about "${title}"`,
      lines: [`${session.user_name} wrote on the trip page:`, text, `Sign in to the site, and then answer it here:\n${new URL(request.url).origin}/admin/#trip=${id}`],
    }));
  }
  return json({ messages: await listMessages(env, id) });
}

// Everything the site holds about this person's trips and requests, for their download.
export async function exportPlanning(env, userId) {
  const [trips, inquiries] = await env.DB.batch([
    env.DB.prepare(`SELECT id, title, client_name AS clientName, client_email AS clientEmail, travellers, start_date AS startDate, plan, done, shared FROM client_trips WHERE ${VISIBLE}`).bind(userId),
    env.DB.prepare("SELECT id, name, email, destination, dates, travellers, budget, pace, interests, call_time AS callTime, time_zone AS timeZone, message, created_at AS createdAt FROM inquiries WHERE user_id = ?").bind(userId),
  ]);
  const plannedTrips = [];
  for (const { id, shared, ...trip } of trips.results.map(readTrip)) plannedTrips.push({ ...trip, messages: await listMessages(env, id) });
  const requestsWeReceived = [];
  for (const { id, createdAt, ...rest } of inquiries.results) requestsWeReceived.push({ ...rest, sent: new Date(createdAt * 1000).toISOString(), emails: await exportConversation(env, id) });
  return { plannedTrips, requestsWeReceived };
}

// For deleting an account. Runs before the account itself goes, because the address is looked up there.
export const deletePlanning = (env, userId) => [
  env.DB.prepare("DELETE FROM client_notes WHERE email = (SELECT lower(email) FROM profiles WHERE user_id = ? AND confirmed_at IS NOT NULL)").bind(userId),
  env.DB.prepare(`DELETE FROM client_trips WHERE ${THEIRS}`).bind(userId),
];
