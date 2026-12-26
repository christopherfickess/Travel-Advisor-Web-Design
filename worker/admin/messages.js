// The messages on a trip, between the client and the owner.
import { ApiError, now } from "../account/http.js";

const MOST = 500;
// Several messages in a row lead to one email.
const QUIET_FOR = 30 * 60;

export async function listMessages(env, tripId) {
  const { results } = await env.DB.prepare("SELECT from_advisor AS fromAdvisor, text, created_at AS createdAt FROM trip_messages WHERE trip_id = ? ORDER BY id").bind(tripId).all();
  return results.map((message) => ({ ...message, fromAdvisor: Boolean(message.fromAdvisor) }));
}

// Returns whether the other side should get an email about it.
export async function addMessage(env, tripId, text, fromAdvisor) {
  const time = now();
  const side = Number(fromAdvisor);
  const [recent, added] = await env.DB.batch([
    env.DB.prepare("SELECT 1 FROM trip_messages WHERE trip_id = ? AND from_advisor = ? AND created_at > ? LIMIT 1").bind(tripId, side, time - QUIET_FOR),
    env.DB.prepare("INSERT INTO trip_messages (trip_id, from_advisor, text, created_at) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM trip_messages WHERE trip_id = ?1) < ?5").bind(tripId, side, text, time, MOST),
  ]);
  if (!added.meta.changes) throw new ApiError(400, "This trip has as many messages as it can hold. Send an email instead.");
  return !recent.results.length;
}
