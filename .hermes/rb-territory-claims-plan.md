# Campaign Territory & Attribution — Build Plan

Date: 2026-08-29
Owner: JB
Status: Approved (analytics-first priority)
North star: every operational change must preserve or enrich the Virtualitics-style
analysis objective — canonical identities, clean treatment attribution, observation
windows, provenance — per FIELD-SALES-OS-GOAL.md and the S28 Chief-of-Staff decision
intelligence layer.

## Core design decision (approved)

Replace "one active campaign per workspace" (`blitz_campaigns_workspace_active_uq`)
with a **scoped non-overlap rule**: multiple campaigns may run concurrently in a
workspace, but two active campaigns may never claim the same neighborhood.
Overlapping the same doors is allowed only as a declared experiment with arm labels.

Why this is analytically *better* than the single-campaign lock:
- n>1 campaigns enable campaign-level effect estimation (offer mix, targeting
  profile, duration) instead of n=1 anecdote.
- Rep skill can be separated from territory quality via campaign fixed effects.
- Observation windows become per-campaign pre/post periods.
- The Chief-of-Staff briefs gain comparison questions ("this campaign paces 30%
  below the last one in the same market").

## Slice 1 — Territory claim ledger (attribution foundation) ← START HERE

The claim record IS the attribution timeline.

### Schema

New table `campaign_territory_claims`:
- id serial PK
- workspace_id int NOT NULL
- campaign_id int NOT NULL REFERENCES blitz_campaigns(id)
- neighborhood_id int NOT NULL REFERENCES neighborhoods(id)
- claim_type text NOT NULL DEFAULT 'primary'  -- 'primary' | 'experiment_arm'
- experiment_label text NULL                  -- arm name when experiment
- claimed_at timestamptz NOT NULL DEFAULT now()
- released_at timestamptz NULL                -- set on pause/complete/target removal
- release_reason text NULL                    -- 'paused' | 'completed' | 'target_removed'
- UNIQUE (workspace_id, neighborhood_id, campaign_id)

Live claim = released_at IS NULL.
Partial unique index: UNIQUE (workspace_id, neighborhood_id) WHERE released_at IS
NULL AND claim_type = 'primary' — exactly one live primary claim per neighborhood
per workspace. Experiment arms bypass via claim_type.

Drop: `blitz_campaigns_workspace_active_uq`.

### Behavior changes

- `buildCampaignTargets`: no change (targets are campaign-local analysis rows).
- `activateCampaign`: in one transaction —
  1. find conflicting live primary claims on this campaign's non-stale targets
     from OTHER campaigns in the workspace → 409 TERRITORY_CLAIMED listing the
     owning campaign names (actionable error for the manager);
  2. insert claims for all non-stale targets;
  3. set status active (old 23505 catch removed).
- `transitionCampaignStatus(paused)`: release this campaign's live claims
  (release_reason='paused'). Reactivation re-claims (another campaign may have
  taken the territory meanwhile → same 409 with owner names).
- `transitionCampaignStatus(completed)`: release with reason 'completed'.
- Claim history is append/release only — never rewritten. This gives the
  analytics layer "which campaign treatment did door X receive, when" as pure
  data, no inference.
- `resolveActiveCampaignForVisit`: already joins membership+target+active+dates
  — add claim liveness to the join as defense-in-depth (visit attributable only
  while the campaign's claim on that neighborhood is live).

### API surface (new, read-only)

- GET /api/blitz-campaigns/:id/claims — claim list + release history for one campaign
- GET /api/territory-claims?neighborhoodId=N — claim timeline for a neighborhood
  (feeds the map UI conflict highlight + analytics provenance)

### Tests (extend blitz-campaigns.test.ts patterns)

1. activate campaign A (zip X) → claims created, status active.
2. activate campaign B (zip X, same workspace) → 409 TERRITORY_CLAIMED, error
   names campaign A.
3. activate campaign B (zip Y, no overlap) → 200. Two active campaigns coexist.
4. pause A → claims released. Now B can add zip X targets and activate → 200.
5. complete A → release reason recorded; claim timeline shows both episodes.
6. attribution: visit during A's claim window attributes to A even after A
   completes (historical claims prove treatment).
7. legacy: visits with no campaign context remain null-scoped (unchanged).

### Migration gating

Hand-written migration script `lib/db/src/migrate-campaign-claims.ts` following
migrate-zones.ts conventions (CREATE TABLE IF NOT EXISTS, CREATE UNIQUE INDEX IF
NOT EXISTS, DROP INDEX IF EXISTS). Apply to route_blitzer_blitz_test first, then
production DB after JB approval. Backfill: for the single existing active
campaign (if any) per workspace, insert claims from its non-stale targets so the
new non-overlap rule starts true.

## Slice 2 — Map-first campaign building (draw territory)

- TerraDraw on MapLibre (polygon + tap modes), manager-only editor on Territory
  page ("Zone planner" mode).
- zones.boundary GeoJSON column; zone membership derived: neighborhood centroid
  in boundary, intersection-area >50% tiebreak; manual override table preserved.
- Live counter while drawing: "≈N doors · ~D rep-days · K neighborhoods" from
  existing estimatedKnocks + target_doors_per_rep_day.
- Drawn selection defines campaign targets (feeds Slice 1 claims on activation).
- Conflict shading: neighborhoods live-claimed by another active campaign render
  hatched with owner name — the map shows WHY activation would 409.

## Slice 3 — Small-team quick start

- One-screen quick campaign: name, product, dates (default 2 weeks), region =
  GPS + 5mi radius (configurable). Creates draft → builds targets → manager (or
  owner-rep role) activates; Slice 1 claims enforce non-overlap automatically.
- Optional campaign setting `autoApproveAccessRequests` for solo/small teams.
- No special status lane needed — multi-active makes quick-starts first-class.

## Slice 4 — Analytics readiness checklist (applies to every slice)

Each slice must keep true:
- [ ] every outcome event (visit/appointment/handoff) carries campaign_id from
      the live claim at event time
- [ ] claim ledger answers "which treatment did this door receive, when" without
      inference
- [ ] no silent rewrites of history (append/release only)
- [ ] observation windows derivable per campaign (start/end + claim episodes)
- [ ] experiment overlaps only exist with explicit arm labels

## Slice 5 — Capacity balancing (later)

Rep-day math from live claims; suggest zone splits; drag neighborhood between
zones rebalances; manager approval queue.

## Open decisions recorded

- Zones persistent across campaigns (team territory borrowed by campaigns) — approved direction, lands with Slice 2.
- Quick-start radius default 5mi — Slice 3.
- Owner role above manager (Owner/Managers/Reps) — separate auth slice, tracked in memory vision, not blocking 1-3.
