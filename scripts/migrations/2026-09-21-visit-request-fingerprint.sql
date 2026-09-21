-- Source-only migration. Apply only in an explicitly approved deployment.
-- Do not backfill: original GPS, optional timestamps and handoff intent cannot
-- be recovered reliably from mutable home/appointment state.
ALTER TABLE home_visits ADD COLUMN IF NOT EXISTS request_fingerprint text;
