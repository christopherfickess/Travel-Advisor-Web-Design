-- Authenticator app codes, which are optional. The secret has to be readable to
-- check a code, but it is only ever asked for after a passkey, so it can't be
-- used to sign in by itself. confirmed_at is empty until the first right code.
-- last_step is the 30-second step of the last code used, so no code works twice.
CREATE TABLE authenticators (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  secret TEXT NOT NULL,
  confirmed_at INTEGER,
  last_step INTEGER NOT NULL DEFAULT 0
);

-- How many codes were tried for one sign-in.
ALTER TABLE challenges ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
