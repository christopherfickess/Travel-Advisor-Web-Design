// The optional profile photo. The page shrinks it before sending it, which also
// drops the location and camera details that phones put in photos. Only its owner can load it.
import { ApiError, base64Url, json } from "./http.js";
import { requireSession } from "./sessions.js";

const MAX_BYTES = 100_000;
const START_OF_JPEG = [0xff, 0xd8, 0xff];

export async function savePhoto(request, env) {
  const session = await requireSession(request, env);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) throw new ApiError(413, "That photo is too large.");
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > MAX_BYTES) throw new ApiError(413, "That photo is too large.");
  if (!START_OF_JPEG.every((byte, index) => data[index] === byte)) throw new ApiError(400, "That file isn't a photo this site can use.");
  const version = base64Url(crypto.getRandomValues(new Uint8Array(9)));
  await env.DB.prepare("INSERT INTO photos (user_id, version, type, data) VALUES (?1, ?2, 'image/jpeg', ?3) ON CONFLICT (user_id) DO UPDATE SET version = ?2, type = 'image/jpeg', data = ?3").bind(session.user_id, version, data).run();
  return json({ photo: version });
}

export async function removePhoto(request, env) {
  const session = await requireSession(request, env);
  await env.DB.prepare("DELETE FROM photos WHERE user_id = ?").bind(session.user_id).run();
  return json({ ok: true });
}

export const readPhoto = (env, userId) => env.DB.prepare("SELECT version, type, data FROM photos WHERE user_id = ?").bind(userId).first();

export async function showPhoto(request, env) {
  const session = await requireSession(request, env);
  const photo = await readPhoto(env, session.user_id);
  if (!photo) throw new ApiError(404, "There is no photo.");
  // Its address holds the version, so the browser can keep it, but no shared cache may.
  return new Response(new Uint8Array(photo.data), {
    headers: { "content-type": photo.type, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cache-control": "private, max-age=86400", vary: "cookie" },
  });
}
