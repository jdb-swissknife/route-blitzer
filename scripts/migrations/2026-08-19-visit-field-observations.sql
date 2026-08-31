-- S38: preserve useful field observations without treating them as final qualification.
BEGIN;

ALTER TABLE home_visits
  ADD COLUMN IF NOT EXISTS door_contact_observation text,
  ADD COLUMN IF NOT EXISTS solar_pitch_status text;

ALTER TABLE homes
  ADD COLUMN IF NOT EXISTS door_contact_observation text,
  ADD COLUMN IF NOT EXISTS solar_pitch_status text;

COMMIT;
