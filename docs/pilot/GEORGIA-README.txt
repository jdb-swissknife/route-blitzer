PULSIA FIELD — GEORGIA PILOT OPERATING STATE

LATEST VERIFIED FOLLOW-UP — 2026-09-19T21:13:25Z
  John authorized the read-only Drive permissions check and personal owner-invite
  delivery. Both executed successfully; earlier unanswered-consent text is history.
  The 20:05 quota failure and unchanged receipt remain preserved. The actual 21:05
  cron run passed using the prior verifier (snapshot 20260919T210502Z).
  Backup verification now uses native rclone -M --drive-metadata-permissions read,
  requiring owned My Drive and explicit owner-only ACL; missing/empty/shared ACLs
  fail closed. Downloaded-byte verification remains. Fifteen verifier tests pass.
  Revised pipeline passed in a clean cron-equivalent environment, snapshot
  20260919T210859Z, verified 21:10:48Z. Local/HRN receipts match; backup-health PASS,
  remote=gdrive_jb_trustmvs owner=jb@trustmvs.com. Revised wall-clock cron execution
  is NOT yet observed. No OAuth client/remote/sharing changes were made.
  John's private Telegram owner invitation was sent as message 1269 with exact
  server content verified, previews off and content protection on. This is NOT
  human acceptance. No password/recovery key sent; no invitation in evidence/Git.
  Normal capture remains paused. Detailed receipts and remaining acceptance gates:
  /root/business/planning/pulsia-georgia-final-readiness-20260919/READINESS.json

Updated 2026-09-19 after final-readiness implementation and live owner bootstrap.
This file supersedes the earlier empty-database/account-bootstrap assumptions.

VERDICT
  NOT READY for normal field capture. Technical account/campaign path is built,
  tested and deployed. Actual participant acceptance, campaign enrollment,
  authenticated public-HTTPS phone preflight and John's recovery-key custody
  remain human activation gates. Login rendering is not a READY verdict.

ACTUAL URLS
  Daily login: https://pulsia-georgia.trustmvs.com/login
  Manager setup after self-acceptance: https://pulsia-georgia.trustmvs.com/pilot-setup
  Daily individual login/root route opens /my-zone, not repeated HRN confirmation.

APPROVAL / ROSTER / SHIFT
  Authority: /root/business/planning/pulsia-georgia-pilot-20260919/OWNER-ACTIVATION-20260919.txt
  John Bird and Erica Torres: manager plus setter/closer.
  Julian Rodriguez and Ilia Kvasha: setter/closer, NO manager privileges.
  Monday September 21 at 08:00 America/New_York (EDT), 07:00 Chicago, 12:00 UTC.
  Preflight campaign dates begin September 19 so the map can be exercised before
  Monday; actual first shift is unchanged. Campaign end October 5; first-shift review.

ACTUAL INITIALIZATION — not fictional fixtures
  At the initialized readback: 1 user (John Bird, manager/active team leader,
  password NOT set), 1 canonical workspace/team/membership, 1 active Solar catalog
  entry, 1 unconsumed owner invitation. ZERO campaigns, homes, visits, appointments,
  and media. These are observed counts, not invariants to reset later progress to.
  Owner bootstrap executed twice: second execution verified the same identity and
  invitation without duplicates or resets. Stored approval provenance is atomic.
  Private owner invite: /etc/pulsia-georgia/initial-owner-invitation.json on HRN,
  root-only. Delivered to verified private John Telegram, message 1269. At 21:13Z
  John remained unaccepted; no invitation was redeemed by the operator.
  No invitations/accounts have been issued for Erica, Julian or Ilia yet.
  John authorized owner delivery and the private-forwarding onboarding path. He
  creates the other named invitations in Pilot setup. No guessed destinations.

MINIMUM ONBOARDING — implemented and tested, not a proposed replacement system
  1. John opens his delivered private Telegram invite and chooses his own password.
  2. John reaches Pilot setup. Prepare Georgia map for the acting manager.
  3. Create each named private link in that same screen and forward it only to that
     person. Uses ordinary manager/invite/redeem APIs; no email is needed for
     explicit private forwarding, and the application sends nothing automatically.
  4. Each person chooses a password. John/Erica selects accepted active members and
     clicks Prepare / update Georgia map. Verify all four selected memberships.
     Later redemption does not silently enroll a person; the explicit update does.
  5. Daily full-name username + personal password -> working map.
  The active generic draft editor remains correctly locked. The narrow manager
  setup route adds selected members without deleting existing selections or data.
  Actual campaign creation occurs through this authorized API after owner acceptance,
  not by minting an owner session or setting a password on John's behalf.

SAFE STATE / DEVICE PREFLIGHT
  WRITE-PAUSED remains PRESENT. Root-controlled account-setup window expires
  2026-09-21T11:29:35Z; only invite/password/campaign setup routes are exempt.
  No active PREFLIGHT-WINDOW. Opening preflight for an unaccepted account was
  tested and refused. Normal capture has never been silently unlocked.
  scripts/pilot/maintenance-window.py on HRN manages setup/status/close and
  at most 30-minute supervised phone preflight for explicit accepted/selected IDs.
  WRITE-PAUSED stays present during that preflight. Expiry fails closed without a
  remove/recreate marker race. Ordinary session, role, campaign and audio privacy
  authorization still applies. See INITIALIZATION-RUNBOOK.txt for operator commands.
  Actual public authenticated save/reload/recording and physical phones are NOT
  accepted yet. Browser emulation and synthetic microphone evidence are separate.
  Only remove normal write pause after the real gates pass. Monday is not a waiver.

