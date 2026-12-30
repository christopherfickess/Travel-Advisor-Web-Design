// Entry point: hand the content to the components, then register them.
// Registering upgrades every matching tag already in the page, on any
// page of the template (home, destinations index, each guide).
import { setStore } from "./core.js";
import { content } from "./data.js";
import { SiteHeader } from "./components/site-header.js";
import { SiteFooter } from "./components/site-footer.js";
import { ItineraryCard } from "./components/itinerary-card.js";
import { StepList } from "./components/step-list.js";
import { DefinitionList, IncludedList, PlaceList, FactList } from "./components/definition-list.js";
import { SeasonChart } from "./components/season-chart.js";
import { DestinationCard, DestinationGrid, DestinationPicks } from "./components/destination-card.js";
import { GuidePage } from "./components/guide-page.js";
import { PhotoHero } from "./components/photo-hero.js";
import { DayTrips } from "./components/day-trips.js";
import { PhotoGallery } from "./components/photo-gallery.js";
import { ProofStrip, DestinationPills, Faq, FeaturedTrips, About, FeesNote } from "./components/home-extras.js";
import { MonthPicker, Testimonials, NoteList, NotePage, Essentials } from "./components/explore.js";
import { ClientPortal, PortalPreview } from "./components/client-portal.js";
import { SaveTrip } from "./components/save-trip.js";
import { ContactForm } from "./components/contact-form.js";
import { Lightbox } from "./lib/lightbox.js";
import { loadSiteSettings } from "./lib/site-settings.js";

setStore(content);

[
  SiteHeader,
  SiteFooter,
  ItineraryCard,
  StepList,
  DefinitionList,
  IncludedList,
  PlaceList,
  FactList,
  SeasonChart,
  DestinationCard,
  DestinationGrid,
  DestinationPicks,
  GuidePage,
  PhotoHero,
  DayTrips,
  PhotoGallery,
  ProofStrip,
  DestinationPills,
  Faq,
  FeaturedTrips,
  About,
  FeesNote,
  MonthPicker,
  Testimonials,
  NoteList,
  NotePage,
  Essentials,
  ClientPortal,
  PortalPreview,
  SaveTrip,
].forEach((C) => C.define());

ContactForm.attach()?.prefillFromQuery().prepareCallTime();
Lightbox.attach();
loadSiteSettings(content);

// Only the account pages need these, so other pages don't download them.
if (document.querySelector("gta-account")) import("./components/account-page.js").then(({ AccountPage }) => AccountPage.define());
if (document.querySelector("gta-security")) import("./components/security-settings.js").then(({ SecuritySettings }) => SecuritySettings.define());
if (document.querySelector("gta-trip")) import("./components/trip-page.js").then(({ TripPage }) => TripPage.define());
if (document.querySelector("gta-admin")) import("./components/admin-page.js").then(({ AdminPage }) => AdminPage.define());
