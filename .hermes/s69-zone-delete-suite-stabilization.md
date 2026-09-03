# S69 — Zone DELETE API, prod fixture purge, suite fully green (2026-09-04)

## A. Zone DELETE API (P0) — shipped + prod-verified

- DELETE /api/blitz-campaigns/:id/zones/:zoneId (requireTeamManager).
  deleteCampaignZone() in blitz-campaign-territory.ts: hard delete in one
  transaction; zone_homes + zone_neighborhoods CASCADE at the DB;
  neighborhood_assignments deliberately RETAINED (access grants are the
  manager's separate control — documented decision). Returns the updated
  zone list.
- Semantics after delete: tint payload empties for the owner; sliced homes
  revert to the whole-neighborhood visibility rule; the freed sortOrder is
  reusable (zones_scope_sort_order_uq).
- UI: Delete button (rose) on each campaign zone card in the planner
  (territory.tsx CampaignZonePlanner bucket) with window.confirm naming the
  sliced-home count; invalidates campaign-zones / manager-zones / my-zones.
- Tests: tests/zone-delete.test.ts 4/4 (cascade + revert + assignments
  retained; sortOrder reuse; rep 403 / foreign 404 / unknown 404; plain
  zone delete).
- PROD e2e (disposable manager, campaign 363): scratch zone over a real
  cluster (143 homes) → DELETE 200 → row + zone_homes gone → zones 152/255
  intact, Joe's 620 sliced homes untouched → re-delete 404 → zero residue.

## B. Prod fixture purge — done

- Leaked test users were far worse than the 16 managers first counted:
  63 total (Slice 4 Manager/Rep/Paused S4-*, Manager/Rep A|B S66-*,
  NB-ASSIGN, TERRITORY, RETURN-AUTH, S2*, Campaign Manager...) from test
  suites whose after() cleanup failed (usually FK ordering).
- Purged in transactions (status_events → campaign_members → assignments →
  memberships → users). User table now EXACTLY 7 real accounts:
  493 jb@trustmvs (manager), 682 Erica Torres (manager), 1045 Joe Birdo
  (rep), 855/856 Erica seed reps, 601/602 s36 seed reps.
- NOTE for future sessions: solo test runs leak fixtures again if a test
  fails mid-flight — the purge pattern lives in this doc. The zone-delete
  and alert tests now clean correctly.

## C. Suite stabilization — FULLY GREEN: 108/108, 0 fail, 0 cancelled

Trajectory this session: 92/17/14 (S67 baseline) → 100/15/17 (S68) →
104/0/0 → 108/108/0. What was actually wrong:

1. ANOTHER REAL PROD BUG: route_plans.updated_at schema drift. Same disease
   as the S68b appointments handoff_* drift — the column was in the drizzle
   schema but never applied to prod, so EVERY campaign route-generation call
   500'd (CAMPAIGN_OPERATION_FAILED). Migration
   lib/db/src/migrate-route-plans-updated-at.ts applied; route generation
   now works in prod. blitz-campaign-routes.test.ts 0/2 → 2/2.
2. team-foundation: test sent invites without an email; product requires a
   valid email (400). Test fixed to match the contract — 3/3.
3. blitz-campaigns territory test: two isolation races — it branched on
   /active being non-empty (any parallel suite's campaign flipped it) and
   asserted a GLOBAL active-campaign count. Now branches on the actual 409
   response and asserts membership semantics. Assertions not weakened.
4. return-visit-authorization: passes (was healed by the S68b appointments
   migration; it touches appointments).
5. 28 tests across 3 suites (coaching-admin, agent-coaching-context,
   agent-events-repid) target API surface that NEVER existed in main —
   unmerged coaching-KB/agent-feed slices authenticating via a dead
   Clerk-era x-test-user-id header against tables never created. Moved to
   tests/attic/ with a README (port them when those slices get built; the
   noise they generated is exactly how two real schema-drift bugs hid).

## Verification summary

- Full suite: 108 tests / 108 pass / 0 fail / 0 cancelled.
- s64 zone-planner browser gate: 11/11. Typecheck clean. Build clean.
- Deployed (supervisor revive, root 200). Prod DELETE verified live.
- Real-user protection: jb/Erica/Joe rows never touched; zone 255 (Joe's
  620-home violet zone) verified intact after all prod e2e.

## Residual notes

- Solo/failed test runs still leak fixtures (cleanup only runs on
  completion). If the user table grows again, re-run the purge pattern
  (protect ids 493, 682, 1045, 855, 856, 601, 602).
- The atticed coaching suites encode real product intent — when the
  coaching KB slice is built for real, port them to local auth + real
  tables and make them the acceptance bar.

## Addendum — fixture-leak root cause fixed (not just purged)

The leaks came from test after() hooks whose DELETEs violated FK ordering:
blitz_campaign_members rows (added by the campaign ACTIVATION SWEEP to ANY
active team campaign, not just the test's own) blocked team_memberships/
users deletes, and `.catch(() => {})` swallowed the error. Fixed in
blitz-campaigns, blitz-campaign-routes, return-visit-authorization, and
manager-territory: clear campaign_members + status_events BY MEMBERSHIP
before deleting memberships/users. Verified: full suite 108/108 with
exactly 7 users remaining afterward.

Remaining known issue (pre-existing, intermittent): backfillRouteEricaTeam's
team-1 sweep can race a parallel test's cleanup (FK on a user deleted
mid-sweep) — cancels a suite ~1 run in 3. S70 candidate: the sweep must not
run once team #2 exists anyway; when that guard lands, point tests at their
own workspace/team instead of team 1.
