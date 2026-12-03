-- Approved Georgia visit-card products. Additive only; no historical rewrites.
-- Use the pinned Georgia connection with the established maintenance/backup gate.
BEGIN;
SELECT pg_advisory_xact_lock(1, 10102026);
LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF (SELECT count(*) FROM workspaces) <> 1 OR (SELECT count(*) FROM teams) <> 1 OR
     NOT EXISTS (SELECT 1 FROM teams t JOIN workspaces w ON w.id=t.workspace_id
       WHERE t.slug='georgia-field-pilot' AND w.slug='hrn-georgia-pilot-20260921' AND w.state_code='GA') THEN
    RAISE EXCEPTION 'Not the canonical Georgia pilot; no changes made';
  END IF;
  IF EXISTS (SELECT 1 FROM products WHERE (code='roof' AND (name<>'Roof' OR status<>'active')) OR
      (code='water_filtration' AND (name<>'Water Filtration' OR status<>'active'))) THEN
    RAISE EXCEPTION 'Georgia visit product catalog conflict; no changes made';
  END IF;
  INSERT INTO products(code,name,category,status,metadata) VALUES
    ('roof','Roof','home_services','active','{"source":"Owner-approved products discussed checkbox; not inferred interest"}'),
    ('water_filtration','Water Filtration','home_services','active','{"source":"Owner-approved products discussed checkbox; not inferred interest"}')
    ON CONFLICT(code) DO NOTHING;
END $$;
COMMIT;
