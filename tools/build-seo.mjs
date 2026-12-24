// Writes public/sitemap.xml and public/robots.txt. Runs in every build, after build-guides.mjs.
// Without a site address (see lib/site-origin.mjs) it uses example.com, like the canonical links.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { allPages } from "./quality/site.mjs";
import { siteOrigin } from "./lib/site-origin.mjs";

const origin = siteOrigin || "https://example.com";
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
const pages = allPages(publicDir);
const entries = pages.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join("\n");

writeFileSync(`${publicDir}sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`);
writeFileSync(`${publicDir}robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
console.log(`build-seo: wrote robots.txt and a sitemap of ${pages.length} pages`);
