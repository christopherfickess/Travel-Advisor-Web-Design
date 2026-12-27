-- Counts the changes that have to be reviewed on GitHub before they reach the site
-- (tools/settings-pr.mjs). public/site-settings.json holds the number of the last one that was merged.
ALTER TABLE site_settings ADD COLUMN change INTEGER NOT NULL DEFAULT 1;
