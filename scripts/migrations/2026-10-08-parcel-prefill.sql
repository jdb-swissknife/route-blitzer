-- Additive parcel-prefill pilot migration. Run as schema owner, never app role.
-- No backfill, no bulk parcel fetch, no update/delete of existing visits/homes.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE home_visits ADD COLUMN IF NOT EXISTS parcel_prefill jsonb;
ALTER TABLE home_visits ADD COLUMN IF NOT EXISTS no_advertising_mail boolean NOT NULL DEFAULT false;
ALTER TABLE homes ADD COLUMN IF NOT EXISTS parcel_identity text;
CREATE UNIQUE INDEX IF NOT EXISTS homes_pilot_parcel_identity_uq ON homes(neighborhood_id, parcel_identity) WHERE parcel_identity IS NOT NULL;
DO $$ BEGIN
  ALTER TABLE home_visits ADD CONSTRAINT home_visits_parcel_no_mail CHECK
    (parcel_prefill IS NULL OR (no_advertising_mail = true AND parcel_prefill->'restrictions'->>'noAdvertisingMail' = 'true') IS TRUE);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS parcel_cache (
  county_id text NOT NULL,
  source text NOT NULL,
  parcel_id text NOT NULL,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL,
  source_updated_at timestamptz,
  tax_year integer,
  no_advertising_mail boolean NOT NULL DEFAULT true,
  min_lat real NOT NULL,
  max_lat real NOT NULL,
  min_lon real NOT NULL,
  max_lon real NOT NULL,
  PRIMARY KEY (county_id, source, parcel_id),
  CONSTRAINT parcel_cache_no_advertising_mail CHECK
    ((no_advertising_mail = true AND payload->'restrictions'->>'noAdvertisingMail' = 'true') IS TRUE),
  CONSTRAINT parcel_cache_county_source CHECK
    ((county_id = 'fulton_ga' AND source = 'fulton_arcgis') OR
     (county_id = 'chatham_ga' AND source = 'chatham_sagis' AND tax_year IS NULL))
);
CREATE INDEX IF NOT EXISTS parcel_cache_county_bounds_idx ON parcel_cache(county_id, min_lat, max_lat);
COMMIT;
