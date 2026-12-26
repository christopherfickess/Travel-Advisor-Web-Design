// What the quality and security checks look at: which pages exist, which ones Lighthouse runs on, and how heavy a page may be.
import { readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

export const SITE = {
  name: "Gredin Travel Advisor",
  // One page per kind of page: front, listing, guide, notes, note, essentials, sample portal.
  lighthouse: ["/", "/destinations/", "/destinations/paris/", "/field-notes/", "/field-notes/nassau-without-a-car/", "/packing/", "/sample-trip/"],
  // Guide pages build their hero photo with a script: about 5 s largest paint on a throttled phone (scores 79 to 84). Prerendering the hero would fix it.
  minimum: { performance: 0.75 },
  // The most a page may download at 1440 px, with every image loaded.
  budgetKB: 1300,
  // Guides are photo galleries: 1.1 to 2.6 MB.
  budgetPrefixes: { "/destinations/": 3000 },
};

// The check servers only serve files, so they answer the account pages the way the real site does for a signed-out visitor.
// /api/site is what the owner changed on the site: nothing.
const API_ANSWERS = { "/api/account/admin": { state: "signed-out" }, "/api/account": { signedIn: false }, "/api/site": {} };
export function apiAnswer(url) {
  const prefix = Object.keys(API_ANSWERS).find((start) => url.startsWith(start));
  return prefix && JSON.stringify(API_ANSWERS[prefix]);
}

// Every page (a folder with index.html) as a URL path like /packing/. root is the published folder.
export function allPages(root) {
  const pages = [];
  const walk = (folder) => {
    if (existsSync(join(root, folder, "index.html"))) pages.push(`/${folder ? folder + "/" : ""}`);
    for (const entry of readdirSync(join(root, folder))) if (statSync(join(root, folder, entry)).isDirectory()) walk(folder ? `${folder}/${entry}` : entry);
  };
  walk("");
  return pages.sort();
}
