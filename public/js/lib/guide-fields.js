// The parts of a guide that can be changed on the admin page. The form
// (components/admin-guides.js) and the server's checks (worker/admin/guides.js) both follow this.
//
// type: text     one string, with rows for the height of its box
//       number   a whole number
//       lines    a list of strings, one on each line
//       months   twelve numbers, January first
//       photo    a photo entry as in js/lib/photo.js. extra names its other text, if it has one
//       group    an object with fields
//       list     several of item. fixed means none can be added or removed
//       keep     not on the form, only passed along. pattern is what it has to look like
const text = (label, max, rows = 1, more = {}) => ({ type: "text", label, max, rows, ...more });
const list = (label, one, item, more = {}) => ({ type: "list", label, one, item, most: 30, least: 0, ...more });
const group = (fields, label) => ({ type: "group", fields, label });
const photo = (extra) => ({ type: "photo", extra });
const terms = (label, one, more) => list(label, one, group({ term: text("Heading", 60), text: text("Text", 600, 3) }), more);

export const PHOTO_FILE = /^img\/[a-z][a-z-]{0,39}\/[a-z0-9-]{1,60}$/;
export const PHOTO_SIZES = [640, 960, 1600];
export const SEASONS = ["Off-season", "Good", "Best"];

export const GUIDE_FIELDS = {
  summary: text("Summary, also shown by search engines", 200, 2),
  intro: text("Introduction", 500, 3),
  seasons: { type: "months", label: "When to go" },
  seasonNote: text("About the seasons", 400, 3),
  budget: group({ dollars: { type: "number", label: "Average cost a day per person, in US dollars", max: 10000 }, currency: { type: "keep", pattern: /^[A-Z]{3}$/ } }, "Costs"),
  itinerary: group({
    title: text("Name", 60), label: text("Small text above it", 40), footnote: text("Note under it", 300, 2, { optional: true }),
    stops: list("Stops", "stop", group({ days: text("Days, like Day 1 or Days 1–2", 20, 1, { pattern: /^Days? \d+(\s?[–-]\s?\d+)?$/ }), place: text("Place", 60), note: text("Plan", 200, 2) }), { least: 1 }),
  }, "Sample plan"),
  neighbourhoods: list("Where to stay and wander", "area", group({ name: text("Area", 60), note: text("Text", 300, 2) }), { least: 1 }),
  gettingAround: terms("Getting around", "tip", { least: 1 }),
  dayTrips: list("Worth the trip out", "place", group({ name: text("Name", 60), where: text("How to get there", 300, 2), text: text("Text", 800, 5), photos: list("Photos", "photo", photo(), { fixed: true }) }), { fixed: true }),
  airlines: group({ intro: text("Text", 800, 4), source: text("Source", 300, 2) }, "Getting there from the US"),
  shopping: terms("Shopping", "tip"),
  basics: terms("Before you go", "fact", { least: 1 }),
  caution: group({ text: { type: "lines", label: "One paragraph on each line", max: 600, most: 6, least: 1 } }, "Hurricane season"),
  advisory: group({
    level: { type: "number", label: "Level, 1 to 4", min: 1, max: 4 }, label: text("What the level says", 60), reasons: { type: "lines", label: "Reasons, one on each line", max: 300, most: 10, least: 1 },
    url: { type: "keep", pattern: /^https:\/\/travel\.state\.gov\/[\w./-]*$/ }, asOf: text("As of", 300, 2),
  }, "Travel advisory"),
  cardPhoto: { ...photo(), label: "Photo on the destination cards" },
  scenes: list("Photos at the top", "photo", photo("label"), { fixed: true }),
  gallery: list("From our trip", "photo", photo("caption"), { most: 40 }),
};

// The same guide part with its keys in the order above and nothing extra, so two versions can be compared.
export function tidyPart(field, value) {
  if (field.type === "group") return value && Object.fromEntries(Object.entries(field.fields).map(([name, inner]) => [name, tidyPart(inner, value[name])]).filter(([, inner]) => inner !== undefined && inner !== ""));
  if (field.type === "list") return (value ?? []).map((item) => tidyPart(field.item, item));
  if (field.type === "photo") return value && Object.fromEntries(["file", "width", "height", "alt", field.extra, "position"].filter((name) => name && value[name] !== undefined && value[name] !== "").map((name) => [name, value[name]]));
  return value;
}

export const samePart = (name, one, other) => JSON.stringify(tidyPart(GUIDE_FIELDS[name], one)) === JSON.stringify(tidyPart(GUIDE_FIELDS[name], other));

// Puts changes over the guides. An empty list takes its section off the page.
export function applyGuideEdits(destinations, guides) {
  for (const [slug, edits] of Object.entries(guides)) {
    for (const [name, value] of Object.entries(edits)) {
      if (Array.isArray(value) && !value.length) delete destinations[slug][name];
      else destinations[slug][name] = value;
    }
  }
}
