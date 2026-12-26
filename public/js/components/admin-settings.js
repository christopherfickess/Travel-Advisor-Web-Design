// The admin page's site settings. Everything starts from the standard wording in
// data.js, and only what is different from it is sent. The first panel works at
// once. The rest goes to GitHub as a pull request (worker/admin/settings.js).
import { html, resolve } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { lines } from "../lib/trip-plan.js";
import { standardSettings } from "../lib/site-settings.js";

const PULL_REQUESTS = "https://github.com/christopherfickess/Travel-Advisor-Web-Design/pulls";
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
let rows = 0;

function questionRow({ q, a }) {
  const row = ++rows;
  return html`
    <li class="plan-row" data-question>
      <label class="field"><span>Question</span><input name="question-${row}" data-part="q" value="${q}" required maxlength="200" autocomplete="off" /></label>
      <label class="field"><span>Answer</span><textarea name="answer-${row}" data-part="a" rows="3" required maxlength="1000">${a}</textarea></label>
      <button class="btn btn-small btn-ghost" type="button" data-remove>Remove question</button>
    </li>`;
}

// Everything on the form, with an empty field meaning the standard wording.
function typedSettings(form, standard, featuredBefore) {
  const fields = form.elements;
  const checked = (name) => [...form.querySelectorAll(`[name="${name}"]:checked`)].map((box) => box.value);
  const allGuides = [...form.querySelectorAll('[name="shown"]')].map((box) => box.value);
  const shown = checked("shown");
  return {
    notice: fields.notice.value.trim(),
    bookingClosed: fields.bookingClosed.checked,
    closedMessage: fields.closedMessage.value.trim() || standard.closedMessage,
    headline: fields.headline.value.trim() || standard.headline,
    intro: fields.intro.value.trim() || standard.intro,
    aboutTitle: fields.aboutTitle.value.trim() || standard.aboutTitle,
    aboutText: fields.aboutText.value.split(/\n\s*\n/).map((text) => lines(text).join(" ")).filter(Boolean).join("\n\n") || standard.aboutText,
    included: standard.included.map((text, index) => fields[`included-${index}`].value.trim() || text),
    faq: [...form.querySelectorAll("[data-question]")].map((row) => ({ q: row.querySelector('[data-part="q"]').value.trim(), a: row.querySelector('[data-part="a"]').value.trim() })),
    shortTripFee: fields.shortTripFee.value ? Number(fields.shortTripFee.value) : standard.shortTripFee,
    longTripFee: fields.longTripFee.value ? Number(fields.longTripFee.value) : standard.longTripFee,
    hiddenGuides: allGuides.filter((slug) => !shown.includes(slug)),
    // The ones that were there keep their order, and new ones go last.
    featuredGuides: [...new Set([...featuredBefore, ...checked("featured")])].filter((slug) => checked("featured").includes(slug)),
  };
}

