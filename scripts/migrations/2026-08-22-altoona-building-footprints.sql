-- S49: additive, provenance-labeled building footprint fields.
-- Parcel geometry remains the official parcel/click context and is not replaced.
BEGIN;

ALTER TABLE homes ADD COLUMN IF NOT EXISTS building_boundary jsonb;
ALTER TABLE homes ADD COLUMN IF NOT EXISTS building_source_label text;
ALTER TABLE homes ADD COLUMN IF NOT EXISTS building_source_version text;
ALTER TABLE homes ADD COLUMN IF NOT EXISTS building_match_method text;
ALTER TABLE homes ADD COLUMN IF NOT EXISTS building_match_distance_meters real;
ALTER TABLE homes ADD COLUMN IF NOT EXISTS building_match_confidence real;
ALTER TABLE homes ADD COLUMN IF NOT EXISTS building_match_status text;

COMMIT;