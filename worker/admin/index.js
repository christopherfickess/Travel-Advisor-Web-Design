// The admin API, under /api/account/admin. account/index.js runs it, with the
// same checks on where a request comes from and how many there are.
import { ApiError, json } from "../account/http.js";
import { canReply, sendReply } from "../conversation/index.js";
import { adminOnly, findAdmin } from "./access.js";
import { latestActivity, listActivity, noteExport } from "./activity.js";
import { messageAdvisor, showPlannedTrip, tickTask } from "./client.js";
import { dropLooseNotes, saveNotes, showClient } from "./clients.js";
import { readGuides, saveGuide, saveGuidePhoto, showGuidePhoto } from "./guides.js";
import { addReminder, deleteReminder, listReminders, tickReminder } from "./reminders.js";
import { deleteInquiry, listInquiries, markInquiry } from "./requests.js";
import { deleteReply, deleteTemplate, listSaved, saveReply, saveTemplate } from "./saved.js";
import { readSettings, saveSettings } from "./settings.js";
import { copyTrip, createTrip, deleteTrip, listClientTrips, messageClient, shareTrip, showTrip, updateTrip } from "./trips.js";

// Everything the page starts with. An admin without a second step is told to turn it on.
async function overview(request, env) {
  const admin = await findAdmin(request, env);
  if (!admin) throw new ApiError(404, "Not found.");
  if (!admin.ready) return json({ state: "needs-two-steps" });
  const [requests, trips, site, saved, guides, reminders, latest] = await Promise.all([listInquiries(env), listClientTrips(env), readSettings(env), listSaved(env), readGuides(env), listReminders(env), latestActivity(env, 5)]);
  await dropLooseNotes(env);
  return json({ state: "ok", requests, trips, ...site, ...saved, guides, reminders, latest, canReply: canReply(env) });
}

// What each one does, and its name in the activity list if it changes something.
const PROTECTED_ROUTES = {
  "GET /api/account/admin/trip": [showTrip],
  "GET /api/account/admin/client": [showClient],
  "GET /api/account/admin/activity": [listActivity],
  "GET /api/account/admin/guides/photo": [showGuidePhoto],
  "POST /api/account/admin/requests/mark": [markInquiry, ({ status }) => `request-${status}`],
  "POST /api/account/admin/requests/reply": [sendReply, "request-replied"],
  "POST /api/account/admin/requests/delete": [deleteInquiry, "request-deleted"],
  "POST /api/account/admin/trips/create": [createTrip, "trip-created"],
  "POST /api/account/admin/trips/copy": [copyTrip, "trip-created"],
  "POST /api/account/admin/trips/update": [updateTrip, "trip-changed"],
  "POST /api/account/admin/trips/share": [shareTrip, ({ shared }) => (shared ? "trip-shared" : "trip-unshared")],
  "POST /api/account/admin/trips/message": [messageClient, "trip-message"],
  "POST /api/account/admin/trips/delete": [deleteTrip, "trip-deleted"],
  "POST /api/account/admin/clients/notes": [saveNotes, "notes-changed"],
  "POST /api/account/admin/reminders/add": [addReminder, "reminder-added"],
  "POST /api/account/admin/reminders/tick": [tickReminder, ({ done }) => (done ? "reminder-done" : "reminder-reopened")],
  "POST /api/account/admin/reminders/delete": [deleteReminder, "reminder-deleted"],
  "POST /api/account/admin/templates/save": [saveTemplate, "template-saved"],
  "POST /api/account/admin/templates/delete": [deleteTemplate, "template-deleted"],
  "POST /api/account/admin/replies/save": [saveReply, "reply-saved"],
  "POST /api/account/admin/replies/delete": [deleteReply, "reply-deleted"],
  "POST /api/account/admin/guides/save": [saveGuide, ({ edits }) => (Object.keys(edits ?? {}).length ? "guide-changed" : "guide-dropped")],
  "POST /api/account/admin/settings": [saveSettings, "settings-changed"],
  "POST /api/account/admin/exported": [noteExport, "list-downloaded"],
};
export const PROTECTED_PATHS = Object.keys(PROTECTED_ROUTES);

export const ADMIN_ROUTES = {
  "GET /api/account/admin": overview,
  ...Object.fromEntries(Object.entries(PROTECTED_ROUTES).map(([name, [work, action]]) => [name, adminOnly(work, action)])),
  // For the client a trip was made for.
  "GET /api/account/planned": showPlannedTrip,
  "POST /api/account/planned/tick": tickTask,
  "POST /api/account/planned/message": messageAdvisor,
};

export const ADMIN_UPLOADS = { "POST /api/account/admin/guides/photo": adminOnly(saveGuidePhoto) };