export function showSettings(page, options) {
  const content = Object.fromEntries(["home", "bookingClosedMessage", "about", "included", "faq", "featuredTrips"].map((name) => [name, resolve(name)]));
  const standard = standardSettings(content);
  const { settings: saved, version, published } = page.data;
  const now = { ...standard, ...saved };
  const places = resolve("destinations");
  const order = resolve("destinationOrder");
  const guideBoxes = (name, isChecked) => html`<div class="admin-boxes">${order.map((slug) => html`<label class="account-check"><input type="checkbox" name="${name}" value="${slug}"${isChecked(slug) ? html` checked` : ""} /><span>${places[slug].name}</span></label>`)}</div>`;

  page.showTab("settings", html`
    <h2 class="admin-title" tabindex="-1">Site settings</h2>
    <p class="account-hint">Empty a field to go back to the standard wording.</p>
    ${published ? html`
      <section class="portal-panel" aria-labelledby="waiting-title">
        <h2 id="waiting-title">Waiting for review</h2>
        <p>Your last changes aren't on the site yet. They become a pull request on GitHub, usually within half an hour, and go live about five minutes after it is merged.</p>
        <div class="account-actions">
          <a class="btn btn-small" href="${PULL_REQUESTS}" target="_blank" rel="noopener">Open GitHub</a>
          <button class="btn btn-small btn-ghost" type="button" data-discard>Drop these changes</button>
        </div>
      </section>` : ""}
    <form class="plan-form" data-form="settings" data-keep>
      <section class="portal-panel" aria-labelledby="open-title">
        <h2 id="open-title">New trips and notice</h2>
        <p>These work without a review. Visitors see them within five minutes.</p>
        <div class="plan-fields">
          <label class="account-check"><input type="checkbox" name="bookingClosed"${now.bookingClosed ? html` checked` : ""} /><span>Stop taking new trips for now</span></label>
          <label class="field"><span>Message shown instead of the contact form</span><input name="closedMessage" value="${now.closedMessage}" maxlength="300" autocomplete="off" /></label>
          <label class="field"><span>Notice at the top of every page (optional)</span><input name="notice" value="${now.notice}" maxlength="200" autocomplete="off" placeholder="Our office is closed from January 1 to 5." /></label>
        </div>
      </section>
      <p class="account-hint">Everything below is reviewed on GitHub before visitors see it. That page is public, so don't write anything private here.</p>
      <section class="portal-panel" aria-labelledby="fees-title">
        <h2 id="fees-title">Example fees</h2>
        <p>The site always says that these are examples and no real fees have been set.</p>
        <div class="field-row">
          <label class="field"><span>Up to a week, in dollars</span><input type="number" name="shortTripFee" value="${now.shortTripFee}" min="0" max="100000" step="1" title="Enter a whole number of dollars, up to 100,000." /></label>
          <label class="field"><span>A longer trip, in dollars</span><input type="number" name="longTripFee" value="${now.longTripFee}" min="0" max="100000" step="1" title="Enter a whole number of dollars, up to 100,000." /></label>
        </div>
      </section>
      <section class="portal-panel" aria-labelledby="guides-title">
        <h2 id="guides-title">Destinations</h2>
        <div class="plan-fields">
          <fieldset class="account-optional"><legend>Show in the lists</legend>${guideBoxes("shown", (slug) => !now.hiddenGuides.includes(slug))}</fieldset>
          <p class="account-hint">A guide you hide leaves every list. Its page still opens for someone who has the link.</p>
          <fieldset class="account-optional"><legend>Sample trips on the home page, up to six</legend>${guideBoxes("featured", (slug) => now.featuredGuides.includes(slug))}</fieldset>
        </div>
      </section>
      <section class="portal-panel" aria-labelledby="wording-title">
        <h2 id="wording-title">Wording</h2>
        <div class="plan-fields">
          <label class="field"><span>Home page headline</span><input name="headline" value="${now.headline}" maxlength="100" autocomplete="off" /></label>
          <label class="field"><span>Home page introduction</span><textarea name="intro" rows="3" maxlength="400">${now.intro}</textarea></label>
          <label class="field"><span>About: heading</span><input name="aboutTitle" value="${now.aboutTitle}" maxlength="100" autocomplete="off" /></label>
          <label class="field"><span>About: text, with an empty line between paragraphs</span><textarea name="aboutText" rows="7" maxlength="1500">${now.aboutText}</textarea></label>
          ${content.included.map((item, index) => html`<label class="field"><span>What's included: ${item.term}</span><textarea name="included-${index}" rows="2" maxlength="300">${now.included[index] ?? item.text}</textarea></label>`)}
        </div>
      </section>
      <section class="portal-panel" aria-labelledby="faq-title">
        <h2 id="faq-title">Questions and answers</h2>
        <ul class="plan-rows" data-questions>${now.faq.map(questionRow)}</ul>
        <button class="btn btn-small btn-ghost" type="button" data-add-question>Add a question</button>
      </section>
      <button class="btn" type="submit">Save settings</button>
    </form>
  `, options);

  const form = page.view.querySelector('[data-form="settings"]');
  const list = form.querySelector("[data-questions]");
  const add = form.querySelector("[data-add-question]");
  add.addEventListener("click", () => {
    list.insertAdjacentHTML("beforeend", String(questionRow({ q: "", a: "" })));
    list.lastElementChild.querySelector("input").focus();
    page.unsaved = true;
  });
  list.addEventListener("click", ({ target }) => {
    if (!target.closest("[data-remove]")) return;
    add.focus();
    target.closest("[data-question]").remove();
    page.unsaved = true;
  });

  page.onSubmit("settings", async () => {
    const typed = typedSettings(form, standard, now.featuredGuides);
    if (typed.hiddenGuides.length === order.length) throw new Error("Show at least one destination.");
    if (typed.featuredGuides.length > 6) throw new Error("Pick up to six sample trips for the home page.");
    const changes = Object.fromEntries(Object.entries(typed).filter(([name, value]) => !same(value, standard[name])));
    await save(changes);
  });
  page.view.querySelector("[data-discard]")?.addEventListener("click", async ({ target }) => {
    target.disabled = true;
    // Only what waits goes back. The parts that work at once stay as they are.
    const { notice, bookingClosed, closedMessage } = saved;
    await save({ notice, bookingClosed, closedMessage, ...published }, "Changes dropped.").catch((error) => page.say(error.message));
    target.disabled = false;
  });

  async function save(settings, done) {
    let after;
    try {
      after = await callAccount("/admin/settings", { version, settings });
    } catch (error) {
      if (error.code === "changed") throw new Error(`${error.message} Copy what you typed, then reload the page.`);
      throw error;
    }
    // So the admin sees the change on their next page, not the copy this browser kept.
    await fetch("/api/site.js", { cache: "reload" }).catch(() => {});
    await page.go("#settings", done ?? (after.published ? "Settings saved. The changes to review will be on GitHub soon." : "Settings saved."));
  }
}
