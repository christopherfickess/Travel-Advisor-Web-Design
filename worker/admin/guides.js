// Changes to the destination guides. Like the site settings, they are only proposed here:
// tools/review-pr.mjs turns them into a pull request, and the build puts them on the pages
// once that is merged, from public/js/guide-edits.js.
import { guideEdits } from "../../public/js/guide-edits.js";
import { GUIDE_FIELDS, PHOTO_FILE, PHOTO_SIZES, samePart } from "../../public/js/lib/guide-fields.js";
import { ApiError, json, now, tidyText } from "../account/http.js";
import { GUIDE_PATTERN } from "./plan.js";

const MOST_PHOTO_CHARACTERS = 1_600_000; // base64. A database row holds 2 MB
const MOST_PHOTOS = 200;
const WEEK = 7 * 24 * 3600;
const START_OF_RIFF = "UklGR"; // WebP files start with "RIFF"

const wrong = (message) => new ApiError(400, message);
const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function checkItems(field, value) {
  const { label, least, most } = field;
  if (!Array.isArray(value) || value.length < least || value.length > most) throw wrong(`${label}: use ${least} to ${most}.`);
  return value;
}

const CHECKS = {
  text(field, value) {
    if (field.optional && !String(value ?? "").trim()) return undefined;
    const text = tidyText(value, field.max, `something under "${field.label}"`);
    if (field.pattern && !field.pattern.test(text)) throw wrong(`"${text}" doesn't fit under "${field.label}".`);
    return text;
  },
  number(field, value) {
    const { label, min = 0, max } = field;
    if (!whole(value, min, max)) throw wrong(`${label}: enter a whole number from ${min} to ${max.toLocaleString("en-US")}.`);
    return value;
  },
  lines: (field, value) => checkItems(field, value).map((line) => tidyText(line, field.max, `something under "${field.label}"`)),
  months(field, value) {
    if (!Array.isArray(value) || value.length !== 12 || !value.every((month) => whole(month, 0, 2))) throw wrong("Pick a season for every month.");
    return [...value];
  },
  keep(field, value) {
    if (value === undefined) return undefined;
    if (typeof value !== "string" || !field.pattern.test(value)) throw wrong("That guide can't be saved.");
    return value;
  },
  photo(field, value) {
    const { file, width, height, position } = value ?? {};
    if (!PHOTO_FILE.test(file) || !whole(width, 1, 1600) || !whole(height, 1, 10000)) throw wrong("That photo can't be used. Pick it again.");
    if (position !== undefined && !/^\d{1,3}% \d{1,3}%$/.test(position)) throw wrong("That photo can't be used. Pick it again.");
    return {
      file, width, height,
      alt: tidyText(value.alt, 300, "a description for every photo"),
      ...(field.extra && { [field.extra]: tidyText(value[field.extra], 150, "a caption for every photo") }),
      ...(position && { position }),
    };
  },
  group(field, value) {
    const checked = Object.entries(field.fields).map(([name, inner]) => [name, check(inner, value?.[name])]);
    return Object.fromEntries(checked.filter(([, inner]) => inner !== undefined));
  },
  list: (field, value) => checkItems(field, value).map((item) => check(field.item, item)),
};
const check = (field, value) => CHECKS[field.type](field, value);

// Keeps the known parts and refuses values that can't be right. The pull request tool uses it too.
export const checkGuide = (typed) => Object.fromEntries(Object.keys(GUIDE_FIELDS).filter((name) => typed?.[name] !== undefined).map((name) => [name, check(GUIDE_FIELDS[name], typed[name])]));

// rows are the saved edits, and published is what guide-edits.js says. Returns the guides that still have to be merged.
export function waitingGuides(rows, published) {
  const waiting = rows.filter(({ guide, change, edits }) => change > published.change && Object.keys(edits).some((name) => !samePart(name, edits[name], published.guides[guide]?.[name])));
  return waiting.length ? { change: Math.max(...rows.map(({ change }) => change)), guides: Object.fromEntries(waiting.map(({ guide, edits }) => [guide, edits])) } : null;
}

export async function readGuides(env) {
  const { results } = await env.DB.prepare("SELECT guide, value, version, change FROM guide_edits").all();
  const rows = results.map(({ value, ...row }) => ({ ...row, edits: JSON.parse(value) }));
  return { waiting: waitingGuides(rows, guideEdits)?.guides ?? {}, versions: Object.fromEntries(rows.map(({ guide, version }) => [guide, version])) };
}

// No edits at all takes back what was waiting.
export async function saveGuide(request, env, body) {
  const guide = String(body.guide);
  if (!GUIDE_PATTERN.test(guide)) throw wrong("That guide can't be saved.");
  const { meta } = await env.DB.prepare(
    `INSERT INTO guide_edits (guide, value, version, change) SELECT ?1, ?2, 1, max(?4, (SELECT COALESCE(MAX(change), 0) FROM guide_edits)) + 1 WHERE ?3 = 0 OR EXISTS (SELECT 1 FROM guide_edits WHERE guide = ?1)
      ON CONFLICT (guide) DO UPDATE SET value = ?2, version = version + 1, change = excluded.change WHERE version = ?3`
  ).bind(guide, JSON.stringify(checkGuide(body.edits)), Number(body.version) || 0, guideEdits.change).run();
  if (!meta.changes) throw new ApiError(409, "This guide was changed on another device, so your edit wasn't saved.", "changed");
  return json({ ok: true });
}

// One size of a new photo at a time. The page makes them, which also drops the location a phone stores in photos.
export async function saveGuidePhoto(request, env) {
  const { searchParams } = new URL(request.url);
  const file = searchParams.get("file") ?? "";
  const size = Number(searchParams.get("size"));
  if (!PHOTO_FILE.test(file) || !PHOTO_SIZES.includes(size)) throw wrong("That photo can't be used. Pick it again.");
  if (Number(request.headers.get("content-length")) > MOST_PHOTO_CHARACTERS) throw new ApiError(413, "That photo is too large.");
  const data = await request.text();
  if (data.length > MOST_PHOTO_CHARACTERS) throw new ApiError(413, "That photo is too large.");
  if (!data.startsWith(START_OF_RIFF) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw wrong("That file isn't a photo this site can use.");
  const time = now();
  const [, added] = await env.DB.batch([
    // Picked, but never saved with a guide.
    env.DB.prepare("DELETE FROM guide_photos WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM guide_edits WHERE instr(value, file))").bind(time - WEEK),
    env.DB.prepare("INSERT INTO guide_photos (file, size, data, created_at) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM guide_photos) < ? ON CONFLICT DO NOTHING").bind(file, size, data, time, MOST_PHOTOS * PHOTO_SIZES.length),
  ]);
  if (!added.meta.changes) throw wrong("There is no room for more new photos. Merge the ones that wait on GitHub first.");
  return json({ ok: true });
}

// The small size of a photo that isn't on the site yet.
export async function showGuidePhoto(request, env) {
  const photo = await env.DB.prepare("SELECT data FROM guide_photos WHERE file = ? AND size = ?").bind(new URL(request.url).searchParams.get("file"), PHOTO_SIZES[0]).first();
  if (!photo) throw new ApiError(404, "There is no photo.");
  return new Response(Uint8Array.from(atob(photo.data), (character) => character.charCodeAt(0)), {
    headers: { "content-type": "image/webp", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cache-control": "private, no-store" },
  });
}
