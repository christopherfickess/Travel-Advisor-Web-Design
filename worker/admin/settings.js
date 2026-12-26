// What an admin can change on the public site. Only changes are stored: anything
// left out keeps the wording in public/js/data.js. public/js/lib/site-settings.js puts them on the page.
// Pausing new trips and the notice work at once, from the database. Everything else is only
// proposed there: tools/settings-pr.mjs turns it into a pull request, and visitors see it once
// that is merged, from public/site-settings.json.
import { ApiError, FieldError, json, optionalText, tidyText } from "../account/http.js";
import { GUIDE_PATTERN } from "./plan.js";

const MOST_GUIDES = 100;
const MOST_QUESTIONS = 30;

const AT_ONCE = ["notice", "bookingClosed", "closedMessage"];
const pick = (settings, wanted) => Object.fromEntries(Object.keys(CHECKS).filter((name) => settings[name] !== undefined && AT_ONCE.includes(name) === wanted).map((name) => [name, settings[name]]));
const atOnce = (settings) => pick(settings, true);
const reviewed = (settings) => pick(settings, false);
const same = (one, other) => JSON.stringify(reviewed(one)) === JSON.stringify(reviewed(other));

// The reviewed settings that are on the site now.
async function readPublished(env) {
  const response = await env.ASSETS.fetch(new Request("https://assets.local/site-settings.json"));
  if (!response.ok) throw new Error(`site-settings.json answered ${response.status}`);
  return response.json();
}

const readSaved = async (env) => {
  const row = await env.DB.prepare("SELECT value, version, change FROM site_settings").first();
  return row ? { settings: JSON.parse(row.value), version: row.version, change: row.change } : { settings: {}, version: 0, change: 0 };
};

// The change that still has to be merged, or null. Once its number is in the file it was decided on, even if the reviewer edited it.
export const waitingChange = (saved, published) => (saved.change > published.change && !same(saved.settings, published.settings) ? { change: saved.change, settings: reviewed(saved.settings) } : null);

// For the admin page: what was saved last, and whether part of it still waits for a review.
export async function readSettings(env) {
  const [saved, published] = await Promise.all([readSaved(env), readPublished(env)]);
  const waiting = waitingChange(saved, published);
  return {
    settings: { ...atOnce(saved.settings), ...(waiting ? waiting.settings : reviewed(published.settings)) },
    version: saved.version,
    change: Math.max(saved.change, published.change),
    ...(waiting && { published: reviewed(published.settings) }),
  };
}

// Runs in the visitor's browser before the page is drawn. It hides the parts that
// changed (see data-changing in the CSS) until site-settings.js has drawn them
// again. After three seconds they show anyway, in case that script never runs.
const INTRODUCE = `(changes) => {
  window.siteChanges = changes;
  if (!Object.keys(changes).length) return;
  const { dataset } = document.documentElement;
  dataset.changing = Object.keys(changes).join(" ");
  setTimeout(() => delete dataset.changing, 3000);
}`;
const asScript = (changes, cacheControl) =>
  new Response(`(${INTRODUCE})(${JSON.stringify(changes)});\n`, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": cacheControl, "x-content-type-options": "nosniff" } });

// GET /api/site.js, in the head of every public page. The page waits for it, so a
// slow or broken database gives up quickly and leaves the reviewed settings.
export async function publicSettings(request, env) {
  const orNothing = (what) => (error) => console.error(`The ${what} could not be read:`, error.message);
  let timer;
  const giveUp = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("it took too long")), 1000)));
  const [saved, published] = await Promise.all([
    Promise.race([readSaved(env), giveUp]).catch(orNothing("saved settings")),
    Promise.race([readPublished(env), giveUp]).catch(orNothing("reviewed settings")),
  ]);
  clearTimeout(timer);
  return asScript({ ...(saved && atOnce(saved.settings)), ...(published && reviewed(published.settings)) }, saved && published ? "public, max-age=300" : "no-store");
}

// Used by the contact form. When the database is down, requests are still welcome.
export async function bookingClosed(env) {
  try {
    return (await readSaved(env)).settings.bookingClosed === true;
  } catch {
    return false;
  }
}

const line = (maxLength, what) => (value) => tidyText(value, maxLength, what);
// Keeps the empty lines, which part the paragraphs.
const paragraphs = (maxLength) => (value) => {
  const text = String(value).replace(/\r\n?/g, "\n").trim();
  if (!text || text.length > maxLength) throw new ApiError(400, `Write up to ${maxLength} characters.`);
  return text;
};
const guides = (most) => (value) => {
  if (!Array.isArray(value) || value.length > most || !value.every((slug) => GUIDE_PATTERN.test(slug))) throw new ApiError(400, "Those guides can't be used.");
  return [...new Set(value)];
};
const dollars = (field) => (value) => {
  if (!Number.isInteger(value) || value < 0 || value > 100000) throw new FieldError(field, "Enter a whole number of dollars, up to 100,000.");
  return value;
};

const CHECKS = {
  notice: (value) => optionalText(value, 200, "notice"),
  bookingClosed: (value) => value === true,
  closedMessage: line(300, "a message"),
  headline: line(100, "a headline"),
  intro: line(400, "an introduction"),
  aboutTitle: line(100, "a heading"),
  aboutText: paragraphs(1500),
  included: (value) => {
    if (!Array.isArray(value) || value.length > 10) throw new ApiError(400, "That list can't be saved.");
    return value.map((text) => tidyText(text, 300, "what is included"));
  },
  faq: (value) => {
    if (!Array.isArray(value) || value.length > MOST_QUESTIONS) throw new ApiError(400, `The site can show up to ${MOST_QUESTIONS} questions.`);
    return value.map((item) => ({ q: tidyText(item?.q, 200, "each question"), a: tidyText(item?.a, 1000, "an answer to each question") }));
  },
  shortTripFee: dollars("shortTripFee"),
  longTripFee: dollars("longTripFee"),
  hiddenGuides: guides(MOST_GUIDES),
  featuredGuides: guides(6),
};

// Keeps the known settings and refuses values that can't be right. The pull request tool uses it too.
export function checkSettings(typed) {
  const settings = {};
  for (const [name, check] of Object.entries(CHECKS)) if (typed[name] !== undefined) settings[name] = check(typed[name]);
  return settings;
}

export async function saveSettings(request, env, body) {
  const settings = checkSettings(body.settings && typeof body.settings === "object" ? body.settings : {});
  const version = Number(body.version) || 0;
  const before = await readSettings(env);
  const change = same(settings, before.settings) ? before.change : before.change + 1;
  // The first save makes the row. After that, an old copy on another device can't overwrite a newer one.
  const { meta } = await env.DB.prepare("INSERT INTO site_settings (id, value, version, change) SELECT 1, ?1, 1, ?3 WHERE ?2 = 0 OR EXISTS (SELECT 1 FROM site_settings) ON CONFLICT (id) DO UPDATE SET value = ?1, version = version + 1, change = ?3 WHERE version = ?2")
    .bind(JSON.stringify(settings), version, change)
    .run();
  if (!meta.changes) throw new ApiError(409, "The settings were changed on another device, so your edit wasn't saved.", "changed");
  return json(await readSettings(env));
}
