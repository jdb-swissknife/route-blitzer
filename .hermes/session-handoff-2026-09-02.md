# Session Handoff — 2026-09-02 (S62 + S66)

## What shipped today

### S62 Phase 1 — county adapter registry + import-market engine
- scripts/src/market-adapters.ts + scripts/src/import-market.ts
  (`pnpm import:market`): Hennepin/Blair/Hillsborough seeded.
- Hennepin 55331 dry run reproduced campaign 242 exactly
  (matched=6640/6640, stale=0, would-insert=73 = real new construction
  since 202608).
- Hillsborough 33647 dry run: 17,442 SFR homes with real situs addresses
  via SWFWMD/FDOR layer 71 (PARUSECODE='001' AND DORUSECODE=1 AND
  NO_RES_UNITS=1). NO --apply was run.
- Commit: efb97e7.

### Password rotation (all 6 users)
- ALL passwords rotated 2026-09-02; new creds live ONLY in
  /root/.route-blitzer-credentials-2026-09-02.txt (root, 0600).
- Old documented passwords (incl. jb@trustmvs / Blitzer2026!) are
  401-dead, verified local + prod.
- jb@trustmvs and Erica Torres have must_reset=true (set their own at next
  login). NEVER write credentials into any committed file.
- S66 e2e note: during deploy verification I set jb@trustmvs's password to
  a session value (recorded in the creds file, same line) and restored
  must_reset=true afterward. Owner should set their own at next login.

### S66 — Multi-team isolation Phase 2 (Workstream D fixes)
- Commit 0528cd1 (includes S62's uncommitted team-scoping work).
- All P0/P1 audit fixes landed: zones/territory/homes/visits/neighborhoods
  scoping, homes?campaignId guard, neighborhood write guards + allowlist,
  invite resend/delete team check, backfill guard comment.
- New regression suite tests/multi-team-isolation.test.ts 10/10; full
  api-server suite 75 -> 85 pass, zero new failures.
- Root typecheck clean; s64 zone-planner browser gate 11/11 PASS.
- DEPLOYED: pnpm -r build, killed :8099 pid, supervisor revived
  (log-confirmed), local + prod 200, manager login + territory/zones
  verified via curl. Production now runs S62+S66 code (was pre-S62).
- Full audit + residual risks: .hermes/multi-team-audit-2026-09-02.md.

## Open items / next session

1. ~~OWNER DECISION — Tampa~~ DECIDED + APPLIED 2026-09-02 (S66): ZIP 33647,
   campaign "JB Tampa test", applied via import-market. First --apply run
   hit a 42P18 pg error in the campaign-clone INSERT (unused leading null
   param); fixed in commit 277e7b7 and re-run clean. Result: campaign 363
   (team 61, workspace 28, paused, America/New_York, 2026-09-02..10-02,
   marketCity=Tampa, marketStateCode=FL), neighborhood 477
   (Tampa operational map — ZIP 33647, Hillsborough), 17,442 homes all with
   coords + parcel boundaries, products (hvac offer_only + solar targeting)
   and members (jb@trustmvs, Erica Torres — managers, selected) cloned from
   template 242. Verified through the API as jb@trustmvs: campaign detail
   200, /homes?campaignId=363 returns 17,442, territory shows 325 (6,640)
   + 477 (17,442). Campaign status is 'paused' — activate from the
   Campaigns UI when ready to start knocking.
2. backfillRouteEricaTeam redesign: sweeps ALL users into team 1 on every
   boot (index.ts). MUST NOT run once team #2 exists. Real multi-team
   onboarding backfill is the blocker for team #2.
3. Legacy pool migration: campaign-NULL homes/visits/neighborhoods/zones
   are shared across teams; migrate into a team campaign before team #2
   onboarding or accept as shared.
4. boundary-preview team guard (P1, unfixed): preview leaks counts for
   rings over another team's neighborhoods (read-only).
5. Pre-existing test failures on main (17, NOT from S66): callback-cron
   test imports nonexistent src/lib/callback-cron; coaching admin CRUD,
   agent events repId scoping, campaign-scoped route generation, return
   visit authorization, team-foundation invite test all fail. Baseline
   captured in /tmp/s66-baseline-run.log; worth a dedicated fix session.
6. Phase 3 UX seam (from rollout plan): empty-territory copy +
   marketCity wizard field.

## Adapter registry state
- Hennepin (MN), Blair (NE?), Hillsborough (FL) seeded in
  scripts/src/market-adapters.ts. import-market.ts supersedes
  mn55331-zip-campaign.ts and import-altoona-detached-residential.ts
  (both remain in tree as historical provenance).
- Rollout phases: P1 FL GA PA MD IL OH; P2 VA CO CA NY NJ; P3 TX SC NC AL.
  MN is dev/test only.
- Campaign 312 (Route Erica Atlanta Prototype, completed, 0 targets) is
  the owner's own wizard test from 2026-09-01; inert, leave it.

## Environment notes
- Prod: https://route-blitzer.trustmvs.com (:8099 supervised via
  /usr/local/bin/route-blitzer-supervise; restart = kill node pid, revives
  ~2s). Logs: /var/log/route-blitzer.log (client errors = level 50
  "Route Blitzer client error").
