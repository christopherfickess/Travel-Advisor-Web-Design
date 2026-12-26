-- The email address, and the details a person chose to add. Accounts made before
-- this have no row until they add an email. Nobody has proved that an address is
-- theirs, so it can't sign in or reset a password, and two accounts may have the same one.
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  airport TEXT NOT NULL DEFAULT ''
);
