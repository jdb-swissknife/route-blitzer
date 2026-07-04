# Route Blitzer Zone Planning Buckets First-Slice Plan

> For Hermes: use subagent-driven-development if executing this later. Implement the smallest slice first. Do not rewrite the whole territory system.

Goal: Make manager assignment practical by introducing 8 colored rep zones as higher-level planning buckets over multiple neighborhoods, while keeping neighborhood visibility and existing rep enforcement underneath.

Architecture: Add a zone planning layer above neighborhoods. Managers assign reps to zones, and the backend syncs zone ownership down into the existing neighborhood assignment model so current rep permissions, visit logging, and neighborhood visibility keep working. On the map, render colored zone overlays derived from grouped neighborhood centroids instead of trying to invent true parcel boundaries.

Tech stack: Postgres + Drizzle, Express, React, TanStack Query, MapLibre GL, one lightweight geospatial helper for hull generation if needed.

---

## Product decisions already locked from John

- Zones are planning buckets, not permanent hard territories.
- One owner rep per zone, with helper/overlap features deferred.
- Workload target is about 75-100 knocks per day.
- The first version does not need manual drag-one-neighborhood rebalance yet.
- The test region should be fully partitioned across 8 reps, then managers can rebalance.

---

## Reality check from live data before building

Tool-grounded snapshot from the live DB:
- 703 total neighborhoods seeded
- 556 routeable neighborhoods in priority/strong/backup tiers
- about 20,355 routeable parcels implied by the existing score breakdown door-volume data

Implication:
- If the app partitions the entire current 6-zip routeable pool into only 8 zones, those zones will be far larger than the desired 2-3 days of work.
- 8 reps x 2-3 days x 75-100 knocks/day = about 1,200 to 2,400 knocks of target workload, not 20,355.

Therefore the first slice must define a test-region scope explicitly.

Recommended phase-1 assumption:
- Partition a manager-approved test region subset, not all 556 routeable neighborhoods.
- Use a subset totaling roughly 1,200 to 2,400 estimated knocks.
- Keep the full six-zip dataset intact underneath for later expansion.

If John later wants all six zips partitioned anyway, that becomes a different product mode: macro-territories, not 2-3 day planning buckets.

---

## Scope of the first implementation slice

This first slice should do only these things:

1. Define 8 named colored zones over a chosen test-region subset of neighborhoods.
2. Assign one owner rep to each zone.
3. Show those zones on the manager territory map as colored overlays plus a side list.
4. Sync zone ownership down to existing neighborhood primary assignments.
5. Leave neighborhood detail, rep visibility, and visit enforcement working through the current neighborhood assignment model.

This first slice should NOT yet do these things:
- no drag-to-redraw zone boundaries
- no single-neighborhood rebalancing UI
- no helper-rep zone permissions UI
- no route-generation rewrite yet
- no automatic optimization beyond initial seed logic

---

## Recommended data model

Keep neighborhoods as the underlying operational unit.

Add two new tables.

### 1. zones

Purpose: manager-facing planning buckets.

Suggested fields:
- id
- name
- color
- owner_rep_user_id nullable
- planning_scope_key text not null
- status text default 'active'
- sort_order integer not null
- created_by_user_id nullable
- created_at
- updated_at

Notes:
- `planning_scope_key` lets the first slice explicitly mark the subset being partitioned, for example `test-region-2026-07-04`.
- Do not over-design versioning yet.

### 2. zone_neighborhoods

Purpose: membership table mapping neighborhoods into exactly one zone within a planning scope.

Suggested fields:
- id
- zone_id
- neighborhood_id
- created_at

Constraints:
- unique(zone_id, neighborhood_id)
- unique(neighborhood_id) for the first slice if only one active scope is supported

Smallest-slice simplification:
- Support only one active planning scope at a time.
- Do not build historical archived scopes yet.

---

## Why the first slice should keep neighborhood assignments underneath

Current production behavior already depends on neighborhood assignments for:
- manager territory visibility
- access requests
- visit logging enforcement
- rep neighborhood access semantics

So the smallest architecture-correct move is:
- zones become the manager planning surface
- neighborhood assignments remain the enforcement surface
- backend sync updates neighborhood primary assignments when a zone owner changes

