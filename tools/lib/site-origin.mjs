// The site's public address, used for canonical links, link previews and the sitemap.
// It comes from "routes" in wrangler.jsonc, so the address is written down in one place.
import { fileURLToPath } from "node:url";
import { unstable_readConfig as readConfig } from "wrangler";

const { routes } = readConfig({ config: fileURLToPath(new URL("../../wrangler.jsonc", import.meta.url)) });
export const siteOrigin = `https://${routes[0].pattern}`;

// The deploy pipeline asks for the address with --print.
if (process.argv.includes("--print")) console.log(siteOrigin);
