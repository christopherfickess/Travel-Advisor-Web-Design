// Saved trips and past requests. They live in the account, so every device
// that signs in sees the same ones.
import { ApiError, json, now } from "./http.js";
import { findSession, requireSession } from "./sessions.js";

const MAX_TRIPS = 50;
const MAX_REQUESTS = 50;
const MAX_DATES = 100;
const MAX_NOTES = 2000;
const GUIDE_PATTERN = /^[a-z][a-z-]{0,39}$/;

export async function listTrips(env, userId) {
  const [trips, requests] = await env.DB.batch([
    env.DB.prepare("SELECT id, guide, dates, notes, version, created_at AS createdAt FROM saved_trips WHERE user_id = ? ORDER BY id DESC").bind(userId),
    env.DB.prepare("SELECT id, destination, dates, travellers, budget, pace, interests, call_time AS callTime, created_at AS createdAt FROM trip_requests WHERE user_id = ? ORDER BY id DESC").bind(userId),
  ]);
  return { trips: trips.results, requests: requests.results };
}

// Saving a guide that is saved already changes nothing.
export async function saveTrip(request, env, body) {
  const session = await requireSession(request, env);
  const guide = String(body.guide);
  if (!GUIDE_PATTERN.test(guide)) throw new ApiError(400, "That guide can't be saved.");
  const { meta } = await env.DB.prepare(
    "INSERT INTO saved_trips (user_id, guide, created_at) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM saved_trips WHERE user_id = ?1) < ?4 ON CONFLICT DO NOTHING"
  ).bind(session.user_id, guide, now(), MAX_TRIPS).run();
  if (!meta.changes) {
    const already = await env.DB.prepare("SELECT 1 FROM saved_trips WHERE user_id = ? AND guide = ?").bind(session.user_id, guide).first();
    if (!already) throw new ApiError(400, `An account can hold ${MAX_TRIPS} trips. Remove one first.`);
  }
  return json({ ok: true });
}

export async function updateTrip(request, env, body) {
  const session = await requireSession(request, env);
  const dates = String(body.dates ?? "").replace(/\s+/g, " ").trim();
  const notes = String(body.notes ?? "").trim();
  if (dates.length > MAX_DATES) throw new ApiError(400, `Keep the dates to ${MAX_DATES} characters.`);
  if (notes.length > MAX_NOTES) throw new ApiError(400, `Keep the notes to ${MAX_NOTES} characters.`);
  const { meta } = await env.DB.prepare("UPDATE saved_trips SET dates = ?, notes = ?, version = version + 1 WHERE id = ? AND user_id = ? AND version = ?")
    .bind(dates, notes, Number(body.id) || 0, session.user_id, Number(body.version) || 0)
    .run();
  if (!meta.changes) throw new ApiError(409, "This trip was changed or removed on another device, so your edit wasn't saved.", "changed");
  return json({ ok: true });
}

const removeFrom = (table) => async (request, env, body) => {
  const session = await requireSession(request, env);
  await env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`).bind(Number(body.id) || 0, session.user_id).run();
  return json({ ok: true });
};
export const removeTrip = removeFrom("saved_trips");
export const removeRequest = removeFrom("trip_requests");

// Called by the contact form after its email is sent. receivedId is its number in inquiries.
// Returns whether it was saved. It never fails, because the request itself has already gone through.
export async function rememberRequest(request, env, { destination, dates, travellers, budget, pace, interests, callTime }, receivedId) {
  try {
    const session = await findSession(request, env);
    if (!session) return false;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO trip_requests (user_id, destination, dates, travellers, budget, pace, interests, call_time, created_at, received_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(session.user_id, destination, dates, travellers, budget, pace, interests, callTime, now(), receivedId ?? null),
      env.DB.prepare("DELETE FROM trip_requests WHERE user_id = ?1 AND id NOT IN (SELECT id FROM trip_requests WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2)").bind(session.user_id, MAX_REQUESTS),
    ]);
    return true;
  } catch (error) {
    console.error("The request was sent but not saved to the account:", error.message);
    return false;
  }
}
