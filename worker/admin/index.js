// The admin API, under /api/account/admin. account/index.js runs it, with the
// same checks on where a request comes from and how many there are.
import { json } from "../account/http.js";
import { messageAdvisor, showPlannedTrip, tickTask } from "./client.js";
import { accessState, askToClaim, claim, ownerOnly } from "./owner.js";
import { deleteInquiry, listInquiries, markInquiry } from "./requests.js";
import { readSettings, saveSettings } from "./settings.js";
import { createTrip, deleteTrip, listClientTrips, messageClient, shareTrip, showTrip, updateTrip } from "./trips.js";

// Says why the page is closed, or gives the owner everything on it.
async function overview(request, env) {
  const { state, name } = await accessState(request, env);
  if (state !== "ok") return json({ state, name });
  const [requests, trips, site] = await Promise.all([listInquiries(env), listClientTrips(env), readSettings(env)]);
  return json({ state, requests, trips, ...site });
}

const OWNER_ROUTES = {
  "GET /api/account/admin/trip": showTrip,
  "POST /api/account/admin/requests/mark": markInquiry,
  "POST /api/account/admin/requests/delete": deleteInquiry,
  "POST /api/account/admin/trips/create": createTrip,
  "POST /api/account/admin/trips/update": updateTrip,
  "POST /api/account/admin/trips/share": shareTrip,
  "POST /api/account/admin/trips/message": messageClient,
  "POST /api/account/admin/trips/delete": deleteTrip,
  "POST /api/account/admin/settings": saveSettings,
};
export const OWNER_PATHS = Object.keys(OWNER_ROUTES);

export const ADMIN_ROUTES = {
  "GET /api/account/admin": overview,
  "POST /api/account/admin/claim/ask": askToClaim,
  "POST /api/account/admin/claim": claim,
  ...Object.fromEntries(Object.entries(OWNER_ROUTES).map(([name, work]) => [name, ownerOnly(work)])),
  // For the client a trip was made for.
  "GET /api/account/planned": showPlannedTrip,
  "POST /api/account/planned/tick": tickTask,
  "POST /api/account/planned/message": messageAdvisor,
};
