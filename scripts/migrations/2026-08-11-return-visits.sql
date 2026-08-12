-- Slice 7: preserve each return interaction as a distinct visit linked to
-- the appointment it completes. Historical rows remain NULL.
BEGIN;

ALTER TABLE home_visits
  ADD COLUMN IF NOT EXISTS appointment_id INTEGER;

CREATE INDEX IF NOT EXISTS home_visits_appointment_id_idx
  ON home_visits (appointment_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'home_visits_appointment_id_fkey'
  ) THEN
    ALTER TABLE home_visits
      ADD CONSTRAINT home_visits_appointment_id_fkey
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL;
  END IF;
END $$;

COMMIT;