That avoids breaking working field behavior just to improve manager UX.

---

## Map representation recommendation

Current map data is point-based by neighborhood centroid.
There are no persisted neighborhood polygons in the app today.

So the first slice should render zone overlays as derived shapes, not true parcel boundaries.

Recommended visual approach:
- color every neighborhood marker by zone color
- compute a zone hull polygon from the member neighborhood centroids
- render a translucent fill plus outline for each zone
- show zone label, owner, neighborhood count, and estimated knocks in the side panel

Implementation note:
- Use a small Turf dependency to compute convex or concave hulls from centroids.
- If hull generation is noisy for sparse clusters, fall back to colored point clusters for v1 and add hulls in the same slice only if stable.

---

## Workload metric for the first slice

The app does not currently store an explicit neighborhood parcel-count column.
But the existing `score_breakdown` JSON already carries door-volume detail like `"83 parcels in subdivision"`.

Smallest-slice recommendation:
- Parse estimated parcel count from `score_breakdown` server-side for now.
- Expose it as `estimatedKnocks` or `estimatedDoors` in the manager zone payload.
- Use that for seed balancing and zone summary cards.

Do not add a new normalized DB column in this first slice unless the parsing proves too fragile during implementation.

Follow-up cleanup later:
- promote this to an explicit neighborhood field once the zone workflow is validated.

---

## API design for the first slice

### Extend manager territory data

Preferred approach:
- Keep `GET /api/manager/territory` for neighborhood-level data.
- Add `GET /api/manager/zones` for the new zone view.

`GET /api/manager/zones` should return:
- zones[]
  - id
  - name
  - color
  - ownerRep
  - planningScopeKey
  - neighborhoodCount
  - estimatedKnocks
  - neighborhoods[] with id, name, latitude, longitude, zip, scoreTier, knockScore

### Owner update endpoint

Add:
- `PATCH /api/manager/zones/:id/owner`
  - body: `{ ownerRepUserId: number | null }`

Behavior:
- update the zone owner
- sync all member neighborhoods so their primary assignment matches the zone owner
- leave shared/helper neighborhood assignments untouched for now

### Optional seed endpoint or script

Smallest recommendation:
- do not expose seeding in the UI yet
- create a one-off script to seed the 8 test zones from the chosen scope

---

## Seed strategy for the first 8 test zones

This must be explicit because all six zips are too large for the desired bucket size.

### Step A. Freeze the test-region subset

Create a source-of-truth input file, for example:
- `data/planning/test-region-2026-07-04.json`

That file should define either:
- explicit neighborhood IDs
or
- a reproducible filter plus approved output IDs

Recommendation:
- generate candidate neighborhoods from score and geography
- save the final chosen IDs explicitly so the seed is deterministic

### Step B. Partition into 8 contiguous buckets

Seed script should:
- read the selected neighborhoods
- compute estimated knocks per neighborhood from score breakdown
- cluster into 8 geographically coherent groups
- try to balance total estimated knocks across groups
- assign deterministic colors and names

Suggested naming:
- Zone 1 through Zone 8 for now

Suggested colors:
- use the existing owner color palette as the starting point so UI stays visually consistent

Smallest acceptable algorithm:
- sort selected neighborhoods by longitude/latitude band or use simple k-means on centroid coordinates
- then do a balancing pass by estimated knocks

Do not build a perfect territory optimizer in slice 1.
A readable and contiguous first cut is enough.

---

## Frontend changes for the first slice

### Primary screen

Modify:
- `artifacts/sales-outreach/src/pages/territory.tsx`

First-slice behavior:
- manager sees zone overlays instead of only per-neighborhood owner dots
- side panel lists 8 zones with owner, neighborhood count, estimated knocks, coverage summary
- clicking a zone highlights it and lists member neighborhoods
- changing a zone owner updates the whole bucket, not one neighborhood at a time

Keep available:
- click-through into neighborhood detail
- neighborhood visibility for reps and managers

### Neighborhood detail

