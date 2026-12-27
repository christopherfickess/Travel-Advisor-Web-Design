// What admins keep to use again: plans to start a trip from, and replies they send often.
import { ApiError, FieldError, json, tidyText } from "../account/http.js";
import { messageText, planToReuse, readTrip } from "./plan.js";

const MOST = 100;

export async function listSaved(env) {
  const [templates, replies] = await env.DB.batch([
    env.DB.prepare("SELECT id, name, guide, plan FROM trip_templates ORDER BY name COLLATE NOCASE, id"),
    env.DB.prepare("SELECT id, name, text FROM saved_replies ORDER BY name COLLATE NOCASE, id"),
  ]);
  return { templates: templates.results.map((template) => ({ ...template, plan: JSON.parse(template.plan) })), replies: replies.results };
}

function nameOf(value, field = "name") {
  try {
    return tidyText(value, 100, "a name");
  } catch (error) {
    throw new FieldError(field, error.message);
  }
}
const full = (what) => new ApiError(400, `There is room for ${MOST} ${what}. Delete one first.`);

// id is the trip it is made from.
export async function saveTemplate(request, env, body) {
  const name = nameOf(body.name);
  const row = await env.DB.prepare("SELECT guide, plan, done, shared FROM client_trips WHERE id = ?").bind(Number(body.id) || 0).first();
  if (!row) throw new ApiError(404, "That trip isn't there any more.");
  const trip = readTrip(row);
  const { meta } = await env.DB.prepare("INSERT INTO trip_templates (name, guide, plan) SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM trip_templates) < ?").bind(name, trip.guide, JSON.stringify(planToReuse(trip.plan)), MOST).run();
  if (!meta.changes) throw full("templates");
  return json({ ok: true });
}

export async function deleteTemplate(request, env, body) {
  await env.DB.prepare("DELETE FROM trip_templates WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}

// Without an id it is a new one.
export async function saveReply(request, env, body) {
  const name = nameOf(body.name);
  const text = messageText(body.text);
  const { meta } = body.id
    ? await env.DB.prepare("UPDATE saved_replies SET name = ?, text = ? WHERE id = ?").bind(name, text, Number(body.id) || 0).run()
    : await env.DB.prepare("INSERT INTO saved_replies (name, text) SELECT ?, ? WHERE (SELECT COUNT(*) FROM saved_replies) < ?").bind(name, text, MOST).run();
  if (!meta.changes) throw body.id ? new ApiError(404, "That reply isn't there any more.") : full("replies");
  return json({ ok: true });
}

export async function deleteReply(request, env, body) {
  await env.DB.prepare("DELETE FROM saved_replies WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}
