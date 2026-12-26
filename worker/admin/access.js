// Who the admins are. Nothing on the site can make an account an admin: that only
// happens from the repository, with .github/workflows/admins.yml. To everyone else
// the admin page and its API don't exist, so they get the site's "not found" answers.
import { authenticatorIsOn } from "../account/authenticator.js";
import { ApiError } from "../account/http.js";
import { hasPassword } from "../account/passwords.js";
import { findSession } from "../account/sessions.js";

export const isAdmin = async (env, userId) => Boolean(await env.DB.prepare("SELECT 1 FROM admins WHERE user_id = ?").bind(userId).first());

// The admin page holds other people's details, so a password alone isn't enough.
// A passkey already asks for a fingerprint, face or PIN as well as the device.
const hasTwoSteps = async (env, userId) => (await authenticatorIsOn(env, userId)) || !(await hasPassword(env, userId));

// "ok", "needs-two-steps" for an admin who has to turn on the authenticator app first, or null for everyone else.
export async function accessState(request, env) {
  const session = await findSession(request, env);
  if (!session || !(await isAdmin(env, session.user_id))) return null;
  return (await hasTwoSteps(env, session.user_id)) ? "ok" : "needs-two-steps";
}

// Wraps everything on the admin page, so no part of it can forget to check (see index.js).
export const adminOnly = (work) => async (request, env, body, ctx) => {
  const state = await accessState(request, env);
  if (!state) throw new ApiError(404, "Not found.");
  if (state !== "ok") throw new ApiError(403, "Turn on the authenticator app first.");
  return work(request, env, body, ctx);
};

// GET /admin/: the page for an admin, and for others exactly what any address that doesn't exist gives.
export async function adminPage(request, env) {
  let state = null;
  try {
    state = await accessState(request, env);
  } catch (error) {
    console.error("The admin page could not check who is asking:", error.message);
  }
  if (!state) return env.ASSETS.fetch(new Request(new URL("/no-such-page", request.url)));
  const asset = await env.ASSETS.fetch(new Request(new URL("/admin/", request.url)));
  const page = new Response(asset.body, asset);
  page.headers.set("cache-control", "private, no-store");
  return page;
}
