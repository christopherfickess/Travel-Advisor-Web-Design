// The site's only server code. Cloudflare sends /api/* and /admin/ here (see
// run_worker_first in wrangler.jsonc) and serves every other path from public/.
import { handleAccount } from "./account/index.js";
import { adminPage } from "./admin/access.js";
import { publicSettings } from "./admin/settings.js";
import { handleContact } from "./contact.js";
import { receiveAnswer } from "./conversation/index.js";
import { handleRates } from "./rates.js";

// Cloudflare runs this one by itself (see durable_objects in wrangler.jsonc).
export { PasswordHasher } from "./account/hasher.js";

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/contact") return handleContact(request, env);
    if (pathname === "/api/rates") return handleRates(request, env);
    if (pathname === "/api/site.js" && request.method === "GET") return publicSettings(request, env);
    if (pathname === "/api/account" || pathname.startsWith("/api/account/")) return handleAccount(request, env, ctx);
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return adminPage(request, env);
    return new Response("Not found", { status: 404 });
  },

  // An email to REPLY_ADDRESS (wrangler.jsonc): a client answered.
  async email(message, env) {
    await receiveAnswer(message, env);
  },
};
