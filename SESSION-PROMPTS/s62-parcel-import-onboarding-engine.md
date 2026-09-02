# Session 62 Prompt — Parcel Import as the National Onboarding Engine (Georgia/Tampa rehearsal)

Continuation of the Route Blitzer rollout-prep track (S61+). Owner objective:
Erica onboards teams and reps NATIONALLY (16 states, 3 phases; phase 1 = FL,
GA, PA, MD, IL, OH). The app must be usable in any state. Market identity is
now data-driven (commit 05cd1ba): headers, map centers, and default campaign
all derive from the team's own campaign data, not the build config.

## Live state at session start (verify all before building)

- Repo: /root/projects/route-blitzer, branch main, HEAD 05cd1ba, deployed and
  healthy on https://route-blitzer.trustmvs.com (:8099 supervised).
- DB: route_blitzer_blitz_test (local postgres, unix socket). Post-purge
  state: 6 users, 1 campaign (242 "MN 55331 Excelsior Field Test", active,
  settings marketCity=Excelsior marketStateCode=MN, region zip 55331/MN),
  1 zone (98, 15-pt user ring, 1 membership), 1 neighborhood (325), 6,640
  homes (Hennepin County GIS parcels, all with coordinates).
- Login for testing: jb@trustmvs / Blitzer2026! (manager). Reps: "Erica Rep 1"
  / EricaRep1-2026!, "Erica Rep 2" / EricaRep2-2026!. ALL PASSWORDS ARE BURNED
  (committed in handoff files in git history) — rotate before real field use.
- e2e regression: `pnpm exec tsx scripts/src/s64-zone-planner-browser-check.ts`
  from repo root; 11/11 PASS is the gate. NOTHING SHIPS WITHOUT IT GREEN
  (process rule established after the 500 incident, 2026-09-02).
- Verified counter behavior (S63): boundary-preview counts real homes inside
  the drawn ring (doorsSource "in_ring_homes"); full-Excelsior ring = 1 nb /
  3,893 homes. Degenerate/sliver rings rejected client+server (min area
  ~1 hectare). zone_neighborhoods_zone_membership_uq is now a PARTIAL unique
  index (WHERE revoked_at IS NULL) — aligned with the drizzle schema; do not
  regress this.

## The gap this session closes

Creating a campaign is a solved 5-minute manager flow (Campaigns wizard
collects ZIPs, state code, market fields, products, team). LOADING HOMES is
not: today it is a hand-written per-market script. The proven template is
scripts/src/mn55331-zip-campaign.ts (Census TIGERweb ZCTA boundary → county
GIS ArcGIS parcel query filtered to single-family detached → homes rows with
parcel polygons + centroid coords → neighborhood + campaign + target wiring,
pattern-matched from import-altoona-detached-residential.ts).

