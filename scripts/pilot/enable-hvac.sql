-- Owner-authorized 2026-09-21 additive Georgia revision, not a bootstrap/reset.
-- Run only with the pinned pilot connection and WRITE-PAUSED checked by runner.
BEGIN;
SELECT pg_advisory_xact_lock(1, 9212026);
LOCK TABLE products, blitz_campaign_products, blitz_campaigns IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE campaign_id integer;
BEGIN
  IF (SELECT count(*) FROM workspaces) <> 1 OR
     (SELECT count(*) FROM teams) <> 1 OR
     NOT EXISTS (SELECT 1 FROM teams t JOIN workspaces w ON w.id=t.workspace_id
       WHERE t.slug='georgia-field-pilot' AND w.slug='hrn-georgia-pilot-20260921' AND w.state_code='GA') THEN
    RAISE EXCEPTION 'Not the canonical Georgia pilot; no changes made';
  END IF;
  SELECT c.id INTO STRICT campaign_id FROM blitz_campaigns c JOIN teams t ON t.id=c.team_id
    WHERE c.slug='georgia-field-capture-team-' || t.id::text
      AND c.workspace_id=t.workspace_id AND c.status='active'
      AND c.settings->>'fieldCaptureMode'='georgia_gps_v1'
      AND c.settings->>'salesOfferingPolicy'='solar_first_v1';
  IF NOT EXISTS (SELECT 1 FROM blitz_campaign_products cp JOIN products p ON p.id=cp.product_id
    WHERE cp.blitz_campaign_id=campaign_id AND p.code='solar' AND p.status='active') THEN
    RAISE EXCEPTION 'Existing Solar campaign required; no changes made';
  END IF;
  IF EXISTS (SELECT 1 FROM products WHERE code='hvac' AND (name<>'HVAC' OR status<>'active')) THEN
    RAISE EXCEPTION 'HVAC catalog conflict; no changes made';
  END IF;
  INSERT INTO products(code,name,category,status,metadata)
    VALUES('hvac','HVAC','home_services','active','{"source":"Owner-approved solar-first plus full HVAC logging, 2026-09-21; not inferred qualification"}')
    ON CONFLICT(code) DO NOTHING;
  INSERT INTO blitz_campaign_products(blitz_campaign_id,product_id,role,weight)
    SELECT campaign_id,id,'offer_only',0 FROM products WHERE code='hvac'
    ON CONFLICT(blitz_campaign_id,product_id) DO NOTHING;
END $$;
COMMIT;
