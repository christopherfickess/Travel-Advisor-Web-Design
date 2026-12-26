// The admin API, under /api/account/admin. account/index.js runs it, with the
// same checks on where a request comes from and how many there are.
import { ApiError, json } from "../account/http.js";
import { accessState, adminOnly } from "./access.js";
import { messageAdvisor, showPlannedTrip, tickTask } from "./client.js";
import { deleteInquiry, listInquiries, markInquiry } from "./requests.js";
import { readSettings, saveSettings } from "./settings.js";
import { createTrip, deleteTrip, listClientTrips, messageClient, shareTrip, showTrip, updateTrip } from "./trips.js";

// Everything on the page. An admin without a second step is told to turn it on.
async function overview(request, env) {
  const state = await accessState(request, env);
  if (!state) throw new ApiError(404, "Not found.");
  if (state !== "ok") return json({ state });
  const [requests, trips, site] = await Promise.all([listInquiries(env), listClientTrips(env), readSettings(env)]);
  return json({ state, requests, trips, ...site });
}

const PROTECTED_ROUTES = {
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
export const PROTECTED_PATHS = Object.keys(PROTECTED_ROUTES);

export const ADMIN_ROUTES = {
  "GET /api/account/admin": overview,
  ...Object.fromEntries(Object.entries(PROTECTED_ROUTES).map(([name, work]) => [name, adminOnly(work)])),
  // For the client a trip was made for.
  "GET /api/account/planned": showPlannedTrip,
  "POST /api/account/planned/tick": tickTask,
  "POST /api/account/planned/message": messageAdvisor,
};
