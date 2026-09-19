PULSIA FIELD — GEORGIA PILOT OPERATING STATE
Updated 2026-09-19 after owner approval and deployment.

Controlling approval
/root/business/planning/pulsia-georgia-pilot-20260919/OWNER-ACTIVATION-20260919.txt
Separate persistent real-data pilot on existing HRN computer approved. No new
paid providers, production/UAT restart, or fictional-staging reset approved.
See OWNER-APPROVED-UPDATE.txt for roster, recording behavior and shift checklist.

Actual deployed URL
https://pulsia-georgia.trustmvs.com/login
Public HTTPS login and DB-backed health verified. Invite-only; not the shared
fictional staging password. No real accounts/invites provisioned yet. Field writes
are PAUSED until account/campaign setup and live preflight are completed.
The current empty real database is intentional, not a reseeded staging database.

Roster and shift
John Bird and Erica Torres: managers with setter/closer capabilities.
Julian Rodriguez and Ilia Kvasha: rep setter/closers, no manager privileges.
Monday September 21, 2026 at 08:00 America/New_York (EDT), 07:00 Chicago, 12:00 UTC.
Owner said "8am est"; local Georgia wall-time interpretation disclosed.
Private invite destinations still needed for Erica, Julian and Ilia. Do not guess
emails or create placeholder contact details. John's verified owner channel exists.

Product
Regrid remains the separate reference app. Pulsia provides a fullscreen map,
fresh GPS/manual door placement, explicit address confirmation and visit logging.
Zero homes/zones is supported once the authorized Georgia campaign exists.
No property dataset, paid enrichment, Regrid API or reverse geocoder dependency.
GPS is not parcel identity or legal permission to solicit; respect local restrictions.
Solar/detached-residential defaults remain editable; no inferred qualification.
Team-shared status pins do not grant every rep private visit-note/audio access.
Callback/appointment creation, manager unassigned alert, assignment and closer
handoff use the existing workflow. Daily login goes directly to Field.
Appointment entry is interpreted in America/New_York independently of phone timezone.

Recording
Enabled with explicit consent checkbox and per-device microphone permission.
Private uploads/playback, server-side consent attribution, content-idempotent retry,
5-minute UI limit, 10 MB upload limit. Camera/payment remain disabled. A failed
recording upload retains the in-memory recording and clearly says incomplete.
Do not close/reload until upload succeeds. No offline audio persistence claim.
Automatic transcription/coaching/provider egress and knowledge promotion remain off;
recording approval did not authorize new paid providers or data exports.

Host and isolation
HRN computer 16febc14-a26c-420a-93f8-c6fd9261ca21.
/opt/pulsia-georgia/releases/current -> ga-approved-a4694588eaeb
App commit a4694588eaebd0fb55c8a343edb0cb12d083e03b.
Launcher/monitor follow-up commit 238b4a1 (dedicated readable Node and monitor UA).
No old immutable release directory was overwritten.
/etc/pulsia-georgia/APPROVED.json and OWNER-AUTHORIZATION.txt bind owner authority.
/etc/pulsia-georgia/environment.json is root-owned, app-group-readable only.
/var/lib/pulsia-georgia/postgres is a separate cluster, Unix socket only, port 25439.
Database pulsia_ga_pilot; non-owning ga_app role has DML but no DDL/other DB access.
/var/lib/pulsia-georgia/uploads is private persistent media, outside code releases.
Dedicated OS users: pulsia-ga-pg, pulsia-ga-app, pulsia-ga-ingress.
Supervisor: pulsia-georgia-postgres, pulsia-georgia-field, pulsia-georgia-ingress.
Field loopback 127.0.0.1:18439; ingress readiness 127.0.0.1:18441/ready.
Tunnel cb149fad-5f39-41f7-a5a4-f0c49989bca0, exact Georgia hostname only.
Wildcard/other DNS and existing staging services were not repointed.

Stop and revocation
/etc/pulsia-georgia/WRITE-PAUSED currently exists. It blocks mutations except
login/logout. Removing it is an activation step after accounts/campaign/preflight,
not permission to bypass outstanding checks. Keep it for safe setup sequencing;
account invite/redeem operations also require an intentional maintenance unlock.
Manager PATCH /api/manager/users/:id {deactivated:true} revokes on next request.
John is stop owner; Erica field contact. Stop ONLY the three Georgia services for
full shutdown; never stop shared ingress, staging, production or UAT services.
scripts/pilot/select-code.py selects verified immutable code; restart only Field.
Do not restore/reset the database to undo a UI release. First remote release has
no prior live predecessor; the disposable rollback proof uses the prior candidate
and demonstrates DB and audio preservation, not a previous real release.

