// What the quality and security checks look at: which pages exist, which ones Lighthouse runs on, and how heavy a page may be.
import { readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { BUILT_IN_RATES } from "../../public/js/lib/currency.js";

export const SITE = {
  name: "Gredin Travel Advisor",
  // One page per kind of page: front, listing, guide, notes, note, essentials, sample portal, form.
  lighthouse: ["/", "/destinations/", "/destinations/paris/", "/field-notes/", "/field-notes/nassau-without-a-car/", "/packing/", "/sample-trip/", "/contact/"],
  minimum: { performance: 0.75 },
  // Links whose # part is read by a script (js/components/account-page.js), so no element has that id.
  scriptAnchors: ["/account/#sign-up", "/account/#sign-in"],
  // The most a page may download at 1440 px, with every image loaded.
  budgetKB: 1300,
  // Guides are photo galleries: 1.1 to 2.6 MB.
  budgetPrefixes: { "/destinations/": 3000 },
};

// The check servers only serve files, so they answer the account pages the way the real site does for a signed-out visitor.
// /api/site.js is what the owner changed on the site: nothing. /api/rates has the rates the pages already have.
const API_ANSWERS = { 
  "/api/account/admin": JSON.stringify({ state: "needs-two-steps" }),
  "/api/account": JSON.stringify({ signedIn: false }),
  "/api/rates": JSON.stringify(BUILT_IN_RATES),
  "/api/site.js": "window.siteChanges = {};",
};
export function apiAnswer(url) {
  const path = Object.keys(API_ANSWERS).find((start) => url.startsWith(start));
  return path && { body: API_ANSWERS[path], type: path.endsWith(".js") ? "text/javascript" : "application/json" };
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
