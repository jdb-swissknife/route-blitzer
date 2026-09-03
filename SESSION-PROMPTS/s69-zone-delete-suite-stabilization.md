Session 69 Prompt — Zone DELETE API, prod fixture purge, suite stabilization

Continuation of the Route Blitzer rollout-prep track. S68 (2026-09-04,
f4679d6) shipped rep zone shading (owner-verified live as Joe Birdo, zone
255 "Tampa 33647 — Joe Test Zone", 620 violet homes), healed the
appointments schema drift (handoff_* columns never applied — every booking
500'd; prod had ZERO appointments), and reworked the unassigned-closer
manager alert (team-scoped, auto-resolving, persistent "N to assign" nav
badge). This session closes the S68 follow-ups.

## Live state at session start (verify before building)

- Repo: /root/projects/route-blitzer, branch main. HEAD f4679d6. Prod
  https://route-blitzer.trustmvs.com (:8099 supervised, restart = kill pid).
- DB: route_blitzer_blitz_test = PROD. Campaign 363 (JB Tampa test, team 61),
  neighborhood 477, 17,442 homes. Zones: 152 Full Zone (Joe, no boundary),
  255 Joe Test Zone (#7c3aed, 620 homes, owner 1045). zone_homes = 620.
- Users: jb@trustmvs (493, manager), Erica Torres (682, manager,
  must_reset), Joe Birdo (1045, rep, username "Joe Birdo" — no email).
- Suite baseline after S68: 132 tests / 100 pass / 15 fail / 17 cancelled.
  s64 browser gate 11/11.

## A. Zone DELETE API (P0)

No delete route exists; S67 removed the owner's test zone via direct SQL.
Build DELETE /api/blitz-campaigns/:id/zones/:zoneId:
- requireTeamManager + requireCampaignZone (team-scoped 404), manager-only.
- Hard delete in one transaction (S67 precedent: zone 206 was fully
  removed): zone_homes CASCADE, zone_neighborhoods CASCADE, then the zone
  row. Leave neighborhood_assignments intact (they are access grants the
  manager controls separately) — document this.
- Returned payload: the updated campaign zone list (same shape as POST
  boundary returns the zone).
- Tests (tests/zone-delete.test.ts, S67/S68 patterns): manager deletes a
  drawn+sliced zone → 200, zone gone, zone_homes gone, homes revert to
  unsliced visibility (rep sees them via whole-neighborhood rule), tint
  payload empties for the owner; rep 403; foreign manager 404; deleting a
  zone with no boundary works; deleting a zone another rep owns works
  (manager authority); sort_order reuse after delete works (create a new
  zone with the same sortOrder — must not violate zones_scope_sort_order_uq).
- UI: Delete button on zone cards in the planner buckets (territory.tsx
  ZonePlanningBuckets) with a confirm; invalidate zones + homePoints
  queries on success.

## B. Prod fixture-manager purge (hygiene)

16 leaked test-fixture users (Slice 4 Manager S4-*, Manager A/B S66-*)
from test runs whose cleanup failed. They no longer receive alerts
(S68b team-scoping) but pollute the user table and rosters. One-off purge:
delete team_member_status_events, team_memberships, then users. Verify
count 0 after. Record in the audit doc. NEVER touch real users 493/682/1045.

## C. Suite stabilization (the 5 pre-existing failure families)

Baseline failures (names-only, from /tmp/s68-suite2.txt):
1. coaching-admin CRUD: 13 tests, all 401 !== expected — login/auth path.
2. agent coaching-context: 9 tests (resolution + compilation).
3. agent-events repId scoping: 6 tests.
4. campaign-scoped route generation: 2 tests.
5. team-foundation: 3-4 (400 !== 200 at :300 invite path; parallel-run FK
   race in backfillRouteEricaTeam sweep).
6. return-visit authorization: 1 test.

Rules: fix at the SOURCE (a real auth/middleware/schema bug helps prod,
not just tests). Do not weaken assertions. Run each file SOLO first — the
parallel FK race may mask true state. Anything that turns out to be a
product bug gets the full fix + regression test.

## Session flow

1. Verify state (HEAD, prod 200, zone 255/620 intact, baseline suite).
2. C diagnosis FIRST (shared root cause possible across 401 families).
3. A (DELETE API + tests + UI) → B (purge) → full suite + s64 gate.
4. Deploy (pnpm -r build, kill :8099 pid), prod-verify DELETE as disposable
   manager on a scratch zone, full cleanup.
5. Docs: .hermes/s69-zone-delete-suite-stabilization.md + handoff pointer.
6. Commit, push.

## Environment facts (carryover)

- Multi-team guard: backfillRouteEricaTeam sweeps users into team 1 at
  boot — MUST NOT run once team #2 exists. Scratch e2e servers use the
  app WITHOUT boot backfills (scripts-tmp/s68-e2e-server.ts pattern).
- Prod DB = blitz_test. No shortcuts; document every manual row change.
- Tests: cd artifacts/api-server && DATABASE_URL=... SESSION_SECRET=...
  ../../node_modules/.bin/tsx --test tests/*.test.ts
- PWA removed; /sw.js is a server kill switch. s64 gate must stay 11/11.
- Joe tests on mobile Safari; owner tests live as jb@trustmvs + Joe Birdo.
