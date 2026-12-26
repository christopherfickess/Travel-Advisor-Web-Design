-- An address counts as confirmed once its owner typed the PIN sent to it. Only
-- then can it sign in or reset a password, so only one account can have it.
ALTER TABLE profiles ADD COLUMN confirmed_at INTEGER;
CREATE UNIQUE INDEX profiles_by_confirmed_email ON profiles (lower(email)) WHERE confirmed_at IS NOT NULL;

-- The PIN waiting to be typed. A new one replaces it. The hash hides it from a
-- glance only, but it is short-lived and useless without the account's session.
CREATE TABLE email_pins (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

-- Links to choose a new password. The token itself is only in the email.
CREATE TABLE reset_links (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX reset_links_by_user ON reset_links (user_id);

-- The emails of the last day, to stay inside the free plan and not flood anyone.
CREATE TABLE email_sends (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  address_hash TEXT NOT NULL,
  sent_at INTEGER NOT NULL
);
CREATE INDEX email_sends_by_time ON email_sends (sent_at);

-- Browsers that signed in before, to notice a new one.
CREATE TABLE known_devices (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_hash TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_hash)
);
