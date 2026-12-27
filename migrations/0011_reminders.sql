-- Things the admins want to remember, shared between them. day may be empty.
-- One about a trip goes when the trip does.
CREATE TABLE reminders (
  id INTEGER PRIMARY KEY,
  text TEXT NOT NULL,
  day TEXT NOT NULL,
  trip_id INTEGER REFERENCES client_trips (id) ON DELETE CASCADE,
  done_at INTEGER
);
CREATE INDEX reminders_by_trip ON reminders (trip_id);
