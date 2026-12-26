// What the owner can change on the public site. Only changes are stored: anything
// left out keeps the wording in public/js/data.js. public/js/lib/site-settings.js puts them on the page.
import { ApiError, FieldError, json, optionalText, tidyText } from "../account/http.js";
import { GUIDE_PATTERN } from "./plan.js";

const MOST_GUIDES = 100;
const MOST_QUESTIONS = 30;

export async function readSettings(env) {
  const saved = await env.DB.prepare("SELECT value, version FROM site_settings").first();
  return { settings: saved ? JSON.parse(saved.value) : {}, version: saved?.version ?? 0 };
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
// slow or broken database gives up quickly and leaves the standard wording.
export async function publicSettings(request, env) {
  let timer;
  const giveUp = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("the database took too long")), 1000)));
  try {
    const { settings } = await Promise.race([readSettings(env), giveUp]);
    return asScript(settings, "public, max-age=300");
  } catch (error) {
    console.error("The site settings could not be read:", error.message);
    return asScript({}, "no-store");
  } finally {
    clearTimeout(timer);
  }
}

// Used by the contact form. When the database is down, requests are still welcome.
export async function bookingClosed(env) {
  try {
    return (await readSettings(env)).settings.bookingClosed === true;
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

export async function saveSettings(request, env, body) {
  const typed = body.settings && typeof body.settings === "object" ? body.settings : {};
  const settings = {};
  for (const [name, check] of Object.entries(CHECKS)) if (typed[name] !== undefined) settings[name] = check(typed[name]);
  // The first save makes the row. After that, an old copy on another device can't overwrite a newer one.
  const { meta } = await env.DB.prepare("INSERT INTO site_settings (id, value, version) SELECT 1, ?1, 1 WHERE ?2 = 0 OR EXISTS (SELECT 1 FROM site_settings) ON CONFLICT (id) DO UPDATE SET value = ?1, version = version + 1 WHERE version = ?2")
    .bind(JSON.stringify(settings), Number(body.version) || 0)
    .run();
  if (!meta.changes) throw new ApiError(409, "The settings were changed on another device, so your edit wasn't saved.", "changed");
  return json({ settings, version: (Number(body.version) || 0) + 1 });
}
