-- S48: imported Altoona campaign homes are neutral until a real visit outcome.
-- Do not rewrite homes with a campaign-218 visit or an explicit manager override.
BEGIN;

UPDATE homes
SET current_status = 'unreviewed',
    current_status_updated_at = now(),
    updated_at = now()
WHERE blitz_campaign_id = 218
  AND current_status = 'to_knock'
  AND status_override IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM home_visits
    WHERE home_visits.home_id = homes.id
      AND home_visits.blitz_campaign_id = 218
  );

COMMIT;