PRODUCT / RECORDING
  Regrid stays a separate reference app. Pulsia is the mobile working map for
  confirmed GPS/manual door/address, visits, status pins and restricted audio.
  Whole-state Georgia. No county/ZIP choice, imported houses/zones, parcel claim,
  Regrid API, scraping, paid enrichment, geocoder or Data Router dependency.
  Solar and detached residential are editable defaults, not qualifications.
  Shared map pins do not grant another rep private visit notes or audio.
  Per-recording explicit consent AND browser microphone permission are required.
  Recording is enabled; no covert/autostart capture. Five-minute UI / 10 MB upload.
  A failed upload retains in-memory audio and reports incomplete save. Do not
  close/reload before completion; there is no offline audio persistence promise.
  Automatic transcription/coaching/provider egress and knowledge promotion remain
  disabled. Camera/payment disabled. No customer messages or installer links.

DEPLOYMENT / ISOLATION / ROLLBACK
  HRN computer: 16febc14-a26c-420a-93f8-c6fd9261ca21.
  Current immutable app: ga-readiness-56e1b2a14c05
  App commit: 56e1b2a14c0557f4ae0b810c14e50b1260ccc7bd
  Actual prior live release: ga-approved-a4694588eaeb.
  Dedicated Node launcher unchanged, checksum verified. App on 127.0.0.1:18439;
  ingress readiness 127.0.0.1:18441/ready. Existing Georgia tunnel/hostname unchanged.
  Services: pulsia-georgia-postgres / pulsia-georgia-field / pulsia-georgia-ingress.
  Cluster/database: pulsia_ga_pilot, socket /var/lib/pulsia-georgia/socket:25439.
  ga_app can DML/read, not DDL or other database access. Protected environment and
  private uploads verified. Immutable code releases contain no customer data.
  New live code rollback -> previous release -> current reapply passed after owner
  initialization: all 46 table digests and the private invitation file unchanged.
  Never restore the active DB to undo a code release. Full data recovery uses a new
  isolated target with explicit stop-owner cutover/reconciliation, not overwrite.

PRESERVATION
  Standing fictional staging unchanged: 4 homes / 7 visits / 4 appointments,
  all 73 workflow tables and 35 production files verified after deployment/rollback.
  Production and UAT remain EXITED. No deadline guard restarted, no data reset.
  The unrelated dirty Route Blitzer worktree was not modified.

BACKUP / RECOVERY / SUPPORT
  Hourly encrypted DB+immutable-audio backup at minute 05 UTC. Actual scheduled
  run 20260919T210502Z passed using the old verifier. The new native-permissions
  verifier passed a cron-equivalent full run, snapshot 20260919T210859Z, with
  downloaded-byte verification, explicit owner-only Drive ACL, owner jb@trustmvs.com,
  approved gdrive_jb_trustmvs remote and backup-health OVERALL PASS. Actual cron
  observation of the revised verifier remains distinct from this executed test.
  Fresh isolated restore of the earlier exact 20260919T195815Z passwordless-owner snapshot
  matched all 46 tables; decrypted disposable copies were removed. No customer
  field data was downloaded/decrypted on the build host. Once capture begins,
  do not reuse this narrowly pinned account-only restore script.
  Earlier fictional DB+audio restore verified exact bytes for two recordings.
  Fourteen-day encrypted backup retention. Field records 30 days after pilot end
  unless John approves migration/longer retention. No destructive cleanup timer.
  Recovery key is root-private on the OPERATIONS host under
  /root/.config/pulsia-georgia-pilot/recovery/. Usability verified; John has NOT yet
  received/acknowledged his private copy. Do not paste the key in chat, logs, Git or
  upload it beside ciphertext. Custody confirmation is required before real capture.
  Five-minute scheduled monitor and owner Telegram failure channel active. Current
  owner invitation message 1269 exact server content verified; no human-read claim.
  John is stop owner; Erica field contact. No staffed 24/7 support promise.
  Operations/build host remains disk-constrained (446816256 free bytes); HRN had
  26979209216 free bytes at 21:13Z. No
  unrelated files, older backups or preserved fixtures were deleted for space.

EVIDENCE / READBACK
  New receipts: /root/business/planning/pulsia-georgia-final-readiness-20260919/
    DEPLOY.json / INITIALIZATION.json / LIVE-INITIALIZED.json / PUBLIC-INVITE.json
    regression-4/: 74 named bootstrap/roster/preflight checks + 66 capture API checks
    browser-4/BROWSER-RESULT.json: 30 built mobile UI checks, emulated GPS/microphone
    ACCOUNT-RESTORE.json / ROLLBACK.json / STAGING-FINAL.json / OWNER-STATUS-RESULT.json
  Standing nightly latest: /root/business/operations/pulsia-standing-checks/LATEST.json
    All eight phases PASS after deployment.
  Current detailed HRN probe: scripts/pilot/live-readonly.py via existing remote.py.
    Reports counts/roles/acceptance without asserting an empty DB or resetting it.
  Follow-up: LIVE-FOLLOWUP-FINAL.json / STAGING-FOLLOWUP-20260919.json,
    BACKUP-ACTUAL-CRON-2105.json / BACKUP-CRON-EQUIVALENT.json,
    NATIVE-PERMISSIONS-TEST.json / OWNER-INVITE-RESULT.json / FOLLOWUP-VERIFICATION.json.
  All 46 pilot table digests were unchanged during this follow-up. Standing checks
  passed all 73 workflow tables and 35 production files. No app redeployment.
  Older handoff receipts are historical, not current-zero-count claims.

  Maintenance warning: rclone reports retirement of its shared Google OAuth client
  during 2026. Current authentication and verification pass. A future owner-approved
  client migration is needed; this session did not create/reconfigure any client.