Modify:
- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`

Add only lightweight context:
- zone name
- zone color chip
- zone owner name

Do not put zone editing on neighborhood detail in slice 1.
That would pull the UX back toward tedious neighborhood-level management.

---

## Backend sync behavior

When a zone owner is changed:

1. Find all neighborhoods in the zone.
2. Revoke existing primary neighborhood assignments for those neighborhoods.
3. Insert new primary neighborhood assignments for the zone owner.
4. Keep shared assignments intact for now.
5. Do not change pending access requests yet.

This preserves the current field-enforcement model with minimal downstream changes.

Important safety rule:
- zone sync must be transactional so the zone owner and neighborhood assignments do not drift.

---

## Files to create or modify

### Database
- Create: `lib/db/src/schema/zones.ts`
- Modify: `lib/db/src/schema/index.ts`
- Modify: `lib/db/src/index.ts` if export wiring needs it
- Create: `lib/db/src/migrate-zones.ts` or use the existing push workflow if preferred

### Seed / scripts
- Create: `scripts/src/seed-test-zones.ts`
- Create: `data/planning/test-region-2026-07-04.json`

### API
- Modify: `artifacts/api-server/src/routes/manager.ts`
- Create or modify helper: `artifacts/api-server/src/lib/zones.ts`
- Modify if needed: `artifacts/api-server/src/routes/neighborhood-assignments.ts`

### Frontend
- Modify: `artifacts/sales-outreach/src/pages/territory.tsx`
- Modify: `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- Modify: `artifacts/sales-outreach/src/lib/api.ts`

### Tests
- Create: `artifacts/api-server/tests/manager-zones.test.ts`
- Modify: `artifacts/api-server/tests/manager-territory.test.ts`
- Possibly add frontend smoke coverage only if there is an existing test harness; otherwise verify live manually

---

## Bite-sized implementation tasks

### Task 0: Lock the test-region scope

Objective: Define the exact subset to partition so 8 zones actually represent 2-3 day planning buckets.

Files:
- Create: `data/planning/test-region-2026-07-04.json`
- Optional note: `docs/plans/2026-07-04-zone-planning-buckets-first-slice.md`

Steps:
1. Query candidate neighborhoods with routeable tiers and parcel estimates.
2. Pick a contiguous subset totaling about 1,200 to 2,400 estimated knocks.
3. Save the final neighborhood IDs explicitly.
4. Do not proceed until this file exists.

Verification:
- script or SQL prints total selected neighborhoods and total estimated knocks
- result lands in the target range or is intentionally accepted by John

### Task 1: Add the zone schema

Objective: Introduce the planning-bucket data model without disturbing existing neighborhood tables.

Files:
- Create: `lib/db/src/schema/zones.ts`
- Modify: `lib/db/src/schema/index.ts`

Steps:
1. Add `zones` table.
2. Add `zone_neighborhoods` table.
3. Export both from schema index.
4. Push schema to the local DB.

Verification:
- tables exist in Postgres
- unique constraints behave correctly

### Task 2: Build zone seed and sync helpers

Objective: Seed 8 deterministic test zones and provide one service for syncing zone owner to neighborhood primary assignments.

Files:
- Create: `scripts/src/seed-test-zones.ts`
- Create: `artifacts/api-server/src/lib/zones.ts`

Steps:
1. Read the saved test-region file.
2. Partition selected neighborhoods into 8 balanced, contiguous groups.
3. Insert zones and memberships.
4. Implement `syncZonePrimaryAssignments(zoneId)` helper.

Verification:
- running the seed creates exactly 8 zones
- every selected neighborhood belongs to exactly one zone
- no selected neighborhood is left unassigned

### Task 3: Add manager zone endpoints

Objective: Expose zones to the frontend and allow bucket-level owner assignment.

Files:
- Modify: `artifacts/api-server/src/routes/manager.ts`
- Test: `artifacts/api-server/tests/manager-zones.test.ts`

Steps:
1. Add `GET /api/manager/zones`.
2. Add `PATCH /api/manager/zones/:id/owner`.
3. In the owner patch path, wrap zone-owner update plus neighborhood sync in one transaction.
4. Return updated zone summaries.

Verification:
- manager can fetch all 8 zones
- patching a zone owner updates the zone and all underlying primary neighborhood assignments
- unauthorized rep request returns 403

### Task 4: Replace manager territory UX with zone-first controls