Backups and monitoring
Remote /opt/pulsia-georgia/ops/snapshot.py produces encrypted DB+immutable-audio
archives; no private recovery key is installed on the pilot host.
Local /root/business/planning/pulsia-georgia-pilot-20260919/backup-live.py downloads
ciphertext only, uploads via configured JB-5 roots to gdrive_jb_trustmvs, verifies
owner-only permissions and downloaded bytes, then publishes exact receipts.
Hourly cron at minute 05 UTC; five-minute monitor with owner-only Telegram failure
notifications. /etc/cron.d/pulsia-georgia on the build/operations host, not HRN.
Actual scheduled monitor PASS observed 2026-09-19T18:20:02Z. Hourly backup pipeline
executed manually; first wall-clock cron backup has not yet been observed.
Receipts/logs: /root/business/operations/pulsia-georgia/.
Fourteen-day encrypted retention; records 30 days after pilot end unless separately
approved. Record deletion/export must be reconciled with audio and backup expiry;
no blind production cleanup timer was installed.
Recovery key: /root/.config/pulsia-georgia-pilot/recovery/ (root-private). Arrange
John's private recovery copy before real capture; never put it in chat/logs.
Restore only into a NEW isolated target, compare DB/audio, then obtain stop-owner
cutover approval and reconcile visits after snapshot. Hourly RPO is not zero loss.

Evidence
/root/business/planning/pulsia-georgia-pilot-20260919/
  LIVE-HTTPS.json — actual public HTTPS login/headers/health/auth/write-pause checks.
  LIVE-FINAL-READBACK.json — real host isolation, immutable app, roles, empty DB.
  STAGING-AFTER-DEPLOY.json — all 73 standing workflow tables unchanged, 35
    production files unchanged, 4 homes/7 visits/4 appointments retained.
  final-approved-regression/ — 66 disposable API assertions including safe
    concurrent invite redemption/name collision, recording/retry/access/handoff.
  BROWSER-RESULT.json — built UI, emulated phone/GPS and synthetic microphone;
    real recording/upload/playback and lost-response retry, NOT physical phones.
  AUDIO-RESTORE-RESULT.json — off-host encrypted fictional DB+audio restore;
    46 tables and 2 audio references/bytes verified.
  LIVE-EMPTY-RESTORE.json — deployed encrypted pre-account empty snapshot restored.
  ROLLBACK-RESULT.json — current recording artifact restart/rollback/restart;
    46 tables and 2 audio files unchanged, no resets.
  AUTOMATION-RESULT.json — installed schedules and healthy/failure monitor checks.
  NOTIFICATION-RESULT.json — owner Telegram transport drill, exact server-content
    verification; not a human read receipt.
Full standing nightly regression still passes all eight phases.

Continuation — remaining activation work, no repeated owner-approval loop
1. Obtain/confirm private invite destinations; safely bootstrap the initial owner
   via an explicit scoped onboarding command, not the legacy unscoped seed script.
   The existing generic seed-users.ts lacks canonical team setup: DO NOT run it.
2. Use ordinary invite/redeem/manager APIs for the revised roster; verify actual
   roles. No direct-DB promotion/demotion bypass. Initial owner bootstrap is not
   yet implemented/exercised for this real environment; do not claim accounts ready.
3. Provision the honest Georgia campaign via /api/field-capture/setup with selected
   active memberships including manager, Solar catalog, dates through October 5.
   No homes/zones import. Campaign setup and selected member updates are not yet
   executed in the real DB. No new counties/ZIP decisions needed.
4. Complete authenticated public HTTPS first-door/recording preflight on actual
   reps' devices; validate Regrid switching and save/reload/playback before shift.
5. Supply private recovery-key copy to John, verify active backup/alerts after
   accounts change, remove write pause only under the approved activation scope.
Verdict: environment deployed and technically verified; NOT yet ready for reps
to knock. Missing account/campaign provisioning and physical-device acceptance.
