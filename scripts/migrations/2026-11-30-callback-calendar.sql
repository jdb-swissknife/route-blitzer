-- Additive only. No existing rows classified/backfilled without approval.
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS calendar_kind text;
ALTER TABLE deal_participants ADD COLUMN IF NOT EXISTS credit_percent integer;
CREATE INDEX IF NOT EXISTS appointments_calendar_kind_idx ON appointments(calendar_kind);