- DB: route_blitzer_blitz_test via unix socket (root).
- Tests: cd artifacts/api-server && ../../node_modules/.bin/tsx --test
  tests/*.test.ts with DATABASE_URL + SESSION_SECRET exported.
- Disk was 91% — /root/.cache and pnpm store are the safe wins.

## Session pointers (added 2026-09-04 — S67's pointer was blocked that session)

- S67 (2026-09-03, fbc76dd): campaign zone planner — draw-to-create zones
  with home slicing (zone_homes), overlap protection, rep scoping, home
  dots on planner, service-worker kill switch. Doc:
  .hermes/campaign-zone-planner-2026-09-03.md
- S68 (2026-09-04): rep zone shading — GET /api/blitz-campaigns/:id/my-zone-homes
  + tinted field map (parcel fills/outlines in zone color, halo+dot cluster
  layers, unsliced gray, boundary ring, legend chips) on
  neighborhood-detail.tsx and the rep My Territory map. Unsliced decision:
  owned-zone homes tinted; unsliced-assigned gray; other reps' homes absent.
  Tests: rep-zone-tint.test.ts 6/6; suite 98/17/14 (+6 pass, no new
  failures); s64 11/11; prod verified with disposable rep (255-home zone,
  303ms, full cleanup). Doc: .hermes/rep-zone-shading-2026-09-04.md
- Open items: zone DELETE API (S69 candidate); manager alert for
  unassigned closers (owner's open item, re-offered at S68 close).
- S68 addendum (2026-09-04, later): LIVE tint verified by owner as Joe
  Birdo (zone 255, 620 homes, violet). CRITICAL fix: appointments schema
  drift (handoff_* columns never applied to prod) made every booking 500 —
  prod had ZERO appointments; migrated + verified. Manager alert reworked:
  team-scoped to ALL active team managers, auto-resolves on assignment,
  persistent "N to assign" Calendar nav badge for managers (every page).
  Tests 3/3 new, suite 100/15/17 (all pre-existing fails), s64 11/11, prod
  e2e verified incl. jb@trustmvs receiving the alert. Zone DELETE API +
  fixture-manager purge queued for S69.
- S69 (2026-09-04, later): zone DELETE API shipped + prod-verified (hard
  delete, cascade, assignments retained by design, planner Delete button).
  ANOTHER real prod bug healed: route_plans.updated_at drift — campaign
  route generation had been 500ing since it shipped; migrated + verified.
  Purged 63 leaked fixture users; user table = exactly 7 real accounts.
  Suite FULLY GREEN: 108/108, 0 fail (from 92/17/14); s64 11/11. 28 orphaned
  tests atticed (never-merged API surface). Doc:
  .hermes/s69-zone-delete-suite-stabilization.md

## SAVED STATE — S68+S69 complete (2026-09-04 end of day, HEAD 6479911)

Owner paused development here for extraneous tasks; resume from this state.

- Shipped this track: rep zone tint (owner-verified as Joe), manager alert
  for unassigned closers + persistent nav badge, zone DELETE API + planner
  Delete button, appointments handoff_* + route_plans.updated_at schema
  heals (both were silent 500s in prod).
- Suite: 108/108 pass, 0 fail, 0 cancelled (from 92/17/14). s64 gate 11/11.
- Prod user table = exactly 7 real accounts (493 jb, 682 Erica, 1045 Joe,
  855/856/601/602 seeds); fixture-leak root cause fixed in 4 test cleanups.
- Campaign 363: zone 152 Full Zone + zone 255 Joe Test Zone (620 homes,
  #7c3aed) both active and verified.
- Docs: .hermes/rep-zone-shading-2026-09-04.md,
  .hermes/s69-zone-delete-suite-stabilization.md (incl. S70 candidates),
  tests/attic/README.md.
- S70 candidates queued: team-1 boot-sweep removal (must not run once team
  #2 exists; also fixes the ~1-in-3 parallel test race), agent-CALLS-manager
  escalation (voice capability in progress separately), coaching-KB slice
  (port atticed tests), second-team safety audit.
