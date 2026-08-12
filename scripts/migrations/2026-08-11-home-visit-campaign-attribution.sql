-- Route Blitzer: keep campaign-attributed visit writes compatible with the
-- legacy production schema. The column is nullable because legacy visits and
-- visits without defensible campaign context remain valid.
BEGIN;

ALTER TABLE home_visits
  ADD COLUMN IF NOT EXISTS blitz_campaign_id integer;

CREATE INDEX IF NOT EXISTS home_visits_blitz_campaign_idx
  ON home_visits (blitz_campaign_id, visited_at);

COMMIT;
