// Contact form requests, kept for the admins to work from.
import { ApiError, json, now } from "../account/http.js";
import { findSession } from "../account/sessions.js";
import { withConversations } from "../conversation/index.js";

const KEEP_FOR = 365 * 24 * 3600; // also in the privacy text (public/js/data.js)
const MOST = 5000;
const SHOWN = 500; // also in admin-clients.js
const STATUSES = ["new", "answered", "planning", "closed"];

// Called by the contact form after its email is sent. Returns the number it is kept under, if it was.
// It never fails, because the request itself has already gone through.
export async function keepInquiry(request, env, { name, email, destination, dates, travellers, budget, pace, interests, callTime, timeZone, message }) {
  try {
    const session = await findSession(request, env);
    const time = now();
    const [, added] = await env.DB.batch([
      env.DB.prepare("DELETE FROM inquiries WHERE created_at <= ?").bind(time - KEEP_FOR),
      env.DB.prepare("INSERT INTO inquiries (user_id, name, email, destination, dates, travellers, budget, pace, interests, call_time, time_zone, message, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM inquiries) < ? RETURNING id")
        .bind(session?.user_id ?? null, name, email, destination, dates, travellers, budget, pace, interests, callTime, timeZone, message, time, MOST),
    ]);
    if (!added.meta.changes) console.error(`The request was emailed but not saved: there are ${MOST} already.`);
    return added.results[0]?.id;
  } catch (error) {
    console.error("The request was emailed but not saved:", error.message);
  }
}

// Also removes the ones that are too old, in case no new request has come in for a while.
export async function listInquiries(env) {
  const [, { results }] = await env.DB.batch([
    env.DB.prepare("DELETE FROM inquiries WHERE created_at <= ?").bind(now() - KEEP_FOR),
    env.DB.prepare(`SELECT inquiries.id, users.name AS account, inquiries.name, email, destination, dates, travellers, budget, pace, interests, call_time AS callTime, time_zone AS timeZone, message, status, waiting, inquiries.created_at AS createdAt
      FROM inquiries LEFT JOIN users ON users.id = user_id ORDER BY waiting DESC, status = 'closed', inquiries.id DESC LIMIT ?`).bind(SHOWN),
  ]);
  return withConversations(env, results);
}

export async function markInquiry(request, env, body) {
  if (!STATUSES.includes(body.status)) throw new ApiError(400, "That can't be done with a request.");
  const { meta } = await env.DB.prepare("UPDATE inquiries SET status = ?, waiting = 0 WHERE id = ?").bind(body.status, Number(body.id) || 0).run();
  if (!meta.changes) throw new ApiError(404, "That request isn't there any more.");
  return json({ ok: true });
}

export async function deleteInquiry(request, env, body) {
  await env.DB.prepare("DELETE FROM inquiries WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}
