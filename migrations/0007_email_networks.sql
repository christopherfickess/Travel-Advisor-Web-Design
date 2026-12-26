-- Which network asked for an email, as a hash, so one visitor can't use up the day's emails.
ALTER TABLE email_sends ADD COLUMN network_hash TEXT NOT NULL DEFAULT '';
