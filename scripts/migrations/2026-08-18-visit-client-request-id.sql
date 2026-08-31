-- S33: make mobile visit retries idempotent without changing historical rows.
BEGIN;

ALTER TABLE home_visits
  ADD COLUMN IF NOT EXISTS client_request_id text;

CREATE UNIQUE INDEX IF NOT EXISTS home_visits_client_request_uq
  ON home_visits (client_request_id)
  WHERE client_request_id IS NOT NULL;

COMMIT;
