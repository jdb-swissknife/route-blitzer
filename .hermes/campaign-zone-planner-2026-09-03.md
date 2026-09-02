# S67 — Campaign Zone Planner (draw-to-create with home slicing) — 2026-09-03

Status: IN PROGRESS (doc started before coding per session prompt)

## Design decision: B — zones get their own home membership (zone_homes)

Chosen: **Design B**. Rationale:

- Design A (splitting neighborhood rows) has a huge blast radius on live prod data:
  blitz_campaign_targets has a unique (campaign, neighborhood) constraint, primary
  assignments and visit attribution hang off neighborhood_id, and import idempotency
  keys on neighborhoods. Splitting 477 into N children mid-campaign risks visit
  attribution and re-import duplication for zero UX gain.
- Design B is purely additive: one new table, zero changes to existing rows. Zones
  keep their zone_neighborhoods link for territory rollup; legacy zones (no
  zone_homes rows) keep whole-neighborhood behavior everywhere.
- Boundary stays the source of truth: membership is derived from the drawn ring via
  home lat/lng point-in-ring (reusing lib/zone-boundary.ts pointInRing — same
  geometry the legacy planner and S63 in-ring door counting already use).

### New table: zone_homes

    zone_homes(
      id serial pk,
      zone_id int not null -> zones(id) on delete cascade,
      home_id int not null -> homes(id) on delete cascade,
      blitz_campaign_id int not null -> blitz_campaigns(id) on delete restrict,
      revoked_at timestamptz null,
      created_at timestamptz not null default now()
    )
    unique active per zone+home: unique(zone_id, home_id) where revoked_at is null
    lookup: index(home_id) where revoked_at is null
    campaign scan: index(blitz_campaign_id, revoked_at)

Migration: lib/db/src/migrate-zone-homes.ts (hand-written, pattern of
migrate-zone-boundary.ts — this repo has no drizzle migrations folder).

### Overlap rule (explicit, enforced)

A home may belong to at most ONE active campaign zone at a time, enforced by
application-level conflict checks on draw (create + redraw):

- Drawing a ring whose in-ring homes intersect another campaign zone's active
  zone_homes -> 409 ZONE_HOME_OVERLAP with counts + conflicting zone name.
  The manager redraws or reshapes the other zone first. Predictable, no silent
  stealing of doors between reps.
- Whole-neighborhood zones (no zone_homes rows) are NOT part of this constraint:
  they are territory rollups only. The existing Tampa full zone 152 keeps
  functioning while drawn zones carve it; operational scoping below decides what
  reps actually see.
- Rationale for reject-over-steal: assignment changes must be visible actions.
  Silent revocation of another rep's doors on every overlapping draw is a
  live-data hazard (owner is testing with real accounts).

### Operational scoping rule ("zone_homes when present")

For a rep R and home H (campaign C):

- If H has NO active zone_homes rows -> existing rule (neighborhood_assignments
  governs; unchanged for legacy markets like Excelsior).
- If H HAS active zone_homes rows -> R sees/logs H only if R owns
  (zones.owner_rep_user_id, status active) one of the zones holding an active
  zone_homes row for H.

Applied to:
1. GET /api/homes rep scoping ( EXISTS clause added to the rep assignment filter).
2. Visit logging (POST /api/home-visits): after ensureNeighborhoodAccess, if the
   home is zone-sliced the logging rep must own one of its active zones
   (managers bypass). Prevents cross-rep knock attribution inside a sliced
   neighborhood — the acceptance bar ("Joe sees ONLY his zone's homes").
3. /my-zones rep map: unchanged (zone-owned), but zone summaries now carry
   homeCount so the rep map can render sliced zones.

NOT changed (documented deliberately): neighborhood_assignments primary-sync
still runs per whole neighborhood (territory rollup), route generation,
campaign summary — those continue to work at neighborhood grain; home-grain
slicing affects the three surfaces above.

## New/changed endpoints (all manager-only unless noted)

- POST /api/blitz-campaigns/:id/zones/:zoneId/boundary
  Body { boundary: [lng,lat][] | null }. null = clear boundary + revoke all
  zone_homes for the zone. Ring -> same tx: validate ring (isValidRing,
  non-zero area), update zones.boundary, revoke zone's active zone_homes,
  compute in-ring campaign homes (pointInRing over homes where
  blitz_campaign_id = campaign), conflict-check against other zones' active
  zone_homes (409 ZONE_HOME_OVERLAP), insert new zone_homes, re-sync owner
  primary assignments. Mirrors legacy PATCH /manager/zones/:id/boundary shape.
- POST /api/blitz-campaigns/:id/zones — ZoneCreateBody gains optional
  `boundary`: when present the zone is created draw-driven (zone row +
  zone_homes + optional owner assignment sync in one tx). neighborhoodIds
  path unchanged for whole-neighborhood zones.
- POST /api/blitz-campaigns/:id/zones/boundary-preview — campaign-scoped
  preview: { counts: { homesInRing, overlapHomes, overlapZoneNames[] } },
  team-scoped from day one (context campaign read guard — closes S66 audit
  residual #3 for the campaign surface; legacy endpoint untouched for the
  legacy planner).
- GET /api/blitz-campaigns/:id/zones — CampaignZoneSummary gains
  homeCount (active zone_homes), boundary (ring), and neighborhoods stay for
  rollup. requireTeamMember (reps read their campaign's zones for map coloring).

Legacy PATCH /manager/zones/:id/boundary keeps 409 CAMPAIGN_ZONE_SCOPE_REQUIRED
for campaign zones (S62/S66 isolation — untouched).

## UI (Zones page rebuild around campaign context)

ManagerTerritoryControl:
- Campaign selector (team's campaigns via GET /blitz-campaigns, default = active
  campaign). Header city/ZIPs from THAT campaign only (territory neighborhoods'
  zips + settings.marketCity) — fixes the "Tampa • 55331" mashup.
- Campaign zone cards: owner select (PATCH campaign zone owner), boundary
  redraw (campaign boundary editor), door count = homeCount.
- "New zone" -> fullscreen draw (ZoneBoundaryEditor, zoneId null) with
  campaign-scoped live counter (homes in ring + overlap warning) -> save asks
  name (+ optional owner) -> POST create with boundary.
- Legacy whole-neighborhood zone list retained BELOW the campaign planner for
  zones without a campaign (backward compat; keeps s64 browser gate green —
  its zone is campaign-null) and visually separated.

ZoneBoundaryEditor: gains optional campaignId; routes preview/save to the
campaign endpoints when set; supports create-mode (zoneId null + campaignId ->
onSaveCreate callback instead of PATCH).

## Tests

- New tests/campaign-zone-slicing.test.ts (S66 patterns: own team, campaign,
  imported-style homes with lat/lng, disposable users, app + login helpers):
  partition across two disjoint zones, overlap 409, redraw revokes old
  membership, owner sync creates primary assignment, cross-team 404s,
  preview counts match, rep /homes scoping (sliced + unsliced), visit
  attribution block.
- Full suite must stay >= 85 pass; s64 browser gate 11/11 (legacy planner DOM
  preserved).

## Residual risks

- 17,442-home point-in-ring derivation is JS-side (same as legacy preview);
  acceptable (one-off per draw, ~ms scale).
- zone_homes rows reference homes by id; re-import of the same market creates
  NEW home rows (import idempotency is campaign-scoped) — drawn boundaries must
  be re-applied after a re-import. Documented; acceptable for rollout (imports
  happen before zone carving).
- backfillRouteEricaTeam boot sweep still unsafe with team #2 (S66 residual #2,
  unchanged this session).
