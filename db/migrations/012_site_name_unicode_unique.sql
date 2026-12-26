-- 007 relies on lower(name), which leaves accented capitals unchanged when the database LC_CTYPE is C, so
-- "Édifice Alpha" and "édifice alpha" could both be saved. This ICU index folds case whatever the locale.
-- Additive: 007 and its index stay as they are. It fails, and changes nothing, if such duplicates already exist.
CREATE UNIQUE INDEX IF NOT EXISTS gs_sites_unique_name_unicode ON gs_sites(tenant_id, lower(name COLLATE "und-x-icu"));
