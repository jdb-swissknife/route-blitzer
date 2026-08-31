# S60 Report — Map Quality: OpenFreeMap Positron + Interaction Fixes

Status: COMPLETE. Browser acceptance PASS (2026-08-27).
Evidence: `docs/field-sales-os/s60-browser-qa.json`, `s60-map-desktop.png`, `s60-map-mobile.png` (run: `pnpm s60:browser` in `scripts/`, isolated `route_blitzer_blitz_test` DB, headless Chrome 146 CDP).

## What shipped

### Workstream A — basemap swap
- CARTO raster style replaced with `https://tiles.openfreemap.org/styles/positron` (vector, free, keyless).
- **Attribution placement**: MapLibre `attributionControl: { compact: true, customAttribution: "© OpenStreetMap contributors © OpenMapTiles" }` at map construction — so it renders in the native MapLibre attribution UI together with OpenFreeMap's own line. CARTO attribution removed. Verified rendered string: `© OpenStreetMap contributors © OpenMapTiles | OpenFreeMap © OpenMapTiles Data from OpenStreetMap`.
- **Layer-ordering decision**: all overlays (nb-hull, parcel boundaries, building footprints, context parcels, status pins, hit layer, user dot + accuracy circle) are inserted with `beforeId` anchored to the first road-label layer of the Positron style — overlays sit ABOVE basemap fills (buildings, landuse, roads) but BELOW road labels so street names stay readable. The anchor is computed INSIDE `map.on("load")` (computing it at construction time silently returns `undefined` and appends overlays above every label — caught and fixed during QA).
- 0 raster requests to cartocdn at both viewports; 14 OpenFreeMap requests (style, sprite, glyphs, TileJSON, vector tiles).

### Workstream B — geolocation rewrite (`lib/geolocation.ts`)
- `watchLocationBestFix()`: `watchPosition` collecting fixes for up to 8s, keeps the best-accuracy fix, resolves early at ≤25m accuracy, rejects samples older than 5s, never discards a usable fix on a later error; rejects only on hard failure (permission denied etc.).
- `watchLocationUpdates()`: throttled (3s) live watch for the map dot while the field map is open; position errors stop the stream silently, keeping the last drawn dot.
- `getCurrentLocation()` now delegates to the converged fix (same GeolocationPosition shape, callers unchanged).
- User dot + accuracy circle are now map layers (not a DOM marker); circle radius = reported accuracy in meters (semi-transparent, 12m verified in QA).
- `handleLogWithGps` uses the converged fix; accuracy > 75m appends a warning ("±120m — verify the door") to the source label instead of silently using a bad fix. Verified in QA with a 120m stub.
- Manual fallbacks unchanged and verified: permission-denied path opens the form with manual entry; a manual draft persists (localStorage visit-draft).

### Workstream C — click consolidation
- The three per-layer click handlers replaced by ONE delegated `map.on("click")` with explicit priority `target-home-points-hit` > `building-footprint-fill` > `parcel-boundary-fill`; first match wins, exactly one `onHomeClick` per tap; reverse-geocode tap marker only on fall-through. QA hit-priority probe confirms all three orderings; pin taps show exactly 1 popup and 0 stray green markers; building/parcel taps select the home with 0 markers.
- Touch target: 6px visual pin + invisible 24px `circle-opacity: 0.01` hit layer (`target-home-points-hit`) — spec-compliant WCAG 2.5.8 minimum.
- Empty-street tap produces exactly one reverse-geocode marker (the app replaces the previous marker rather than accumulating — total stays 1, verified).

## Root cause found during QA: wouter v3 query-string bug (pre-existing)

The map centering at `[0,0]`, the missing accuracy circle, and the missing context-parcel layer all traced to one pre-existing bug: **wouter v3's `useLocation()` returns only the pathname** — `location.split("?")[1]` is always `undefined`. The page's `campaignId`, `lat`, `lng`, `accuracy` URL params were silently never parsed; `Number(null) === 0` then manufactured a phantom `{lat:0, lng:0}` GPS fix (null-island center at zoom 17, `accuracy > 0` false) and left `campaignId` undefined (empty `parcelContext` from the API). Fixed in `neighborhood-detail.tsx` by switching to wouter v3's `useSearch()` plus presence-based param guards.

**Follow-up (S61 candidate)**: the same `location.split("?")` pattern exists in `calendar.tsx`, `rep-board.tsx`, `door-log.tsx`, `jobs.tsx`, `manager.tsx`, `components/layout.tsx`, `components/visit-form.tsx` — every `?campaignId=` deep link/filters on those pages is silently dead the same way. `territory.tsx` is safe (reads `window.location.search` directly). Out of S60 scope (primary file was the map page); flagged for the next session.

## QA evidence summary (all PASS)

- Viewports 390px + 1440px: page loads, map canvas renders, no horizontal overflow.
- 0 cartocdn requests; OpenFreeMap style/tiles/sprite/glyphs served; attribution exact.
- All overlay layers present incl. `context-parcel-fill`, `user-location-accuracy` (radius 12m); all below road labels.
- Camera stable at the fixture center (no [0,0] jump); tap matrix: pin/building/parcel select exactly one home each; context + empty street produce exactly one reverse-geocode marker and no home sheet; hit priority verified per layer.
- Degraded GPS (120m): warning chip visible, form opens, source label shows "GPS 120m accuracy".
- Permission denied: graceful manual fallback, manual draft persists.
- 0 console errors.

## Upstream anomaly noted (non-blocking)

OpenFreeMap's planet TileJSON declares `maxzoom: 14`, and MapLibre overzooms beyond it, so street-level views render correctly. During verification, upstream returned 0-byte tiles for a few directly-requested z15+ URLs (header `x-ofm-debug: empty tile`, observed for US/Europe) — but those zooms are never requested by the client (maxzoom-14 + overzoom), so this cannot affect the field map. Documented as an upstream oddity, no action needed.

## Deferred (per owner decisions 2026-08-27)

- MapTiler satellite — decide during the pilot.
- Homeowner data enrichment — deferred until the pilot region is decided (no region assumptions in code).
- Bottom-sheet select-then-log (tap selects, second tap logs) — S61.
- 3D building extrusions — NOT in the served Positron style (no fill-extrusion layer; the GitHub style source differs from the deployed one) and the map disables pitch, so genuinely not available; revisit if the style adds it.
- wouter `useLocation()` query-string fix for the 7 other pages — S61 candidate (see above).

## Files changed

- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx` — Positron style + attribution, overlay ordering via load-time anchor, delegated click handler with priority + invisible hit layer, user dot/accuracy layers, live watch wiring, >75m warning, `useSearch()` fix, `__rbMap` QA hook.
- `artifacts/sales-outreach/src/lib/geolocation.ts` — rewritten (`watchLocationBestFix`, `watchLocationUpdates`, delegating `getCurrentLocation`, `describeLocationError` kept).
- `scripts/src/s60-map-quality-acceptance.ts` + `scripts/package.json` (`s60:browser`) — isolated CDP acceptance script.
- `docs/field-sales-os/s60-browser-qa.json` + screenshots — QA evidence.

No api-server/schema/DB changes (fixtures in the disposable `route_blitzer_blitz_test` DB only, restored after the run). No new keys or accounts. No commits.
