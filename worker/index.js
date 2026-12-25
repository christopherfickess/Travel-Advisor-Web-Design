// The site's only server code. Cloudflare sends /api/* here (see
// run_worker_first in wrangler.jsonc) and serves every other path from public/.
import { handleContact } from "./contact.js";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/contact") return handleContact(request, env);
    return new Response("Not found", { status: 404 });
  },
};
