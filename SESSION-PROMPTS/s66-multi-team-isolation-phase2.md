Session 66 Prompt — Multi-team isolation: finish Phase 2 of S62 (Workstream D)

Continuation of the Route Blitzer rollout-prep track. S62 (2026-09-02, earlier
today) shipped Phase 1 and ran out of iterations mid-Phase-2. This session
finishes the multi-team isolation work, then wraps the day. It is a FIX
session, not a report session.

## Live state at session start (verify all before building)

- Repo: /root/projects/route-blitzer, branch main. HEAD should be efb97e7
  ("feat: county adapter registry + import-market engine"). Confirm with
  git log --oneline -3 AND confirm `git status` — there are UNCOMMITTED
  working-tree changes from S62's interrupted Phase 2 (see below). Do not
  blindly stash or revert them; they are deliberate, half-finished fixes.
- Production: https://route-blitzer.trustmvs.com (:8099 supervised,
  /usr/local/bin/route-blitzer-supervise). Restart = kill the node pid;
  supervisor revives in ~2s. PRODUCTION IS STILL RUNNING THE PRE-S62 CODE —
  nothing from S62 has been built or deployed yet.
- DB: route_blitzer_blitz_test (local postgres, unix socket).
  - 6 users, 2 campaigns: 242 (MN Excelsior, active, 6,640 homes, 1 zone #98,
    1 neighborhood #325) and 312 (Route Erica Atlanta Prototype, completed,
    0 targets — owner's own wizard test 2026-09-01 ~21:35 UTC using a wrong
    ZIP 55331/GA; harmless, inert, leave unless owner says otherwise).
  - ALL PASSWORDS WERE ROTATED 2026-09-02. New creds live ONLY in
    /root/.route-blitzer-credentials-2026-09-02.txt (root-only, 0600).
    Old documented passwords (incl. jb@trustmvs / Blitzer2026!) are 401-dead,
    verified on local and prod. jb@trustmvs and Erica Torres have
    must_reset=true (they set their own at next login). NEVER write these
    into any committed file — burned credentials in git history is why we
    rotated. Login for e2e testing: use the temp password for jb@trustmvs
    from that file; must_reset will force the change-password flow — handle
    it in the test script or reset must_reset=false for the session and
    re-set it after.
- Erica is ON HOLD until this session's fixes land + verify green. That is
  the whole point of this session.

## S62 Phase 1 recap (context, already done, do not redo)

