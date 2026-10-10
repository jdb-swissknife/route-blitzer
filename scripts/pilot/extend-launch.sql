-- Explicit owner-approved continuation only. Not a seed or a role/account change.
-- Replace placeholders in memory with validated token/code/ISO timestamp.
-- Execute via psql stdin; never save/render expanded SQL or expose invite secrets.
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT pg_advisory_xact_lock(hashtext('georgia-roster-invites'));
DO $guard$
BEGIN
  IF current_database() NOT IN ('pulsia_ga_pilot', 'pulsia_ga_disposable') THEN
    RAISE EXCEPTION 'Wrong database';
  END IF;
  IF (SELECT count(*) FROM blitz_campaigns WHERE id=1 AND team_id=1
      AND slug='georgia-field-capture-team-1' AND status='active'
      AND settings->>'fieldCaptureMode'='georgia_gps_v1'
      AND end_date IN ('2026-10-05','2026-12-31')) <> 1 THEN
    RAISE EXCEPTION 'Unexpected campaign; do not overwrite';
  END IF;
  IF EXISTS(SELECT 1 FROM users WHERE lower(username)='ilia kvasha') THEN
    RAISE EXCEPTION 'Ilia already has an account; do not renew';
  END IF;
  IF (SELECT count(*) FROM invites WHERE first_name='Ilia' AND last_name='Kvasha') <> 1
     OR NOT EXISTS(SELECT 1 FROM invites WHERE first_name='Ilia' AND last_name='Kvasha'
         AND team_id=1 AND role='rep' AND redeemed_at IS NULL AND redeemed_by IS NULL
         AND (expires_at<=now() OR token='__INVITE_TOKEN__')) THEN
    RAISE EXCEPTION 'Unexpected or usable invitation; reconcile without rotation';
  END IF;
END $guard$;
UPDATE blitz_campaigns SET end_date='2026-12-31', updated_at=now()
WHERE id=1 AND end_date='2026-10-05';
UPDATE invites SET token='__INVITE_TOKEN__', short_code='__SHORT_CODE__',
    expires_at='__EXPIRES_AT__'::timestamptz
WHERE first_name='Ilia' AND last_name='Kvasha' AND team_id=1 AND role='rep'
  AND redeemed_at IS NULL AND redeemed_by IS NULL
  AND (token<>'__INVITE_TOKEN__' OR expires_at<>'__EXPIRES_AT__'::timestamptz);
COMMIT;