Objective: Make the manager map operate at zone level rather than neighborhood-by-neighborhood assignment.

Files:
- Modify: `artifacts/sales-outreach/src/lib/api.ts`
- Modify: `artifacts/sales-outreach/src/pages/territory.tsx`

Steps:
1. Add frontend types for zones and zone summaries.
2. Fetch manager zones.
3. Render colored zone overlays or hulls from member centroids.
4. Add zone list cards with owner select, neighborhood count, and estimated knocks.
5. Keep click-through to neighborhood detail.

Verification:
- territory page shows 8 colored zones
- each zone has distinct color and owner
- changing owner updates the UI without requiring neighborhood-by-neighborhood edits

### Task 5: Surface zone context in neighborhood detail

Objective: Keep neighborhood detail useful while making it clear which larger zone it belongs to.

Files:
- Modify: `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- Modify: any API payload shaping needed in `manager.ts` or neighborhood-detail route

Steps:
1. Add zone summary to neighborhood-detail payload if needed.
2. Render a simple zone chip with owner name.
3. Do not add editing controls here.

Verification:
- manager and rep can see the neighborhood's parent zone context
- no regressions to existing detail behavior

### Task 6: Verify and deploy only after real checks pass

Objective: Prove the zone-first slice works before any live rollout.

Files:
- Tests and build artifacts only

Run:
- `pnpm run typecheck`
- `pnpm run build`
- `DATABASE_URL='postgresql://root@/route_blitzer?host=/var/run/postgresql' SESSION_SECRET='test-session-secret' pnpm --filter @workspace/api-server exec tsx --test tests/manager-zones.test.ts tests/manager-territory.test.ts tests/neighborhood-assignments.test.ts`

Manual verification:
- manager logs in
- territory page shows 8 colored zones
- changing one zone owner updates all member neighborhoods underneath
- rep still sees only their assigned neighborhoods
- visit logging still respects assignment enforcement

Deployment reminder:
- after frontend deploy, stale PWA bundles can fake failure; hard-refresh or clear site data before declaring the build broken

---

## Acceptance criteria for the first slice

1. Manager can view 8 colored planning zones on the main territory map.
2. Each zone contains multiple neighborhoods and is assigned to one owner rep.
3. The chosen test region is fully partitioned across those 8 zones.
4. Manager can reassign the owner of a whole zone in one action.
5. Existing neighborhood-level rep enforcement still works because zone ownership syncs into current neighborhood assignments.
6. Neighborhood detail still exists and shows which zone the neighborhood belongs to.
7. No neighborhood-by-neighborhood assignment work is required for the default manager flow.

---

## Follow-on build plan after the first slice is live

### Phase 2: Route planner integration

Goal: make zones affect daily route generation, not just manager assignment UI.

Add:
- route generation defaults to the rep's assigned zone
- zone card shows remaining estimated knocks and projected days left
- route generation consumes only neighborhoods in the rep's active zone

Files likely touched:
- `artifacts/api-server/src/routes/route-plans.ts`
- `artifacts/sales-outreach/src/pages/daily-routes.tsx` or equivalent route screen
- zone helper/service files

### Phase 3: Rebalance tools

Goal: make manager adjustments practical after the first partition.

Add:
- move one neighborhood from zone A to zone B
- unassigned queue if a neighborhood is removed from a zone
- rebalance suggestions by estimated workload and geography

### Phase 4: Helpers and temporary overlap

Goal: support a real field team without breaking ownership clarity.

Add:
- helper reps at zone level
- temporary overlap requests against zones instead of only neighborhoods
- optional zone-level approvals cascading to neighborhood access

### Phase 5: Better geometry and planning intelligence

Goal: make the zone map feel like a true planning surface.

Add:
- cleaner hulls or actual stored zone geometry
- manager-drawn boundaries
- workload balancing by estimated knocks, current coverage, and drive shape

---

## Recommendation summary

The right first move is not deleting neighborhoods.
The right first move is introducing zones as the manager abstraction and syncing them down into the already-working neighborhood assignment system.

That gives John:
- practical manager workflow now
- colored rep zones on the main map
- no tedious neighborhood-by-neighborhood assignment as the default flow
- a safe path to later route-planner and rebalance features
