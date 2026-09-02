Session 67 Prompt — Campaign Zone Planner: draw-to-create with home slicing

Continuation of the Route Blitzer rollout-prep track. S66 (2026-09-02) shipped
multi-team isolation (Phase 2 of S62), the Tampa import + activation, and a
series of manager-flow fixes. Live testing by the owner then exposed the next
structural gap: managers cannot CREATE zones from the UI, and the Tampa
campaign (one 17,442-home neighborhood) has no way to be carved into
rep-sized zones. This session builds the real thing. BUILD AND TEST MODE —
no shortcuts, no manual data surgery, designed migrations only (owner's
explicit direction).

## Live state at session start (verify all before building)

- Repo: /root/projects/route-blitzer, branch main. HEAD should be 7cd671a
  ("fix: add manager-only Zones nav item..."). `git status` clean apart from
  docs/research/* (leave those untracked).
- Production: https://route-blitzer.trustmvs.com (:8099 supervised,
  /usr/local/bin/route-blitzer-supervise; restart = kill node pid, revives
  ~2s). Running S66 code incl. all same-day fixes. Verify 200 + login.
- DB: route_blitzer_blitz_test (local postgres, unix socket, user root).
  - Campaigns: 242 MN Excelsior (active, legacy zone model, dev-only market),
    312 Atlanta prototype (completed, inert), 363 "JB Tampa test" (ACTIVE,
    team 61, 17,442 homes, one neighborhood 477, one campaign zone 152
    "Tampa 33647 — Full Zone" owned by Joe Birdo userId 1045, membership
    99563; primary assignment 477→1045 synced).
  - Users: jb@trustmvs (493, manager, owner's own password set, must_reset
    now false), Erica Torres (682, manager, must_reset true — she hasn't
    logged in yet), Joe Birdo (1045, rep, test account for the owner),
    Erica Rep 1/2 + s36-erica-rep-1/2 (older test reps on team 61).
  - Creds file: /root/.route-blitzer-credentials-2026-09-02.txt (root 0600).
    NEVER commit credentials.
- e2e login for testing: create a disposable manager via the scrypt hash
  pattern (see S66 history: node crypto scryptSync, insert user + team 61
  membership), delete it after. jb@trustmvs's password changed during S66
  live testing — do NOT assume old values.
- Tests: cd artifacts/api-server && ../../node_modules/.bin/tsx --test
  tests/*.test.ts with DATABASE_URL (unix socket, blitz_test) + SESSION_SECRET
  exported. S66 baseline: 85 pass / 17 pre-existing failures (callback-cron
  imports a nonexistent module; coaching/agent-events/route-gen/return-visit/
  team-foundation fail for pre-existing reasons). Do not regress below 85.

## Context: the gap (from S66 live testing)

The manager "Zones" nav item (new in 7cd671a) opens the Team Territory Map
(ManagerTerritoryControl in territory.tsx), which is the OLDEST surface in
the app and effectively dev-stage:

1. Header mashes two sources: city from the ACTIVE campaign settings
   (Tampa) + ZIPs from whatever zones exist (only legacy Excelsior zone 98
   → 55331). Result: "Tampa • 55331". Nonsense.
2. The page can only EDIT existing zones (boundary redraw, owner select).
   There is NO create-zone UI and NO POST /api/manager/zones endpoint.
   Every zone historically came from scripts/tests.
3. The boundary-draw planner is legacy-zone-only by design: PATCH
   /manager/zones/:id/boundary 409s with CAMPAIGN_ZONE_SCOPE_REQUIRED on
   campaign zones (S62/S66 isolation — correct, keep).
4. Campaign zones today = collections of WHOLE neighborhoods (zone →
   zone_neighborhoods → neighborhoods → homes). Tampa is ONE neighborhood
   with 17,442 homes, so campaign zones can only be all-or-nothing per ZIP.
   A rep-sized zone (2-3 days of knocking, ~150-400 doors) is impossible.
5. S66 ended with a deliberate STOP: no manual latitude-band splitting of
   neighborhood 477. This session designs it properly instead.

## What to build

### A. Data model: campaign zone home slicing (designed migration, P0)

Decide and implement ONE of these two designs (recommendation: B — smaller
migration, boundary stays source of truth, matches legacy planner UX):

  Design A — split neighborhoods: drawing a zone subdivides the neighborhood
  row itself (new child neighborhoods per slice, targets/assignments move).
  Heavy: touches blitz_campaign_targets (unique campaign+neighborhood),
  neighborhood_assignments, visit attribution, import idempotency.

  Design B — zones get their own home membership: new table
  zone_homes (zone_id, home_id, blitz_campaign_id, revoked_at, unique
  active per zone+home). Zones keep their neighborhood link for territory
  rollup, but OPERATIONAL scoping (rep map, home list, knock attribution)
  uses zone_homes when present. Legacy zones unchanged (no zone_homes rows
  → whole-neighborhood behavior). Boundary draws on campaign zones compute
  membership from home lat/lng point-in-ring, same as the legacy planner
  (manager.ts deriveMembership / pointInRing — reuse, don't reinvent).
  Overlap rule: a home may belong to multiple zones historically but only
  one ACTIVE campaign zone at a time (unique partial index) — or allow
  overlap and let assignment scope. Decide explicitly, document in the
  audit doc, enforce consistently.

Also required for either design:
- POST /api/blitz-campaigns/:id/zones/:zoneId/boundary (manager-only) —
  draw/redraw a campaign zone boundary; derives zone_homes membership in
  the same transaction (mirror the legacy PATCH boundary transaction:
  revoke old memberships, insert new, sync owner assignments).
- POST /api/blitz-campaigns/:id/zones (already exists) gets boundary +
  auto-membership support so CREATE can be draw-driven.
- boundary-preview for campaign zones (the legacy one leaks cross-team
  counts — S66 audit residual #3; build the campaign version with team
  scoping from day one).

### B. UI: campaign zone planner on the Zones page (P0)

Rebuild ManagerTerritoryControl around campaign context:
- Campaign selector defaulting to the ACTIVE campaign (363); header city/
  ZIPs read from THAT campaign only (fixes the Tampa-55331 mashup).
- "New zone" → fullscreen draw mode (reuse ZoneBoundaryEditor + the s64-
  verified planner flow) → live counter shows IN-RING CAMPAIGN HOMES (use
  campaign-scoped in-ring counting, not neighborhood estimates) → save →
  zone created with sliced membership.
- Zone cards: owner select (reps from the campaign's team), boundary
  redraw, door count = zone_homes count.
- Keep the legacy whole-neighborhood zone list behavior for campaigns
  without drawn zones (backward compat), but visually separate legacy
  planningScopeKey zones from campaign zones.
- Rep experience check: Joe must see ONLY his zone's homes on the map and
  in home lists. This is the acceptance bar.

### C. Regression tests (mandatory, same bar as S66)

- New: tests/campaign-zone-slicing.test.ts — campaign with imported-style
  homes; draw two disjoint zones; assert home partition (or documented
  overlap rule), owner assignment syncs primary assignments, cross-team
  zone reads/writes 404 (reuse S66 patterns), boundary redraw revokes old
  membership, preview counts match.
- Keep full suite ≥85 pass; no new skips beyond the DATABASE_URL guard.
- s64 browser gate must stay 11/11 (legacy planner untouched):
  pnpm exec tsx scripts/src/s64-zone-planner-browser-check.ts
- Add a browser-check for the new flow if time permits (pattern: s64 file);
  at minimum curl-level e2e as disposable manager: create zone via draw
  payload → verify homes sliced → assign Joe → verify /homes list as Joe.

### D. Cleanup from S66 (P1, do after the main build is green)

- Team 61 name is "S33 Toledo Solar Managers" (leftover test artifact) —
  rename to something the owner approves (ask; suggest "TrustMVS Field
  Sales"). One-line DB update, name only, slug untouched.
- Pre-existing 17 test failures: fix callback-cron.test.ts import (module
  was deleted/moved) and triage the rest into the audit doc.
- boundary-preview legacy leak (audit residual #3) if not fully covered by
  the new campaign version.

## Session flow

1. Verify state (git, prod 200, campaign 363 active, zone 152 exists,
   suite baseline 85/17).
2. Design decision A vs B — write the choice + rationale at the top of
   .hermes/campaign-zone-planner-2026-09-03.md BEFORE coding. Owner is
   reachable; ask if genuinely blocked, otherwise proceed with the
   documented recommendation.
3. Build A (model+API) → tests → B (UI) → browser/curl e2e → full suite →
   s64 gate.
4. Deploy (pnpm -r build, kill :8099 pid, verify 200 + login + Tampa zone
   flow as manager and as Joe).
5. Write .hermes/campaign-zone-planner-2026-09-03.md (design, endpoints,
   migration notes, residual risks) and update
   .hermes/session-handoff-2026-09-02.md with a pointer.
6. Commit with a descriptive message, push.
7. End by asking the owner: team-61 rename choice, and whether to carve
   Tampa 33647 into real zones now (name them together) or leave the full
   zone for Joe's first field day.

## Environment facts (carryover)

- Frontend rebuild: pnpm --filter ./artifacts/sales-outreach run build, then
  restart app (supervisor).
- Root typecheck: pnpm run typecheck (libs + api-server + sales-outreach +
  scripts). Keep clean after every file.
- Logs: /var/log/route-blitzer.log (pino JSON; client errors = level 50).
- Rollout phases: P1 FL GA PA MD IL OH; P2 VA CO CA NY NJ; P3 TX SC NC AL.
  MN dev/test only. Adapter registry: Hennepin/Blair/Hillsborough seeded;
  import:market now creates campaigns in 'ready' with regions + verified
  breakdown (activates cleanly — proven on 363).
- Multi-team guard: backfillRouteEricaTeam sweeps all users into team 1 at
  boot — MUST NOT run once team #2 exists (S66 audit residual #2). A second
  company/team is NOT safe until that's redesigned.
- Owner is testing live with real accounts (jb@trustmvs manager, Joe Birdo
  rep). Prod DB = blitz_test; treat every row as real data. No shortcuts,
  no manual fixes to live rows without documenting them.
