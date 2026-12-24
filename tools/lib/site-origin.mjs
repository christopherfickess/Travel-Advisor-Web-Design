// The site's public address, used for canonical links, link previews and the sitemap.
// Set SITE_URL when building. Netlify sets the other two by itself.
// Empty when there is none, as in a local build.
export const siteOrigin = (process.env.SITE_URL || process.env.DEPLOY_PRIME_URL || process.env.URL || "").replace(/\/$/, "");
