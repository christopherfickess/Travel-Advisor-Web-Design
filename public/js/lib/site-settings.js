// What the owner changed on the admin page. The published pages hold the standard
// wording from data.js, and only the parts that were changed are drawn again.
import { countGuides, exampleFees, planningFeeText } from "../data.js";

// The standard value of everything the owner can change. The admin page shows
// these, and the server only stores what is different.
export function standardSettings(content) {
  return {
    notice: "",
    bookingClosed: false,
    closedMessage: content.bookingClosedMessage,
    headline: content.home.headline,
    intro: content.home.intro,
    aboutTitle: content.about.title,
    aboutText: content.about.text.join("\n\n"),
    included: content.included.map((item) => item.text),
    faq: content.faq.map(({ q, a }) => ({ q, a })),
    shortTripFee: exampleFees.shortTrip,
    longTripFee: exampleFees.longTrip,
    hiddenGuides: [],
    featuredGuides: [...content.featuredTrips],
  };
}

// Draws every component again that shows one of these parts of the content.
function redraw(...paths) {
  for (const path of paths) document.querySelectorAll(`[data-from="${path}"]`).forEach((element) => element.update?.());
}

function insertText(where, position, className, text) {
  const line = document.createElement("p");
  line.className = className;
  line.textContent = text;
  where?.insertAdjacentElement(position, line);
}

export function applySiteSettings(content, changes) {
  const has = (...names) => names.some((name) => changes[name] !== undefined);
  const settings = { ...standardSettings(content), ...changes };

  for (const name of ["headline", "intro"]) {
    const element = has(name) && document.querySelector(`[data-setting="${name}"]`);
    if (element) element.textContent = settings[name];
  }
  if (settings.notice) insertText(document.querySelector("gta-header"), "afterend", "site-notice", settings.notice);
  if (settings.bookingClosed) {
    const form = document.querySelector("form.contact-form");
    if (form) form.hidden = true;
    insertText(form, "afterend", "contact-closed", settings.closedMessage);
  }
  if (has("aboutTitle", "aboutText")) {
    Object.assign(content.about, { title: settings.aboutTitle, text: settings.aboutText.split(/\n\s*\n/) });
    redraw("about");
  }
  if (has("included")) {
    content.included.forEach((item, index) => (item.text = settings.included[index] ?? item.text));
    redraw("included");
  }
  if (has("faq")) {
    // A question that kept its words keeps its link too.
    content.faq = settings.faq.map((item) => ({ ...item, link: content.faq.find(({ q }) => q === item.q)?.link }));
    redraw("faq");
  }
  if (has("shortTripFee", "longTripFee")) {
    content.fees.find(({ term }) => term === "The planning").text = planningFeeText({ shortTrip: settings.shortTripFee, longTrip: settings.longTripFee });
    redraw("fees");
  }
  if (has("hiddenGuides", "featuredGuides")) {
    const shown = (slug) => content.destinations[slug] && !settings.hiddenGuides.includes(slug);
    content.destinationOrder = content.destinationOrder.filter(shown);
    content.featuredTrips = settings.featuredGuides.filter(shown);
    content.proof = countGuides(content.destinationOrder);
    redraw("destinationOrder", "featuredTrips", "proof");
    document.querySelector("gta-footer")?.update();
    document.querySelector("gta-guide")?.updateStops();
  }
}

// window.siteChanges comes from /api/site.js in the page's head. Without it, the
// standard wording stays. The admin page doesn't load it, because it needs that wording.
export function loadSiteSettings(content) {
  if (window.siteChanges) applySiteSettings(content, window.siteChanges);
  delete document.documentElement.dataset.changing;
}
