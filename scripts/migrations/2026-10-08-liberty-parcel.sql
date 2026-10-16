-- Dedicated Georgia pilot: extend only the cache source CHECK, preserving all rows.
-- This is repeatable; no owner import, backfill, visit rewrite or new privileges.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE parcel_cache DROP CONSTRAINT IF EXISTS parcel_cache_county_source;
ALTER TABLE parcel_cache ADD CONSTRAINT parcel_cache_county_source CHECK (
  (county_id = 'fulton_ga' AND source = 'fulton_arcgis') OR
  (county_id = 'chatham_ga' AND source = 'chatham_sagis' AND tax_year IS NULL) OR
  (county_id = 'liberty_ga' AND source = 'liberty_crc' AND tax_year IS NULL)
);
COMMIT;