- scripts/src/market-adapters.ts + scripts/src/import-market.ts: the county
  adapter registry + `pnpm import:market` engine (Hennepin/Blair/Hillsborough
  seeded). Hennepin 55331 dry run reproduced campaign 242 exactly
  (matched=6640/6640, stale=0, would-insert=73 = real new construction in
  the live county layer since 202608). Hillsborough 33647 dry run: 17,442
  SFR homes, real situs addresses, via SWFWMD/FDOR layer 71
  (PARUSECODE='001' AND DORUSECODE=1 AND NO_RES_UNITS=1 — '001' is this
  county's SFR code, NOT the DOR-generic '010'). No --apply was run.
- OPEN OWNER DECISION (do not apply without asking): which Tampa ZIP(s),
  campaign name, and whether to --apply now or leave the dry run as the
  deliverable. Surface this at the end of the session if not raised before.
- Tampa campaign shape when approved: clone template 242 (HVAC offer_only +
  solar targeting), marketCity=Tampa, marketStateCode=FL, timezone
  America/New_York, region rows state_code=FL.

## The unfinished work: S62 Workstream D (multi-team isolation)

Audit is DONE (findings below, from S62's read-only timebox). Fixes are
~30% applied in the working tree. Finish them.

### Working tree state (uncommitted)

- NEW FILE artifacts/api-server/src/lib/team-scoping.ts — helpers:
  campaignBelongsToTeam, campaignIdsForTeam, campaignScopeCondition,
  visibleNeighborhoodIdsForTeam. Design contract for ALL fixes:
  campaign-scoped rows (blitz_campaign_id set) are visible/writable only by
  the owning campaign's team; campaign-NULL rows are a shared legacy pool
  (documented residual risk — migrate legacy rows before team #2 onboarding,
  or accept as shared). When session has no team (legacy auth), behavior
  unchanged (helper returns undefined/unscoped).
- MODIFIED artifacts/api-server/src/routes/manager.ts — zone owner/boundary
  PATCH routes now call requireTeamWritableLegacyZone(zoneId, req.teamId):
  zone-not-found 404, cross-team campaign zone 404 (existence not leaked),
  same-team campaign zone keeps the 409 CAMPAIGN_ZONE_SCOPE_REQUIRED
  redirect, legacy zone passes. boundary-preview 409-guard NOT yet added.
- TYPECHECK HAS NOT RUN SINCE THESE EDITS. Run
  `pnpm run typecheck` FIRST THING — fix anything it finds before continuing.

### Audit findings still to fix (P0s unless noted)

All in artifacts/api-server/src. "Legacy" = rows with NULL campaign link.

1. lib/zones.ts buildManagerZoneRows + buildLegacyCompatibleZoneRows:
   accept teamId option; campaign zones filtered to team's campaign ids
   (campaignIdsForTeam), legacy zones stay visible. THIS IS THE NEXT EDIT —
   S62 was interrupted exactly here (options include zoneIds, planningScopeKey,
   ownerRepUserId). Then thread through callers:
   - routes/manager.ts GET /manager/zones (pass req.teamId)
   - routes/manager.ts GET /manager/territory → buildManagerTerritoryRows:
     scope via visibleNeighborhoodIdsForTeam (exclude other teams' targeted
     neighborhoods; include team's + untargeted legacy)
   - routes/neighborhoods.ts GET /my-zones (buildCompatibleManagerZoneRows
     already takes ownerRepUserId; ensure zone rows respect team scope)
2. routes/homes.ts:
   - GET /homes list: when req.teamId set, add campaignScopeCondition(
     homesTable.blitzCampaignId, teamCampaignIds, true) for managers (reps
     already scoped by assignment). GET /homes/:id: fetch home, then if
     home.blitzCampaignId set require campaignBelongsToTeam else 404.
   - GET /homes?campaignId=N: currently trusts the query param with NO
     requireReadableCampaign check (visits + neighborhoods/:id DO check) —
     add the same check (context from req, 404 on foreign campaign).
3. routes/neighborhoods.ts:
   - GET /neighborhoods list: managers get all rows today. Scope with
     visibleNeighborhoodIdsForTeam (reps keep assignment scoping).
   - POST /neighborhoods + PUT /neighborhoods/:id: currently mass-assignment
     of the whole body, no role guard (any rep can write!). Add requireManager
     + a field allowlist (name, city, zip, county, startAddress, notes …).
     P1 but mechanical — do it.
4. routes/home-visits.ts GET /visits: managers see ALL teams' visits today
   (repName/userId scope only applies to reps). Add campaign-scope overlay
   for managers when req.teamId set: visits where blitzCampaignId in team
   campaigns OR (blitzCampaignId IS NULL AND neighborhood not claimed by
   another team's campaign) — reuse visibleNeighborhoodIdsForTeam for the
   legacy half. Keep explicit campaignId filter behavior.
5. routes/manager.ts invites: resend + delete fetch invite by id with NO
   team check — add eq(invitesTable.teamId, req.teamId) (404 on mismatch).
   Creation and listing are already team-scoped. P1.
6. Do NOT touch backfillRouteEricaTeam in this session (it sweeps all users
   into team 1) beyond noting it: add a guard comment + audit-doc entry
   "must not run once a second team exists; index.ts boot calls it" — a real
   multi-team backfill design is next-session work.

### Regression test (mandatory, part of the P0 definition)

Add artifacts/api-server/tests/multi-team-isolation.test.ts, pattern from
tests/manager-zones.test.ts / team-foundation.test.ts (node:test, real app
server on ephemeral port, DATABASE_URL guard, disposable users tagged with
a session TAG, cleanup in after()). Two workspaces/teams, two managers, two
campaigns (one per team, distinct neighborhoods + a couple of homes each),
plus one legacy campaign-NULL zone/neighborhood. Assert:
- cross-team campaign reads 404 (GET /blitz-campaigns/:id, territory, zones)
- cross-team manager surface: manager A's /manager/zones does NOT list team
  B's campaign zones; /manager/territory excludes B's neighborhoods;
  GET /homes/:id of B's home 404s; GET /visits (manager A) excludes B's visits
- cross-team writes 403/404: PATCH /manager/zones/:id/boundary on B's
  campaign zone 404s; PATCH on B's legacy-zone attempt stays 404/409-correct
- same-team happy path still 200 (isolation must not break the owner flow)
- POST /neighborhoods as a rep 403s
Run: `pnpm --filter @workspace/api-server test` — FULL suite green, no skips
beyond the existing DATABASE_URL guard.

## Session flow

1. Verify state (git log/status, typecheck the working tree, quick prod 200).
2. Finish fixes 1-5 above in order; typecheck after each file.
3. Write the regression test; run the full api-server suite.
4. pnpm run typecheck (root) clean; s64 browser check
   `pnpm exec tsx scripts/src/s64-zone-planner-browser-check.ts` 11/11 PASS
   (mandatory gate; it exercises territory + zone planner as manager — watch
   for scoping regressions there, esp. legacy zone visibility).
5. Build + deploy: pnpm -r build (or per-artifact), kill node pid on :8099,
   supervisor revives, confirm 200 local + prod, login works with rotated
   creds, spot-check manager territory/zones still render (curl the APIs
   with a manager session).
6. Write .hermes/multi-team-audit-2026-09-02.md: per-endpoint severity
   (P0/P1/P2), what was fixed + commit hash, residual risks (legacy shared
   pool, backfill sweep, boundary-preview preview leakage if unfixed,
   /homes legacy rows cross-team readable, single-active-campaign-per-workspace
   partial index implication for multi-team).
7. Commit all (including S62's uncommitted team-scoping work) with a
   descriptive message; push. Update .hermes/session-handoff-2026-09-02.md
   (create if missing — S62 never wrote one): what shipped across the day
   (Phase 1 engine, password rotation, Phase 2 fixes), what remains (Tampa
   --apply decision, backfill redesign, Phase 3 UX seam: empty-territory
   copy + marketCity wizard field), adapter-registry state.
8. End by asking the owner the Tampa --apply question if not already answered.

## Environment facts

- Frontend rebuild: pnpm run build inside artifacts/sales-outreach, restart app.
- Logs: /var/log/route-blitzer.log (pino JSON). Client errors = level 50
  "Route Blitzer client error".
- Disk was 91% — /root/.cache and pnpm store are the safe wins if needed.
- Rollout plan: Phase 1 FL GA PA MD IL OH; Phase 2 VA CO CA NY NJ; Phase 3
  TX SC NC AL. MN is dev/test only, NOT a rollout target.
- mn55331-zip-campaign.ts and import-altoona-detached-residential.ts remain
  in the tree as historical provenance; import-market.ts supersedes both.