Goal: turn that script into a REPEATABLE onboarding operation, rehearsed
end-to-end on a real Phase-1 market (Tampa FL / Hillsborough County is the
owner-suggested rehearsal; Georgia is Erica's expected first real market).

## Session phasing (owner-approved; commit at every phase boundary)

Work the phases IN ORDER. At each boundary: run the verification gates that
apply so far, commit + push, update the handoff's "shipped" section. If the
session runs long or breaks, stopping at a phase boundary is always safe.

- PHASE 1 — Import engine + Tampa rehearsal (Workstreams A + B). The Phase-1
  market enabler. Exit criteria: Hennepin dry-run reproduces 6,640 with zero
  deltas; Hillsborough adapter dry-run sane; owner decision on --apply
  recorded (apply only with explicit approval).
- PHASE 2 — Multi-team isolation (Workstream D). Exit criteria: audit doc
  written; P0s fixed with two-team regression test; full api-server suite
  green.
- PHASE 3 — Onboarding UX seam (Workstream C). Exit criteria: empty-state
  copy shipped; marketCity wizard field shipped. Skippable without guilt if
  Phases 1-2 consumed the session.

## Workstream A — county adapter registry (the "open a state" engine)

1. Generalize mn55331-zip-campaign.ts into a parameterized importer,
   scripts/src/import-market.ts, driven by a REGISTRY of county adapters:
   { state, county, parcelLayerUrl, fields: {parcelId, addressNumber,
   streetName, city, zip, buildYear, marketValue, centroidLat, centroidLng,
   rings}, singleFamilyFilter, sourceLabel }. Seed the registry with the two
   PROVEN adapters (Hennepin MN from the 55331 script; Blair PA from the
   Altoona script) so the abstraction is derived from reality, not guesswork.
2. CLI shape: `pnpm import:market --state MN --county Hennepin --zip 55331
   [--campaign-id N | --new "Name"] [--apply]` — dry-run default, --apply
   writes. Guard DATABASE_URL like the existing scripts do.
3. Idempotency: re-running an import must not duplicate homes (match on
   normalized address + zip, like the existing scripts). Dry-run prints
   fetch counts + sample rows + validation, applies nothing.

## Workstream B — Tampa rehearsal (prove the engine on Phase 1)

1. Discover Hillsborough County FL parcel ArcGIS endpoint (county GIS or
   Florida statewide parcel service; Hillsborough publishes an ArcGIS
   REST service — find the parcels layer, its field schema, and the
   single-family/residential filter equivalent to FEATURECODE=501).
2. Add the adapter to the registry. DRY RUN FIRST: verify ZIP boundary from
   Census TIGERweb, parcel counts sane (expect tens of thousands per ZIP),
   sample addresses look real.
3. Owner decision point BEFORE --apply: which Tampa ZIP(s) and whether to
   create the campaign now or leave the dry run as the deliverable. ASK.
4. If applied: create campaign "Tampa FL <zips> Field Test" (or owner-chosen
   name) with marketCity=Tampa, marketStateCode=FL, region rows with state
   code FL, HVAC targeting (match Excelsior 242's shape). Verify the manager
   flow on it: territory page header says Tampa, FL + the ZIPs; maps center
   on Tampa; draw a zone, counter counts real homes, save, membership.

## Workstream C — onboarding UX seam (small, only if A+B land cleanly)

The campaign wizard (campaigns.tsx) already collects ZIPs + stateCode. Two
gaps between wizard and loaded territory:
1. The empty-territory state ("No campaign neighborhoods loaded") should say
   WHAT HAPPENS NEXT in ops terms: territory loading is an operator action —
   either link a "request territory load" affordance (writes a row / notifies)
   or state plainly "your team lead is loading homes for these ZIPs".
2. marketCity has no wizard field (stateCode does; city comes only via API).
   Add a City input next to the state field on the Region step so managers
   self-serve the market label that now drives headers.

## Workstream D — multi-team scoping audit AND fixes (first-class; do not skip)

Erica onboards MANY teams on one deployment. This is now a build workstream,
not a report. Order of operations:

1. AUDIT (timeboxed 45 min, read-only): map every manager/rep data path to
   its scoping mechanism. Key spots:
   - blitz-campaigns routes: contextFromRequest carries workspaceId/teamId —
     confirm requireCampaignInContext / requireRepReadableCampaign enforce it
     on EVERY route, not just some.
   - manager.ts zone/territory/home reads: these predate the campaign
     context. Check whether they filter by the session's team at all or
     implicitly trust single-team data (likely the weakest seam).
   - neighborhoods.ts / homes.ts / home-visits.ts: same question.
   - invites: scoped to team? Can manager A invite into team B? Can a rep
     enumerate users outside their team via any /api/team surface?
   - Login backfill: s64's cleanup shows login writes team_memberships +
     blitz_campaign_members — verify a login can only create membership in
     the correct team.
2. FIX what the audit finds, prioritized by exploitability:
   - P0 (fix in-session): any endpoint letting one team read/write another
     team's campaigns, zones, homes, visits, or users. Fix pattern: derive
     teamId/workspaceId from the session (never the request body), add the
     where-clause, add a regression test that creates two teams and asserts
     cross-access 403/404.
   - P1 (fix in-session if mechanical): invite scoping, user enumeration.
   - P2+ (list only): defense-in-depth items, note for next session.
3. TEST: add a two-team isolation test to the api-server suite (pattern:
   scripts' disposable-user harness; two managers, two teams, one campaign
   each; assert cross-team reads 404/403 and writes 403). Run the full
   api-server test suite (`pnpm --filter @workspace/api-server test`).
4. Write findings + fixes to .hermes/multi-team-audit-2026-09-02.md
   (severity, endpoint, fix commit, residual risks).

## Verification (all must pass before calling it done)

1. pnpm run typecheck clean; api-server + sales-outreach builds clean.
2. s64 browser check 11/11 PASS (mandatory gate).
3. Import engine: Hennepin dry-run reproduces current counts (6,640 homes,
   0 deltas vs existing rows — proves idempotent matching).
4. Tampa dry run: sane counts, real sample addresses, no apply without
   explicit owner approval.
5. Multi-team isolation: two-team regression test added and passing; full
   api-server suite (`pnpm --filter @workspace/api-server test`) green;
   audit doc written with severities and fix commits.
6. Restart :8099 (kill node pid; supervisor revives), confirm 200 local+prod.
7. Commit to main with descriptive message; push. Update
   .hermes/session-handoff-2026-09-02.md (new day's handoff) with what
   shipped, what remains, and the adapter-registry state.

## Environment facts

- Production = supervised :8099 via /usr/local/bin/route-blitzer-supervise.
  Restart = kill the node pid; supervisor revives in 2s.
- Frontend rebuild: pnpm run build inside artifacts/sales-outreach, restart app.
- Logs: /var/log/route-blitzer.log (pino JSON). Client errors surface as
  level 50 "Route Blitzer client error" entries — check these when the owner
  reports Safari oddities (e.g. stale sw.js registration noise, harmless).
- Disk at 91% — /root/.cache and pnpm store are the safe wins if needed.
- Rollout plan reference: /root/Downloads/ChatGPT Image Sep 2, 2026,
  09_30_54 AM.png (Phase 1 FL GA PA MD IL OH; Phase 2 VA CO CA NY NJ;
  Phase 3 TX SC NC AL).
- Minnesota was a dev/test market only — do not treat MN as a rollout target.
