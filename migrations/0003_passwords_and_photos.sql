-- Names become usernames, which people type to sign in with a password, so two
-- accounts can't share one. Accounts made before this keep their name, and get
-- a few letters added if an older account already has it.
UPDATE users SET name = name || '-' || substr(id, 1, 4)
  WHERE EXISTS (SELECT 1 FROM users AS older WHERE lower(older.name) = lower(users.name) AND older.rowid < users.rowid);
CREATE UNIQUE INDEX users_by_name ON users (lower(name));

-- hash holds the method, its settings, the salt and the result (worker/account/hasher.js).
CREATE TABLE passwords (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  hash TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);

-- Password tries for one username, whether or not it exists.
CREATE TABLE password_tries (
  username TEXT PRIMARY KEY,
  tries INTEGER NOT NULL,
  started_at INTEGER NOT NULL
);

CREATE TABLE photos (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  type TEXT NOT NULL,
  data BLOB NOT NULL
);
