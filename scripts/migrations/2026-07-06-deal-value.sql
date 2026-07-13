-- Part 5: Revenue & Deal Tracking
-- Adds deal_value_cents to appointments (set at close) and job_stages
-- (final install value after change orders). bigint to safely hold large
-- dollar values in cents; NOT NULL DEFAULT 0 so downstream aggregation
-- never has to coalesce nulls.

BEGIN;

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS deal_value_cents bigint NOT NULL DEFAULT 0;

ALTER TABLE job_stages
  ADD COLUMN IF NOT EXISTS deal_value_cents bigint NOT NULL DEFAULT 0;

COMMIT;
