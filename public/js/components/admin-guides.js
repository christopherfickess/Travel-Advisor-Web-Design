// The admin page's guides. The form is made from lib/guide-fields.js, and only the
// parts that differ from the live guide are sent. They go to GitHub for review.
import { html, link, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { REVIEW_STEPS, reviewLinks } from "../lib/github-review.js";
import { GUIDE_FIELDS, SEASONS, samePart, tidyPart } from "../lib/guide-fields.js";
import { sendGuidePhoto } from "../lib/guide-photo.js";
import { lines } from "../lib/trip-plan.js";
import { counted, filterBar, foldedPart, guidePhoto, openProblems, watchFilters } from "./admin-parts.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const EXTRAS = { caption: "Caption", label: "Name shown on the photo" };
const oneLine = (text) => text.replace(/\s+/g, " ").trim();

export function showGuides(page, options) {
  const places = resolve("destinations");
  const { guides: { waiting }, settings } = page.data;
  const hidden = settings.hiddenGuides ?? [];
  const featured = settings.featuredGuides ?? resolve("featuredTrips");
  const card = ([slug, place]) => {
    const photos = (place.scenes?.length ?? 0) + (place.gallery?.length ?? 0);
    const marks = [waiting[slug] && ["Waiting for review", " is-waiting"], hidden.includes(slug) && ["Hidden", " is-waiting"], featured.includes(slug) && ["On the home page", ""]].filter(Boolean);
    return html`
      <li data-kind="${place.region}">
        <a href="#guide=${slug}">${guidePhoto(slug, "admin-guide-photo")}<strong>${place.name}</strong></a>
        <span>${[place.budget && `$${place.budget.dollars} a day`, counted(photos, "photo"), counted(place.itinerary.stops.length, "stop")].filter(Boolean).join(" · ")}</span>
        ${marks.length ? html`<span class="admin-marks">${marks.map(([text, look]) => html`<span class="booking-status${look}">${text}</span>`)}</span>` : ""}
      </li>`;
  };
  page.showTab("guides", html`
    <h2 class="admin-title" tabindex="-1">Guides</h2>
    <p class="account-hint">Pick a guide to change its text, costs and photos. Each change is reviewed on GitHub before visitors see it. Which guides are listed is under <a href="#settings">Settings</a>.</p>
    ${filterBar(resolve("regions").map(({ key, name }) => [key, name]), Object.values(places).map(({ region }) => region))}
    <ul class="admin-guides">${Object.entries(places).map(card)}</ul>
  `, options);
  watchFilters(page.view);
}

// What a closed part says about itself.
const NOW = {
  text: (field, value) => (value.length > 60 ? `${value.slice(0, 57).replace(/\W*\s\S*$/, "")}…` : value),
  months: (field, value) => `${counted(value.filter((season) => season === 2).length, "best month")}`,
  list: ({ one }, value) => (value.length ? counted(value.length, one) : "Empty"),
};
const nowIn = (name, field, value) => (name === "budget" ? `$${value.dollars} a day` : name === "itinerary" ? value.title : name === "advisory" ? `Level ${value.level}` : NOW[field.type]?.(field, value) ?? "");

// Every input needs a name of its own, so a problem shows under the right one.
let inputs = 0;
const nextName = () => `guide-${++inputs}`;
const pending = new Set(); // photos on the server that aren't in the repository yet
const thumbnail = ({ file }) => (pending.has(file) ? `/api/account/admin/guides/photo?file=${file}` : link(`${file}-640.webp`));

const DRAW = {
  text: ({ label, max, rows, optional }, value = "") =>
    html`<label class="field"><span>${label}</span>${rows > 1
      ? html`<textarea name="${nextName()}" rows="${rows}" maxlength="${max}"${optional ? "" : html` required`}>${value}</textarea>`
      : html`<input name="${nextName()}" value="${value}" maxlength="${max}" autocomplete="off"${optional ? "" : html` required`} />`}</label>`,
  number: ({ label, min = 0, max }, value) =>
    html`<label class="field"><span>${label}</span><input type="number" name="${nextName()}" value="${value}" min="${min}" max="${max}" step="1" required title="Enter a whole number from ${min} to ${max.toLocaleString("en-US")}." /></label>`,
  lines: ({ label }, value) => html`<label class="field"><span>${label}</span><textarea name="${nextName()}" rows="${value.length * 3}" required>${value.join("\n")}</textarea></label>`,
  months: (field, value) =>
    html`<div class="admin-boxes">${value.map((season, month) => html`<label class="field"><span>${MONTHS[month]}</span><select name="${nextName()}">${SEASONS.map((name, index) => html`<option value="${index}"${index === season ? html` selected` : ""}>${name}</option>`)}</select></label>`)}</div>`,
  keep: (field, value) => (value === undefined ? "" : html`<input type="hidden" value="${value}" />`),
  photo: ({ extra }, value) => html`
    <div class="guide-photo-row" data-photo="${JSON.stringify(value)}">
      <img src="${thumbnail(value)}" alt="" width="${value.width}" height="${value.height}" loading="lazy" />
      <div class="plan-fields">
        <label class="field"><span>What it shows, for people who can't see it</span><textarea name="${nextName()}" data-part="alt" rows="2" maxlength="300" required>${value.alt}</textarea></label>
        ${extra ? html`<label class="field"><span>${EXTRAS[extra]}</span><input name="${nextName()}" data-part="${extra}" value="${value[extra]}" maxlength="150" autocomplete="off" required /></label>` : ""}
        <label class="field"><span>Use another photo</span><input type="file" name="${nextName()}" accept="image/*,.heic,.heif" data-replace /></label>
      </div>
    </div>`,
  group: ({ fields }, value) => html`<div class="plan-fields">${Object.entries(fields).map(([name, field]) => part(name, field, value[name]))}</div>`,
  list: (field, value) => html`
    <ul class="plan-rows" data-items>${value.map((item) => listItem(field, item))}</ul>
    ${field.fixed ? "" : field.item.type === "photo"
      ? html`<label class="field"><span>Add a photo</span><input type="file" name="${nextName()}" accept="image/*,.heic,.heif" data-add-photo /></label>`
      : html`<button class="btn btn-small btn-ghost" type="button" data-add-item>Add a ${field.one}</button>`}`,
};
const draw = (field, value) => DRAW[field.type](field, value);

const listItem = (field, value) => html`
  <li class="plan-row">
    ${draw(field.item, value)}
    ${field.fixed ? "" : html`<div class="account-actions">
      <button class="btn btn-small btn-ghost" type="button" data-item-action="up">Move up</button>
      <button class="btn btn-small btn-ghost" type="button" data-item-action="remove">Remove ${field.one}</button>
    </div>`}
  </li>`;
// A named part inside another one. A list or group in there has its own small heading.
const part = (name, field, value) => (field.type === "keep" && value === undefined ? "" : html`<div data-key="${name}">${field.type === "list" ? html`<p class="security-what">${field.label}</p>` : ""}${draw(field, value)}</div>`);

const EMPTY = { group: ({ fields }) => Object.fromEntries(Object.entries(fields).map(([name]) => [name, ""])) };

// Reads a part back from the page, in the shape DRAW got it.
const READ = {
  text: (field, element) => oneLine(element.querySelector("input, textarea").value),
  number: (field, element) => Number(element.querySelector("input").value),
  lines: (field, element) => lines(element.querySelector("textarea").value),
  months: (field, element) => [...element.querySelectorAll("select")].map(({ value }) => Number(value)),
  keep: (field, element) => element.querySelector("input").value,
  photo(field, element) {
    const row = element.querySelector("[data-photo]");
    const typed = [...row.querySelectorAll("[data-part]")].map((input) => [input.dataset.part, oneLine(input.value)]);
    return { ...JSON.parse(row.dataset.photo), ...Object.fromEntries(typed) };
  },
  group(field, element) {
    const parts = [...element.querySelector(".plan-fields").children].filter((child) => child.dataset.key);
    return Object.fromEntries(parts.map((child) => [child.dataset.key, READ[field.fields[child.dataset.key].type](field.fields[child.dataset.key], child)]));
  },
  list: (field, element) => [...element.querySelector("[data-items]").children].map((item) => READ[field.item.type](field.item, item)),
};

// Which parts the form shows: the ones the guide has, and lists that can be started.
const partsOf = (guide) => Object.entries(GUIDE_FIELDS).filter(([name, field]) => guide[name] !== undefined || (field.type === "list" && !field.fixed));

export function showGuide(page, slug, options) {
  const live = resolve("destinations")[slug];
  if (!live) return showGuides(page, options);
  const { waiting, versions } = page.data.guides;
  const edits = waiting[slug];
  const guide = { ...live, ...edits };
  pending.clear();
  const livePhotos = JSON.stringify(live);
  for (const [, file] of JSON.stringify(edits ?? {}).matchAll(/"file":"([^"]+)"/g)) if (!livePhotos.includes(`"${file}"`)) pending.add(file);

  page.showTab("guides", html`
    <h2 class="admin-title" tabindex="-1">Guide: ${live.name}</h2>
    <p class="account-hint">Open a part to change it. <a href="#guides">All guides</a> · <a href="${link(`destinations/${slug}/`)}">See the live guide</a>. Changes are public on GitHub while they wait for review.</p>
    ${edits ? html`
      <section class="portal-panel admin-wide" aria-labelledby="waiting-title">
        <h2 id="waiting-title">Waiting for review</h2>
        <p>These changes aren't on the site yet: ${Object.keys(edits).map((name) => titleOf(name).toLowerCase()).join(", ")}. ${REVIEW_STEPS}</p>
        <div class="account-actions">
          ${reviewLinks()}
          <button class="btn btn-small btn-ghost" type="button" data-action="drop">Drop these changes</button>
        </div>
      </section>` : ""}
    <form class="plan-form" data-form="guide" data-keep>
      ${partsOf(guide).map(([name, field]) => html`
        ${foldedPart(titleOf(name), nowIn(name, field, guide[name] ?? []), html`
          ${field.type === "photo" || field.item?.type === "photo" ? html`<p>Only use your own photos, because the site says they are.</p>` : ""}
          <div data-guide-part="${name}">${draw(field, guide[name] ?? [])}</div>`)}`)}
      <button class="btn" type="submit">Save guide</button>
    </form>
  `, options);

  const form = page.view.querySelector('[data-form="guide"]');
  openProblems(form);
  watchLists(page, form);
  watchPhotos(page, form, slug);

  const save = async (changes, message) => {
    try {
      await callAccount("/admin/guides/save", { guide: slug, version: versions[slug] ?? 0, edits: changes });
    } catch (error) {
      if (error.code === "changed") throw new Error(`${error.message} Copy what you typed, then reload the page.`);
      throw error;
    }
    await page.go(`#guide=${slug}`, message);
  };
  page.onSubmit("guide", async () => {
    const typed = [...form.querySelectorAll("[data-guide-part]")].map((element) => {
      const name = element.dataset.guidePart;
      return [name, tidyPart(GUIDE_FIELDS[name], READ[GUIDE_FIELDS[name].type](GUIDE_FIELDS[name], element))];
    });
    const changes = Object.fromEntries(typed.filter(([name, value]) => !samePart(name, value, live[name])));
    if (!edits && !Object.keys(changes).length) throw new Error("Nothing is different from the live guide yet.");
    await save(changes, "Guide saved. The changes to review will be on GitHub soon.");
  });
  page.onClick("drop", () => save({}, "Changes dropped."));
}

const TITLES = { summary: "Summary", intro: "Introduction", seasonNote: "About the seasons" };
const titleOf = (name) => TITLES[name] ?? GUIDE_FIELDS[name].label;

// The list an element is in, and the field it is made from.
function listOf(element) {
  const path = [];
  let holder = element.closest("[data-items]")?.parentElement ?? element.closest("[data-key], [data-guide-part]");
  for (let step = holder; step; step = step.parentElement.closest("[data-key], [data-guide-part]")) {
    path.unshift(step.dataset.guidePart ?? step.dataset.key);
    if (step.dataset.guidePart) break;
  }
  const field = path.slice(1).reduce((outer, name) => (outer.item ?? outer).fields[name], GUIDE_FIELDS[path[0]]);
  return { field, items: holder.querySelector("[data-items]") };
}

function watchLists(page, form) {
  form.addEventListener("click", ({ target }) => {
    const action = target.dataset.itemAction;
    if (!action && !target.matches("[data-add-item]")) return;
    page.unsaved = true;
    if (!action) {
      const { field, items } = listOf(target);
      items.insertAdjacentHTML("beforeend", String(listItem(field, EMPTY.group(field.item))));
      items.lastElementChild.querySelector("input, textarea").focus();
      return;
    }
    const row = target.closest(".plan-row");
    if (action === "up") {
      row.previousElementSibling?.before(row);
      target.focus();
      return;
    }
    // The keyboard's place would be lost with the button.
    row.closest("[data-items]").parentElement.querySelector("[data-add-item], [data-add-photo]").focus();
    row.remove();
  });
}

function watchPhotos(page, form, slug) {
  form.addEventListener("change", async ({ target }) => {
    const file = target.files?.[0];
    if (!file) return;
    page.unsaved = true;
    const button = form.querySelector(":scope > [type=submit]");
    button.disabled = target.disabled = true;
    page.say("Preparing the photo…");
    try {
      const { preview, ...photo } = await sendGuidePhoto(slug, file);
      pending.add(photo.file);
      let row = target.closest("[data-photo]");
      if (row) {
        // A new photo needs its own words, and the old crop doesn't fit it.
        const extra = row.querySelector("[data-part]:not([data-part=alt])")?.dataset.part;
        row.dataset.photo = JSON.stringify({ ...photo, alt: "", ...(extra && { [extra]: "" }) });
        for (const input of row.querySelectorAll("[data-part]")) input.value = "";
      } else {
        const { field, items } = listOf(target);
        items.insertAdjacentHTML("beforeend", String(listItem(field, { ...photo, alt: "", [field.item.extra]: "" })));
        row = items.lastElementChild.querySelector("[data-photo]");
      }
      row.querySelector("img").src = preview;
      row.querySelector("[data-part]").focus();
      page.say("The photo is ready. Say what it shows, and then save the guide.");
    } catch (error) {
      page.say(error.message);
    } finally {
      target.value = "";
      button.disabled = target.disabled = false;
    }
  });
}
