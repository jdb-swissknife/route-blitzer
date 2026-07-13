-- Part 1: Appointment Outcomes
-- Adds closed_won / lost as real closer outcomes (replacing "completed" as a closer action)
-- and supports rescheduled -> new appointment row linkage.

BEGIN;

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS outcome_notes TEXT,
  ADD COLUMN IF NOT EXISTS rescheduled_to_appointment_id INTEGER;

COMMIT;
