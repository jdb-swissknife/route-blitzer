# Session 60 Prompt — Map Quality and Interaction: OpenFreeMap Positron Vector Basemap + Geolocation and Click Fixes

This is the first session of the Route Blitzer app-UX track (S60+). It is independent of the Field Sales OS pilot track (S51–S56) and changes no live state outside the Route Blitzer UI repository.

Owner decisions already made (2026-08-27):

- swap the raster CARTO basemap to OpenFreeMap Positron vector (free, no API key);
- MapTiler satellite upgrade is deferred — decide during the pilot, not now;
- homeowner data enrichment is deferred until the pilot region is decided (region NOT yet determined — do not assume Altoona, Toledo, or any region).

---

You are improving the Route Blitzer field map experience for reps on mobile.

## Mission

Fix the three verified causes of "jank" in the neighborhood map and upgrade the basemap to a modern vector style:

```text
CARTO raster tiles  →  OpenFreeMap Positron vector style
one-shot GPS fix    →  watchPosition with accuracy convergence + accuracy circle
triple-stacked click layers →  single delegated click handler with priority
tiny 6px pins       →  24px+ effective touch targets
```

Primary file: `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx` (map component, ~lines 68–480 and GPS flow ~1013–1070) and `artifacts/sales-outreach/src/lib/geolocation.ts`. Check `territory.tsx` for any shared geolocation usage.

## Verified problems (from code review 2026-08-27)

1. Basemap: inline style JSON with `https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png`, tileSize 256, no `@2x` — blurry on 2x/3x-DPR phones.
2. Geolocation: single `getCurrentPosition` call, `maximumAge: 60_000`, 10s timeout, no retry, no accuracy gate, no live updates while walking.
3. Clicks: three layer-level handlers (`parcel-boundary-fill`, `building-footprint-fill`, `target-home-points`) can each fire `onHomeClick` for one tap; the map-level click handler (reverse-geocode tap marker) does not exclude the pin layer, so a pin tap can also drop a stray green marker.
4. Pins are `circle-radius: 6` (~15px total) — below the 24px WCAG 2.5.8 minimum and far below 44–48px mobile guidance.

## Workstream A — basemap swap

1. Replace the inline raster style with `style: "https://tiles.openfreemap.org/styles/positron"`.
2. Verify every existing overlay layer (nb-hull, parcel-boundaries, building-footprints, context-parcels, target-home-points, markers) still renders correctly on the vector source and sits above basemap labels where appropriate (consider `map.addLayer(..., beforeId)` for label placement — typically overlays go under road labels but above building fills; choose deliberately and note the choice).
3. Add the required attribution exactly: `© OpenStreetMap contributors © OpenMapTiles` (plus MapLibre attribution UI). Remove the CARTO attribution.
4. Optional (include if low risk): enable OpenFreeMap Positron 3D building extrusions at z15.5+ — subtle light-gray extrusions. The Positron style JSON on GitHub (`openfreemap/openfreemap-styles`) shows the fill-extrusion layer; do not add if it complicates overlay ordering.

## Workstream B — geolocation rewrite

Rewrite `lib/geolocation.ts`:

1. New `watchLocationBestFix` (or similar): `watchPosition` collecting fixes for up to 8s; keep the best-accuracy fix seen; resolve early when accuracy ≤ 25m; resolve with best-so-far at timeout; reject only on permission/hard failure. Reject `maximumAge` > 5s samples.
2. Keep a continuous lightweight `watchPosition` mode for the map dot while the map is open (throttled), with a visible accuracy circle (semi-transparent `circle-radius` in meters using the accuracy value).
3. `handleLogWithGps` and map centering use the converged fix instead of the first sample. If accuracy > 75m after convergence, show a warning chip ("±75m — verify the door") instead of silently using a bad fix.
4. Preserve the existing manual fallbacks exactly (territory/neighborhood manual selection, manual address entry). Failure must never block logging a visit.
5. Remove the now-unused single-shot path if fully superseded; keep `describeLocationError` messaging.

## Workstream C — click consolidation

1. Remove the three per-layer click handlers and the map-level reverse-geocode handler's overlap: implement ONE delegated `map.on("click", ...)` that calls `map.queryRenderedFeatures(point, {layers: [...]})` with explicit priority: `target-home-points` > `building-footprint-fill` > `parcel-boundary-fill`. First match wins; exactly one `onHomeClick` per tap.
2. Only when NO home layer matched does the tap fall through to the reverse-geocode marker path (existing behavior).
3. Add an invisible enlarged hit layer for pins: keep the 6px visual pin, add a transparent 22–24px circle layer (`circle-opacity: 0.01`) over `target-home-points` used for hit-testing.
4. Consider (optional, low risk): first tap selects the home and shows a small bottom sheet (address, status, "Log visit" button) instead of immediately opening the visit form — prevents accidental logs while panning. If it adds scope, defer to S61 and note it.

## Verification

1. `pnpm --filter sales-outreach run typecheck` (or repo equivalent) passes.
2. `pnpm run build` passes.
3. Isolated browser QA (the repo's existing CDP acceptance pattern, e.g. `scripts/src/s35-toledo-solar-acceptance.ts` style):
   - desktop + 390px mobile: map loads with Positron vector tiles, no raster tile requests to cartocdn;
   - overlay layers render: hull, parcels, building footprints, status pins, user dot + accuracy circle;
   - synthetic geolocation: one tap on a pin, one on a building, one on a parcel, one on empty street — each produces exactly ONE home selection (or exactly one reverse-geocode marker), never both, never double;
   - degraded GPS: simulated low accuracy shows the warning chip, visit form still opens, manual entry still works;
   - permission denied: existing graceful fallback unchanged;
   - no console errors; no horizontal overflow at 390px.
4. Record QA evidence JSON/screenshots in `docs/` per repo convention.

## Deliverables

- Updated `neighborhood-detail.tsx`, `lib/geolocation.ts` (and `territory.tsx` only if the shared API changed shape);
- QA evidence artifact;
- report at `docs/field-sales-os/` is NOT the right folder — write to `docs/plans/` or a new `docs/app-ux/`: `s60-map-quality-report.md` (create the folder if absent);
- note in the report: attribution strings live where they should, the layer-ordering decision made, and the deferred items (satellite decision, bottom-sheet, homeowner data).

## Hard boundaries

- No changes to api-server, database, schema, connector code, or anything MindVault-side.
- No new API keys or third-party accounts (OpenFreeMap needs none).
- No region assumptions: the map is region-agnostic; do not hardcode any city/county/ZIP behavior.
- No production deployment or DNS/tunnel changes; isolated preview QA only.
- Preserve both repositories' unrelated dirty work; no pull/reset/rebase/commit/push unless separately authorized.
