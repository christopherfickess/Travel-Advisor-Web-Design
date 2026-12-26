-- The admin page. There is one owner. The check on id makes a second one impossible.
CREATE TABLE site_owner (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  since INTEGER NOT NULL
);

-- An account that asked to become the owner. The token is only in the email to the site's inbox.
CREATE TABLE owner_claims (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Every contact form request, for the owner to work from. user_id is set when it
-- was sent while signed in. trip_requests holds the sender's own list, which they can clear.
CREATE TABLE inquiries (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  destination TEXT NOT NULL,
  dates TEXT NOT NULL,
  travellers TEXT NOT NULL,
  budget TEXT NOT NULL,
  pace TEXT NOT NULL,
  interests TEXT NOT NULL,
  call_time TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at INTEGER NOT NULL
);
CREATE INDEX inquiries_by_user ON inquiries (user_id);
CREATE INDEX inquiries_by_time ON inquiries (created_at);

-- Trips the owner plans. The client is the account in user_id, or without one
-- whoever has confirmed client_email. They only see a trip once it is shared.
-- plan is JSON (worker/admin/plan.js), and done lists the tasks the client ticked.
CREATE TABLE client_trips (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL,
  title TEXT NOT NULL,
  travellers TEXT NOT NULL,
  guide TEXT NOT NULL,
  start_date TEXT NOT NULL,
  plan TEXT NOT NULL,
  done TEXT NOT NULL DEFAULT '[]',
  shared INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
CREATE INDEX client_trips_by_user ON client_trips (user_id);
CREATE INDEX client_trips_by_email ON client_trips (lower(client_email));

CREATE TABLE trip_messages (
  id INTEGER PRIMARY KEY,
  trip_id INTEGER NOT NULL REFERENCES client_trips (id) ON DELETE CASCADE,
  from_advisor INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX trip_messages_by_trip ON trip_messages (trip_id);

-- What the owner changed on the public site, as one JSON object. Anything not in it keeps the wording in public/js/data.js.
CREATE TABLE site_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  value TEXT NOT NULL,
  version INTEGER NOT NULL
);
