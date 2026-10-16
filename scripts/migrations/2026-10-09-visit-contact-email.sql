-- Optional homeowner-provided contact, scoped to an authorized individual visit.
-- Additive and repeatable; existing rows remain NULL. No home/map broadcasts,
-- consent inference, historical backfill or permission changes.
BEGIN;
ALTER TABLE home_visits ADD COLUMN IF NOT EXISTS contact_email text;
COMMIT;
