-- Guides a person saved, with their own dates and notes. version goes up with
-- every edit, so an old copy on another device can't overwrite a newer one.
CREATE TABLE saved_trips (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  guide TEXT NOT NULL,
  dates TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, guide)
);

-- Contact form requests sent while signed in. The name, email address and
-- message are left out: those only go in the email.
CREATE TABLE trip_requests (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  destination TEXT NOT NULL,
  dates TEXT NOT NULL,
  travellers TEXT NOT NULL,
  budget TEXT NOT NULL,
  pace TEXT NOT NULL,
  interests TEXT NOT NULL,
  call_time TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX trip_requests_by_user ON trip_requests (user_id);
