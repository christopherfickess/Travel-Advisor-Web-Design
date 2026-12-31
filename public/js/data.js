// All of the template's content lives here (destination guides are in
// ./destinations.js). Edit these files to rebrand or change content; the
// components in ./components render whatever is here.

import { destinations, destinationOrder, regions } from "./destinations.js";
import { notes } from "./notes.js";
import { testimonials } from "./testimonials.js";
import { backdrops } from "./backdrops.js";
import { sampleTrip } from "./sample-trip.js";
import { travelInfo, essentials } from "./travel-info.js";
import { guideEdits } from "./guide-edits.js";
import { applyGuideEdits } from "./lib/guide-fields.js";

// Merge the extra guide sections (hurricane cautions, advisories, airlines,
// shopping) into each destination.
for (const [slug, info] of Object.entries(travelInfo)) Object.assign(destinations[slug], info);
// What was changed on the admin page comes last.
applyGuideEdits(destinations, guideEdits.guides);

// Figures for the strip under the hero are counted from the guides, so
// they stay true as destinations and photos are added.
export const countGuides = (order) => [
  { value: order.length, label: "destination guides" },
  { value: photoCount, label: "photos from our own trips" },
  { value: order.length, label: "sample day-by-day plans" },
  { value: new Set(order.map((slug) => destinations[slug].region)).size, label: "regions covered" },
];
const photoCount = Object.values(destinations).reduce(
  (n, d) => n + (d.scenes?.length || 0) + (d.gallery?.length || 0),
  0
);

// No real fee has been set, so these amounts are examples and the text says so.
// The owner can change the amounts on the admin page, but not the words around them.
export const exampleFees = { shortTrip: 150, longTrip: 300 };
export const planningFeeText = ({ shortTrip, longTrip }) =>
  `For example, $${shortTrip.toLocaleString("en-US")} for up to a week and $${longTrip.toLocaleString("en-US")} for a longer trip. You get the exact fee in writing after the call, and nothing is charged until you agree.`;

