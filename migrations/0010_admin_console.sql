-- What admins did, for the activity list. It holds no names: who and what are looked up when it is shown.
CREATE TABLE admin_activity (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- An admin's own notes about a client, by email address in lower case.
CREATE TABLE client_notes (
  email TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

-- Plans to start a trip from. plan is JSON (worker/admin/plan.js), without dates or codes.
CREATE TABLE trip_templates (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  guide TEXT NOT NULL,
  plan TEXT NOT NULL
);

CREATE TABLE saved_replies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  text TEXT NOT NULL
);

-- Edits to the destination guides, until they are reviewed on GitHub (tools/review-pr.mjs).
-- value is JSON with the parts that differ from the live guide. change counts all guides together.
CREATE TABLE guide_edits (
  guide TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  version INTEGER NOT NULL,
  change INTEGER NOT NULL
);

-- New photos for the guides, as base64 WebP, until they are in the repository.
CREATE TABLE guide_photos (
  file TEXT NOT NULL,
  size INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (file, size)
);
