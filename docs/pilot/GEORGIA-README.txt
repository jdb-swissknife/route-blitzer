PULSIA FIELD — GEORGIA GPS-FIRST PILOT CANDIDATE
Prepared 2026-09-19. Monday target: September 21; shift time unconfirmed.

Product contract
Reps use their separate Regrid app for discovery/reference. Pulsia captures a
rep-confirmed GPS/manual door pin, complete address, visit, voluntary contact,
callback or appointment. No Regrid integration, scraping, imported home dataset,
paid enrichment or county-boundary selection. Georgia statewide is the operating
scope, not blanket legal permission to solicit. Respect local/no-solicitation rules.

Implementation
- Reconciled verified standing snapshot onto Route Blitzer main 51342f9 in a
  dedicated worktree/branch. Unrelated main-worktree files remain untouched.
- Separate pilot launcher and explicit PULSIA_GEORGIA_PILOT flag, off by default.
- POST /api/field-capture/setup is an authenticated manager operation. It creates
  an active, dated Georgia campaign, selected active memberships, a Solar offering
  and one honestly named administrative container. It creates no homes, zones,
  ZIP regions, scores or alleged property-data evidence. Setup is transactional
  and repeat-safe. The manager must include their own membership.
- Daily individual login opens /my-zone for both managers and reps. It can show
  Georgia capture with zero homes/assigned zones. Existing assigned-zone cycling
  stays available, with the old visibility rules retained.
- Fresh GPS only; stale/future/invalid/0,0 fixes rejected. Poor fixes (>50m) cannot
  select a door. Denial clears selection. Manual map tap or explicit coordinate
  entry plus complete address works without a geocoder. GPS is not parcel identity.
- Explicit door/address confirmation; Solar and detached-residential defaults
  remain editable, without inferred interest or qualification.
- Selected same-team campaign members share home/status pins. Existing visit-
  detail policy remains creator/manager/assigned closer. No cross-team widening.
- Address serialization prevents concurrent first-home duplication. UUID retry
  protection prevents duplicate visit/appointment creation. Booking response loss
  reports incomplete handoff and permits retry, rather than claiming success.
- Capture appointments interpret input in America/New_York, independent of device
  timezone. Calendar presentation may still use the device's display timezone.
- Same-origin geolocation only; camera, microphone, payment disabled. Server-side
  provider fetch/TCP blocked; only the configured PostgreSQL Unix socket allowed.
  Media, enrichment, coach/agent/integration routes disabled in the pilot boundary.
  No automated customer messages or installer connections.
- Account state/role refreshed per request; failures to verify account fail closed.
  A write-pause marker blocks writes. A DB-backed pilot health check is included.

Operating package (not activated)
- Proposed separate HRN-host service pulsia-georgia-field, loopback port 18439,
  separate PostgreSQL instance/socket and database pulsia_ga_pilot. No production,
  UAT, Neon or fictional-staging database reuse. Separate restricted service users,
  app DB role, session secret, protected configs and immutable release directories.
- Proposed URL https://pulsia-georgia.trustmvs.com/login. Exact DNS and tunnel-route
  absence checked; wildcard exists and remains untouched. Old
  pulsia-field-test.trustmvs.com IS occupied and must not be repointed.
- Invite-only accounts: John Bird, Erica Torres, Julian Rodriguez as managers
  with setter/closer access; Ilia Kaz as rep with setter/closer but no manager.
  Normal manager invite/redeem path supports more than two managers. No real
  invites have been created; private delivery details remain to be supplied.
- Proposed initial operating window: activation/preflight through October 5,
  reviewed after the first shift. No extension or new scope implied by the date.
- Proposed backups: hourly encrypted dumps, 14-day rolling encrypted retention,
  owner-only jb@trustmvs.com Drive storage via configured JB-5 remote/roots. New
  pilot encryption key separate from fixture key; recovery copy privately placed
  with John before real capture. No real/customer plaintext on the build host.
- Proposed record retention: 30 days after pilot ends, unless John approves
  migration/longer retention; backup copies age out within the rolling 14 days.
- Proposed support: John accountable stop owner, Erica field first contact;
  operations through Hermes on request. Five-minute service/DB/backup monitor
  sends verified owner-only Telegram alerts; not a claim of staffed 24/7 support.
  Monitor is prepared, not scheduled for an unapproved pilot.

Revocation / stop / recovery
- Manager PATCH /api/manager/users/:id with {deactivated:true} invalidates that
  account on its next request. Tested via ordinary app authorization, not DB edits.
- To pause writes, create the configured PULSIA_PILOT_WRITE_PAUSE_FILE using the
  scoped operator; retain read access and login/logout. To stop all access, stop
  ONLY pulsia-georgia-field / its dedicated ingress. Do not stop shared services.
- scripts/pilot/select-code.py changes only an immutable code selection after
  checksum/current-selection/approval checks. Restart only the pilot app. Never
  restore/reset a database to undo a UI release. Retain previous working code.
- scripts/pilot/monitor.py checks service/database and verified backup freshness;
  owner-notification mode requires installed approval. Unknown send outcomes are
  recorded for reconciliation, never blindly resent.
- Database recovery is a separate incident operation: pause writes, restore the
  encrypted archive into a NEW isolated target, compare tables and records, get
  John to approve cutover and reconcile any visits after the backup. Do not blindly
  overwrite the active DB. Hourly backups imply up to one hour exposure, not zero.

Verification and evidence
See /root/business/planning/pulsia-georgia-pilot-20260919/ for actual result files.
API-RESULT.json: disposable persistence/authorization/invite/handoff checks.
BROWSER-RESULT.json: actual local built UI + disposable API/DB, emulated phone.
The browser harness proxies a test origin to local HTTP; NOT public HTTPS or
physical-device acceptance. No fictional fixture is represented as a real home.
candidate-regression/feedback/RESULT.json: original feedback assertions retained.
STAGING-FINAL-READBACK.json: standing progress and production files preserved.
BACKUP-RESTORE-RESULT.json and BACKUP-PERMISSIONS.json: real encrypted upload,
owner-only permissions, download, decrypt and isolated restore of fictional DB.
NOTIFICATION-RESULT.json: actual owner Telegram drill with exact-content server
verification, not a human read receipt or activated recurring monitor.
ROLLBACK-RESULT.json: code selection/restart/rollback with table preservation.

Reusable verification
python3 -B scripts/pilot/verify.py --evidence /absolute/private/evidence/directory
This creates its OWN disposable Unix-socket PostgreSQL cluster, pushes schema
only there, runs GPS/zone/boundary and mutation tests, then removes its fixture.
It never connects to preserved staging. The existing nightly runner includes
this as a separately labeled Georgia-candidate phase, without weakening prior
assertions. CLI nightly output still does NOT notify the owner by itself.

Readiness
Software/operations rehearsal evidence is not permission to collect real data.
Real launch requires the bundled environment/account/data/retention/support GO,
then live deployment/readback including restricted roles, real scheduled backup
and monitor verification, plus physical acceptance on the actual reps' phones.
No physical phone GPS permission, Regrid app switching or actual pilot HTTPS
persistence has been verified by this CLI session.
