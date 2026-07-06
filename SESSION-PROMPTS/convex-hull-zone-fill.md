# Session: Convex Hull Zone Fill for Rep Map

## Goal
When a rep opens their territory view, their zone(s) should be shown as semi-transparent filled geographic areas (convex hull polygons) in the zone color, underneath the existing score-numbered circles. This gives reps a clear visual of their geographic territory.

## Context

### Repo
- Path: `/root/projects/route-blitzer`
- Deploy: supervisor auto-restarts on `:8099`, live at `https://route-erica.trustmvs.com`
- Deploy steps: `pnpm run build` (root), then `kill $(ss -tlnp | grep 8099 | grep -oP 'pid=\K\d+')` and supervisor restarts
- Git: main branch runs from `/root/projects/route-blitzer`, currently on `chore/stabilize-current-state` reset to `origin/main`
- Hard refresh needed for PWA cache bust (Ctrl+Shift+R)
- Pre-existing issue: `pnpm run typecheck` fails on scripts/ (TS6305 lib/db dist). Fix with `cd lib/db && npx tsc --emitDeclarationOnly --declaration --outDir dist --skipLibCheck --noEmitOnError false`

### What's Done This Session
1. PR #8 merged (zone planning buckets UI for manager)
2. Zone owner dropdown added to manager zone cards (territory.tsx) - manager can assign a zone to a rep, cascades to all neighborhoods via `syncZonePrimaryAssignments`
3. Rep-scoped neighborhood filtering on GET `/api/neighborhoods` (reps only see assigned neighborhoods)
4. New endpoint `GET /api/my-zones` - returns rep's owned zones with full neighborhood data
5. Rep territory view rewritten - uses `ManagerZonesMap` component (zone-colored circles with score labels and popups) + zone cards with neighborhood detail
6. Test rep created: John Smith (id=84), password TestPass123!, assigned to Zone 1 (id=4)

### What's NOT Committed
All changes since PR #8 merge are uncommitted in `/root/projects/route-blitzer`. Changed files:
- `artifacts/api-server/src/routes/neighborhoods.ts` (rep filtering + /my-zones endpoint)
- `artifacts/sales-outreach/src/lib/api.ts` (getMyZones client method)
- `artifacts/sales-outreach/src/pages/territory.tsx` (zone dropdown, RepZoneView, RepTerritoryExplorer rewrite)

## The Task: Convex Hull Zone Fill

### Data Available
- Parcel data in `data/parcel-subdivision-pilot/dekalb-{zip}.parcels.json` for zips 30021, 30032, 30034, 30039, 30084, 30087 (6 files)
- Each parcel has: `latitude`, `longitude`, `subdivisionName`, `subdivisionId`, `parcelId`, `siteAddress`
- Example: 2,312 parcels in dekalb-30087.parcels.json across 32 subdivisions
- Neighborhoods in DB match subdivision names (e.g., "THE SOUTHLAND" matches parcel.subdivisionName "THE SOUTHLAND")

### Implementation Plan
1. **Server: Load parcel coordinates and compute convex hulls per neighborhood**
   - Read parcel JSON files at server startup (or lazily)
   - Group parcel lat/longs by subdivisionName
   - Compute convex hull (Andrew's monotone chain algorithm) for each subdivision
   - Match subdivision names to neighborhood names
   - Store hulls in memory cache keyed by neighborhood ID

2. **Server: Add hull data to /api/my-zones response**
   - Each neighborhood in the zone response gets a `hull` field: `[[lng, lat], [lng, lat], ...]` (polygon ring)
   - Or null if no parcel data exists for that neighborhood

3. **Frontend: Add fill layer to ManagerZonesMap**
   - Add a GeoJSON source with polygon features (one per neighborhood, colored by zone)
   - Add a `fill` layer with zone color at ~20% opacity
   - Add a `line` layer for the hull outline at zone color, full opacity, thin
   - This sits UNDER the existing circle + symbol layers

### Manager view too: Apply the same hull fill on the manager map (they already use ManagerZonesMap)

### Neighborhood Detail Map too (REQUIRED)
When a rep clicks a neighborhood from their territory view, they land on `/neighborhoods/:id` which renders `NeighborhoodDetailMap` in `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx` (line ~33). Currently this map only shows individual home markers with status colors -- there is no zone shading.

The rep needs to see the neighborhood's geographic boundary shaded in their zone color so they know the area they're working. Apply the same convex hull fill here:
- The neighborhood detail API (`GET /api/neighborhoods/:id`) needs to return: (a) the hull polygon for this neighborhood, and (b) the zone color it belongs to
- `NeighborhoodDetailMap` adds a fill layer (zone color, ~20% opacity) + outline layer UNDER the existing home status markers
- The home markers (colored by status) stay ON TOP of the fill so they're still visible
- Only reps see this -- managers viewing a neighborhood detail also get the fill with whatever zone color that neighborhood belongs to

Key file: `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx` line 33-152 for the map component. The map already loads at zoom 16.5 centered on the neighborhood centroid.

### Convex Hull Algorithm (Andrew's Monotone Chain)
```typescript
function convexHull(points: [number, number][]): [number, number][] {
  if (points.length < 3) return points;
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross(O, A, B) = (A[0]-O[0]) * (B[1]-O[1]) - (A[1]-O[1]) * (B[0]-O[0]);
  // Lower hull
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length-2], lower[lower.length-1], p) <= 0) lower.pop();
    lower.push(p);
  }
  // Upper hull
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length-2], upper[upper.length-1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
```

### Key Files
- `artifacts/api-server/src/routes/neighborhoods.ts` - add hull computation + include in /my-zones
- `artifacts/api-server/src/lib/zones.ts` - `buildManagerZoneRows()` returns `ManagerZoneSummary[]` with neighborhoods; add hull to `ZoneNeighborhoodSummary`
- `artifacts/sales-outreach/src/pages/territory.tsx` - `ManagerZonesMap` component (line ~145) - add fill layers
- `data/parcel-subdivision-pilot/dekalb-*.parcels.json` - parcel source data

### ManagerZoneSummary / ZoneNeighborhoodSummary types (zones.ts)
```typescript
interface ZoneNeighborhoodSummary {
  id: number;
  name: string;
  zip: string;
  latitude: number | null;
  longitude: number | null;
  scoreTier: string;
  knockScore: number | null;
  estimatedKnocks: number;
  // ADD: hull?: [number, number][] | null;  // [lng, lat] pairs
}
```

### Map Layer Order (bottom to top)
1. OSM raster tiles (existing)
2. Zone hull FILL (new) - opacity 0.2, zone color
3. Zone hull OUTLINE (new) - opacity 1.0, zone color, 1px
4. Zone neighborhood circles (existing) - sized by estimatedKnocks, colored by zone
5. Zone neighborhood score labels (existing) - white text

### Verification
- `pnpm run typecheck` (fix lib/db dist if needed: `cd lib/db && npx tsc --emitDeclarationOnly --declaration --outDir dist --skipLibCheck --noEmitOnError false`)
- `pnpm run build`
- Kill :8099 pid, supervisor restarts
- Test as John Smith (rep) - should see filled zone areas
- Test as John Bird (manager) - should see filled zone areas for all zones

### Uncommitted Changes to Commit First
Before starting convex hull work, commit the current uncommitted changes:
```bash
cd /root/projects/route-blitzer
git add -A
git commit -m "feat: rep territory view with zone-colored map and assignment dropdowns"
git push
```
