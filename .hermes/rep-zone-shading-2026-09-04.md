# S68 — Rep Zone Shading (2026-09-04)

Owner spec: "when John Smith opens his view and zooms in, any home in his
zone is in the shaded gradient color for his zone." Shipped on prod
(route-blitzer.trustmvs.com) at commit <see git log; deployed 2026-09-04.

## What shipped

### A. API — GET /api/blitz-campaigns/:id/my-zone-homes (P0)

- `requireTeamMember` + `requireReadableCampaign` (BOTH scoping axes:
  campaign belongs to caller's team; reps must be selected campaign members;
  cross-team managers get 404 — the route-local helper used by /territory
  skips the team check for managers, which is why the lib function is used
  here. Caught by the new test; fixed before deploy).
- `getRepZoneTint()` in `artifacts/api-server/src/lib/blitz-campaign-territory.ts`.
- Payload:
  - `campaignId`
  - `zones[]`: `{zoneId, name, color, boundary (drawn ring|null), points
    [lng,lat][], homeIds[] (index-aligned with points)}` — the rep's OWNED
    active zones in this campaign.
  - `slicedZoneIds[]`: zone ids with >=1 active sliced home (drives legend).
  - `unslicedPoints[]`: homes in the rep's actively-ASSIGNED neighborhoods
    that are not actively sliced into ANY zone (any owner).
- Managers: pass through; their owned-zone payload is usually empty —
  zero visual change for manager views.

### The unsliced-homes decision (explicit, per prompt)

Shade owned-zone homes in the zone color; render unsliced-assigned homes as
neutral gray dots ("Other doors in your area"); homes in ANOTHER rep's zone
appear NOWHERE in the payload (rep cannot knock them; matches the S67
/api/homes scoping rule exactly — same SQL semantics as
zoneSliceVisibility in routes/homes.ts). If the rep owns no drawn zone,
the map renders exactly as before (fallback to today's behavior).

### B. Field map rendering (P0) — neighborhood-detail.tsx (the map Joe knocks from)

- `zoneTint` prop; query keyed ["my-zone-homes", effectiveCampaignId],
  staleTime 60s, enabled only once the campaign id resolves (from
  ?campaignId= or the first home's blitzCampaignId).
- Zone-owned homes: parcel outline + parcel fill switch to the zone color
  (data-driven `["coalesce", ["get", "tintColor"], "#2563eb"]`) — street
  zoom shows the whole lot tinted; plus halo (circle-blur 1, fades by z15)
  + solid core dot layers, radius zoom-interpolated (2.5px @ z10 → 5.5px @
  z18) so clusters read as one shaded mass zoomed out and crisp dots at
  street level.
- Unsliced: gray #94a3b8 dots, smaller, fade to 0 by z15.5 (parcel outlines
  take over).
- Zone boundary ring (if drawn): zone-color LineString under the dots.
- Legend chip top-right: "Your zone — <name>" + "Other doors in your area".
- ALL styling via maplibre paint props on static GeoJSON sources — no
  per-frame JS, no DOM markers (mobile Safari safe; the map re-init effect
  already rebuilds on data change by design).

### B2. Rep My Territory map (territory.tsx)

- ManagerZonesMap gained optional `zoneTint` → same halo+dot+unsliced
  layers above the neutral campaign-home dots (rep view only; planner
  untouched).
- RepZoneView: legend chips with door counts; RepTerritoryExplorer fetches
  my-zone-homes for the owned zone's campaign.
- s64 browser gate unaffected: 11/11 PASS (legacy planner).

## Verification (all real runs, artifacts in /tmp/s68-*.txt)

- New tests/rep-zone-tint.test.ts: 6/6 pass (owned homes + color + aligned
  coords; empty shape for manager; cross-team 404; non-member rep 404 —
  required modeling activation's member sweep, see note; redraw revokes +
  reclassifies unsliced; boundary-null empties tint).
- Full suite: 129 tests / 98 pass / 17 fail / 14 cancelled vs baseline
  92/17/14 — +6 pass, ZERO new failures (same pre-existing set: coaching
  admin, agent events, route generation, return-visit, team foundation).
- pnpm run typecheck: clean. pnpm -r build: clean.
- s64 zone-planner browser check: 11/11 PASS.
- curl e2e (disposable manager+rep, scratch server :8123, real API paths):
  19/19 PASS — draw → tint payload → /api/homes scoping (4 = 3 owned +
  1 unsliced) → B-home absent → clear → tint empty → cleanup (verified
  0 residue).
- PROD verification (disposable manager+rep on live :8099 via public URL,
  campaign 363): zone drawn over a real cluster sliced 255 real Tampa
  homes; tint as rep: 200, correct color/name/boundary, points+homeIds ==
  255, latency 303ms. Zone + zone_homes + users fully removed after;
  zone_homes back to 0 rows. Joe's own view untouched (he owns only zone
  152, whole-neighborhood, no boundary → his map unchanged until the owner
  carves zones).
- Deploy: pnpm -r build, kill :8099 pid (13022 → revived 15991), root=200,
  /api/health=401 (auth gate).

## Perf ceiling (documented per prompt)

Tampa ceiling ~17.4k homes. my-zone-homes returns owned points + unsliced
points ≤ total campaign homes. Measured: 255-home zone → 303ms end-to-end
(TLS + auth + 3 queries). The S67 homes-points endpoint measured ~236ms for
17,442 points; a rep owning the WHOLE ZIP approaches that. No tiling needed
at Tampa scale; revisit if a market import exceeds ~50k homes or payload >
5MB (points at 2 numbers/home ≈ 40 bytes JSON → 17.4k ≈ 700KB).

## Residual risks / notes

1. Map re-init: the tint query resolves after first paint → the field map
   rebuilds once when tint data lands (existing behavior for homes/hull
   data; camera preserved via viewStateRef). Acceptable; not new.
2. No zone DELETE API exists (S67 gap, still open): "manager deletes the
   zone" in the acceptance bar is served by boundary-null (tint empties,
   verified) or direct DB archival. A DELETE /zones/:zoneId route is a
   natural S69 item.
3. activation sweeps ALL active team members into a campaign as "selected"
   (createCampaign → activateCampaign paths in blitz-campaigns.ts). So
   "rep not a campaign member" only occurs after manual removal — the
   my-zone-homes 404 for non-members is still correct, just rarely hit
   organically. (This is also why backfillRouteEricaTeam must not run
   once team #2 exists — same sweep family.)
4. Multi-zone reps: payload supports N zones; UI renders per-zone colors +
   legend chips per zone. Untested with >2 zones on prod (fine per test).
5. scripts-tmp/ (e2e + prod-verify + scratch server) left in repo root,
   untracked, per S67 convention (scripts deleted after use in S67; these
   are kept for S69 reuse — delete if the owner prefers).

## Session prompts

- This session: SESSION-PROMPTS/s68-rep-zone-shading.md (HEAD before work:
  5632d63 = S68 prompt commit on top of fbc76dd S67).