export const content = {
  site: {
    // Where the template is served from. Every internal link and image
    // path is built from this, so moving the site means changing one line.
    base: "/",
    name: "Gredin Travel Advisor",
    brand: "Gredin",
    tagline: "Travel Advisor",
    blurb: "Trips planned by a person who has been there.",
    nav: [
      { label: "Destinations", href: "destinations/" },
      { label: "How it works", href: "#how" },
      { label: "Sample trips", href: "#trips" },
      { label: "Client page", href: "sample-trip/" },
      { label: "What's included", href: "included/" },
      { label: "Questions", href: "questions/" },
      { label: "Field notes", href: "field-notes/" },
    ],
    account: { label: "Your account", href: "account/", signIn: "Sign in", signUp: "Sign up", signOut: "Sign out" },
    cta: { label: "Book a call", href: "contact/" },
    // The fixed bar at the bottom of phone screens. To offer calling or
    // texting, add { label: "Call", href: "tel:+15555550100" } and
    // { label: "Text", href: "sms:+15555550100" } here (a placeholder
    // number is not published).
    actionBar: [
      { label: "Destinations", href: "destinations/" },
      { label: "How it works", href: "#how" },
      { label: "Book a call", href: "contact/", primary: true },
    ],
    footnote: "A design template by Chris Fickess. The business is a placeholder; destination details were checked in November 2026.",
    links: [
      { label: "LinkedIn", href: "https://www.linkedin.com/in/christopher-fickess-223a17182/", external: true },
      { label: "GitHub", href: "https://github.com/christopherfickess", external: true },
      { label: "Travel essentials", href: "packing/" },
      { label: "Your account", href: "account/" },
      { label: "Privacy", href: "privacy/" },
      { label: "Security", href: "security/" },
      { label: "More projects", href: "https://fickess.starlight-dogfood.me/projects/", external: true },
    ],
  },

  // The top of the home page. The build writes it into index.html.
  home: {
    headline: "Trips planned by a person who has been there.",
    intro: "Tell us where you want to go and how you like to travel. You get a day-by-day plan, every booking handled, and someone to message when a flight gets cancelled.",
  },

  // Shown instead of the contact form while the owner isn't taking new trips.
  bookingClosedMessage: "We aren't taking new trips right now. Please check back soon.",

  itinerary: {
    title: "London and Paris in 8 days",
    label: "A sample plan",
    footnote: "Every trip starts as a draft like this. You change it until it fits.",
    stops: [
      { days: "Days 1–4", place: "London", note: "Museums, Borough Market, a West End show" },
      { days: "Day 5", place: "Eurostar", note: "St Pancras to Gare du Nord in 2 hours 20 minutes" },
      { days: "Days 6–7", place: "Paris", note: "Louvre, Le Marais, an evening on the Seine" },
      { days: "Day 8", place: "Fly home", note: "Out of Charles de Gaulle" },
    ],
  },

  steps: [
    { title: "Start with a call", text: "Thirty minutes on where, when, budget, and pace: how early you like to start and how much you want to see." },
    { title: "Draft itinerary", text: "Within a week you get a day-by-day plan with stays, travel times, and reservations to make. Revise it as often as you need." },
    { title: "Bookings", text: "Flights, hotels, transfers, and tours get booked and confirmed, with every confirmation on your own trip page." },
    { title: "While you're away", text: "One contact for delays, changes, and where to eat tonight. You message, your advisor sorts it out." },
  ],

  proof: countGuides(destinationOrder),

  // The four guides under Destinations on the home page. They differ from the
  // sample trips below, so the page shows each place once.
  homeDestinations: ["london", "barcelona", "curacao", "san-diego"],

  // Guides shown as sample trips on the home page.
  featuredTrips: ["paris", "new-york", "antigua"],

  // About the business. Gredin is a business name, not a person. Only say
  // what is true: add an advisor's name, story or portrait once there is one.
  about: {
    title: "Planned from experience",
    text: [
      "Every place on this site is one we have been to. The photos in the guides are from our own visits, and fares, tickets, and entry rules were last checked in November 2026.",
      "You work with one advisor from the first call to the flight home, so nobody has to be told your plans twice.",
    ],
    link: { label: "See the guides", href: "destinations/" },
    photos: [
      { slug: "antigua", caption: "Sunset in Antigua", file: "img/antigua/antigua-sunset-bay", width: 1600, height: 646, alt: "The sun setting over a bay in Antigua, with a sailing boat at anchor", position: "50% 50%" },
      { slug: "paris", caption: "Notre-Dame at night", file: "img/paris/paris-notre-dame-night", width: 1600, height: 1200, alt: "The towers of Notre-Dame lit up at night", position: "50% 50%" },
      { slug: "new-york", caption: "Central Park in the fall", file: "img/new-york/nyc-central-park", width: 1600, height: 844, alt: "Autumn trees around a pond in Central Park", position: "50% 50%" },
    ],
  },

  // What the client pays. No real fee has been set, so the amounts are
  // examples, and feesNote says so on the page. Change both together.
  feesNote: "Example prices. Gredin is a sample business, and no real fees have been set.",
  fees: [
    { term: "The planning call", text: "Free, about thirty minutes, and you can stop there." },
    { term: "The planning", text: planningFeeText(exampleFees) },
    { term: "The trip itself", text: "Paid directly to the airlines, hotels, and tour companies, so you see every price." },
  ],

  // The questions people hesitate over. How the service works is in steps
  // and the cost in fees above, so they aren't repeated here.
  faq: [
    { q: "Who holds my money?", a: "The airlines, hotels, and tour companies do. You pay them directly by card, so the bookings are in your name and your card's protections apply." },
    { q: "What if I have to cancel?", a: "Each booking follows its own provider's rules. Your plan shows the last day to cancel each one for free, and your advisor handles the cancellations for you." },
    { q: "Do I need travel insurance?", a: "It is worth having for any trip with prepaid bookings, and more so for the Caribbean in hurricane season. Buy it soon after your first booking, because some cover depends on how early you buy." },
    { q: "Can you plan somewhere without a guide here?", a: "Ask on the call. If we don't know a place well enough to plan it properly, we'll say so." },
    { q: "What happens to the details I send?", a: "They come to us and are used only to plan your trip. The privacy page says exactly what is collected.", link: { label: "Read the privacy page", href: "privacy/" } },
  ],

  privacy: [
    { term: "What the form collects", text: "Your name, your email address, and whatever you choose to tell us about the trip." },
    { term: "Where it goes", text: "The form sends one email to our inbox, and the website keeps a copy of everything you sent, so we can plan from it. Only the people who run the site can open that copy. If we answer from the website, it keeps the emails between us with your request, and deletes them together. Files you attach only go to our inbox. All of it is deleted after 12 months, or sooner if you ask. If you are signed in, your account also lists the trip details, and you can read our answers there and write back. The email stays in the inbox until it is deleted." },
    { term: "Trips we plan for you", text: "If we plan a trip, the website keeps your name and email address with the plan, the bookings and their confirmation codes, what you ticked off, and the messages between us. Only you and the people who run the site can open it. You see it in your account if you asked for the trip while signed in, or once you confirm the email address you gave us. We may keep our own notes about planning your trips. Those are deleted with your last request and trip, or with your account. A reminder we write ourselves about your trip is deleted with the trip, and any other one 30 days after we finish it. A list of what we changed on the website is kept for 12 months, without your details. Please keep passport and card numbers out of the messages." },
    { term: "What it is used for", text: "Answering you and planning your trip. It is not sold, and it is not used for a mailing list." },
    { term: "Demo accounts", text: "An account is for trying the site out, and it asks for a username and an email address. Your full name, phone number, home city and preferred airport are optional. We only email you to confirm the address, to reset your password, to warn you about sign-ins and changes to your account, and to tell you when there is news about a trip we plan for you. Please never enter passport or card numbers. The account also holds a scrambled copy of your password that can't be turned back, the public half of each passkey, a small profile photo if you add one, scrambled copies of your backup codes, the secret for your authenticator app if you turn one on, the browser and time of each sign-in, and the trips and requests you save. The people who run the site can see the username that goes with a request or a trip, but not your other account details. Your fingerprint or face stays on your device and is never sent to us. Creating an account runs Cloudflare's Turnstile, which looks at your browser to tell people from bots. To stop abuse we also keep a scrambled copy of your network address for about a day." },
    { term: "Cookies and tracking", text: "Signing in sets a cookie that keeps you signed in for up to 30 days, and one that recognises this browser for up to a year, so we can warn you when a new one signs in. A third lasts a few minutes while your sign-in is checked. Your browser also remembers that you are signed in, to show your photo at the top of the page. Without an account, this site's own pages set no cookies. There are no ads or tracking scripts." },
    { term: "Who runs the website", text: "Cloudflare hosts the site, stores the demo accounts, and delivers the form's email. Like any host, it handles technical details such as your IP address to serve pages and block abuse, and it may set a security cookie. It also receives your answers to our emails. Resend delivers the emails about accounts and our answers to your requests, so it handles those emails and the address they go to." },
    { term: "Seeing or deleting your details", text: "For an account, the security settings have a button to download your data and one to delete the account at once, together with the trips we planned for you and the requests you sent while signed in. For the contact form, send a message through the contact form from the same email address, and ask for a copy or for your messages to be deleted." },
  ],

  sampleTrip,
  backdrops,
  notes,
  testimonials,
  essentials,

  regions,
  destinations,
  destinationOrder,

  included: [
    { term: "Flights", text: "Routes and fares compared, seats picked, and connections with enough time to make them." },
    { term: "Stays", text: "Hotels near what you came to see, checked for noise, location, and late check-in." },
    { term: "On-trip support", text: "Rebooking when plans fall through, plus local picks from someone who has made the trip." },
  ],
};
