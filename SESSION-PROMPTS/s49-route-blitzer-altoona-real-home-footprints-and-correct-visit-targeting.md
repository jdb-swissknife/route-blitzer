# S49 — Route Blitzer Altoona Real Home Footprints and Deterministic Visit Targeting

Date: 2026-08-22
Status: implementation prompt; customer-facing pilot blocker
Owner: John Bird
Project: `/root/projects/route-blitzer`

## Owner intent

This is the first customer pilot. Do not ship an amateur-looking map or require the owner to repeatedly restate the Toledo workflow.

Toledo is the canonical interaction model:

1. The map shows the actual home/building footprint, not a residential lot painted as though it were the house.
2. An unvisited home has no outcome/status pin.
3. The home footprint is clickable.
4. Tapping the home footprint opens the existing visit logger.
5. The rep selects `Not Home`, `Callback`, `Book`, or `Not Interested` inside the visit logger.
6. Only after the visit is successfully saved does the outcome-colored current-state pin appear on that home.
7. Each home selection must carry its own stable home ID, address, campaign ID, and coordinates into the logger.
8. Selecting another home must never reuse the prior home’s address or draft state.

Do not re-interview John about these interaction rules in this session.

## Current customer-reported blocker

John reports:

1. Clicking different blue Altoona plots opens the visit logger with the same address every time, instead of the selected home’s address.
2. The Altoona map must show actual home/building shapes, not full parcel lots painted as homes.
3. The result must look professional enough for the first customer pilot.

The current visible blue geometry is parcel/lot geometry. Blair County’s parcel service supplies parcel polygons, not building footprints. Do not derive a fake house shape from a parcel polygon, lot area, living-area square footage, or a guessed rectangle.

## Current verified live data

Live database:

- Database: `route_blitzer_blitz_test`
- Campaign: `218`
- Campaign name: `Erica Altoona Field Test`
- Team: `61`
- Workspace: `28`
- Neighborhood `304`: ZIP `16601`
- Neighborhood `305`: ZIP `16602`

Current live counts:

- ZIP 16601: `10,516` homes
- ZIP 16602: `9,666` homes
- Total campaign 218 homes: `20,182`
- All 20,182 have coordinates and parcel boundaries
- All 20,182 currently have neutral internal state `unreviewed`
- Campaign 218 visits: `0`
- Campaign 218 appointments: `0`
- Toledo campaign 191 visits: preserve all `10`
- Toledo campaign 191 appointments: preserve all `7`

The full detached-residential import is implemented by:

`/root/projects/route-blitzer/scripts/src/import-altoona-detached-residential.ts`

Selection rule:

`PROPERTY_TYPE='R' AND LAND_USE_CODE=1000`

Official parcel source:

`https://gis.blaircountypa.gov/server/rest/services/CoB_Web/Parcels_Basic_External/FeatureServer/0`

Current map/API files:

- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/components/visit-form.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/lib/api.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/homes.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/home-visits.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/home-state.ts`

## Known current implementation

`NeighborhoodDetailMap` currently creates:

- `parcel-boundaries`: campaign target parcel polygons;
- `context-parcel-boundaries`: surrounding context parcel polygons;
- `target-home-points`: GeoJSON point layer for homes with a logged status;
- a MapLibre click handler on `parcel-boundary-fill`;
- a MapLibre click handler on `target-home-points`;
- a global map click handler for freeform reverse-geocoded door logging.

The target parcel fill is currently nearly transparent and the target parcel outline is blue. This is not sufficient as a house visualization because it is a lot outline, not a building footprint.

The parcel click path currently extracts:

```ts
const homeId = feature?.properties?.homeId == null
  ? null
  : Number(feature.properties.homeId);
const home = homeId == null
  ? null
  : homes.find((candidate) => candidate.id === homeId);
```

The target point click path also extracts `homeId` from GeoJSON properties.

The visit form draft key was recently changed to include `homeId`, but the customer still reports repeated-address behavior. Reproduce the issue in the normal WebGL MapLibre path; do not assume the headless fallback proves the production map click path.

## Required source investigation

Before editing the map target behavior:

1. Confirm the Blair County parcel layer has parcel geometry only and no building footprint field/layer.
2. Identify a real, legally usable building-footprint source for Altoona.
3. Prefer an authoritative or clearly documented public source with provenance, capture date, license/usage terms, and coverage metadata.
4. Candidate sources may include county/state building footprints, OSM building polygons, Microsoft/Overture building footprints, or another verified source.
5. Do not fabricate footprints from parcel centroids, parcel boundaries, living-area square footage, lot dimensions, or arbitrary rectangles.
6. If no footprint source has adequate coverage, report the coverage gap explicitly and implement a clear, honest fallback rather than claiming all houses are mapped.
7. Preserve source URL, source version/capture date, matching method, tolerance, unmatched count, and provenance metadata.

A building footprint record must be matched to a campaign home using a deterministic documented rule, for example:

- point-in-footprint when the verified home point is inside the footprint;
- otherwise nearest verified building footprint within an explicitly documented distance tolerance;
- reject ambiguous matches rather than silently assigning the wrong building.

Do not use a nearest-building match without measuring and reporting its distance and ambiguity.

## Required data model behavior

If building footprints are added to the database, use an additive schema change only. Do not delete or rewrite historical visits.

Recommended additive fields:

- `building_boundary` or equivalent GeoJSON polygon/multipolygon;
- `building_source_label`;
- `building_source_version`;
- `building_match_method`;
- `building_match_distance_meters`;
- `building_match_confidence`;
- `building_match_status` such as `matched`, `unmatched`, or `ambiguous`.

Keep the existing official parcel boundary separately. Parcel geometry is context/click targeting; building geometry is the visible house shape.

Do not treat an unmatched home as a successful match.

## Required map presentation

For every imported campaign target home:

- display the verified building footprint when matched;
- use a clear neutral fill/outline before a visit;
- make the footprint clickable;
- do not render an `unreviewed` or `to_knock` status pin before a visit;
- do not paint the entire parcel lot as though it were the home;
- retain parcel geometry only as a subtle context/click target if it does not visually confuse the house;
- show surrounding parcel context in a clearly different, subdued style;
- show a colored status pin only after a real saved visit outcome;
- keep the pin directly associated with the selected home ID;
- preserve mobile portrait usability;
- do not rely on thousands of DOM markers;
- use GeoJSON/vector layers or a tested viewport-aware approach for the 10,000+ home ZIPs;
- do not silently drop homes because of rendering performance.

The legend must distinguish:

- actual house/building footprint;
- optional parcel context/click area;
- saved visit outcome pin.

Do not show a legend item that implies every unvisited home is “To Knock.”

## Required click and logger contract

Clicking a building footprint must pass an explicit immutable target object containing at least:

```ts
{
  homeId,
  campaignId: 218,
  neighborhoodId,
  displayAddress,
  latitude,
  longitude,
  parcelId
}
```

The logger must open with:

- the exact selected home address;
- the exact selected home ID;
- campaign ID 218;
- the selected home coordinates;
- no stale address from a previous home;
- no generic fallback address such as `172 44th Street, Altoona, PA 16602` unless that is the actual selected home.

The form draft system must:

- scope drafts by user, campaign, neighborhood, and home ID when a known home is selected;
- never let a previous home’s address overwrite a newly selected home address;
- preserve draft behavior for freeform/GPS logging separately from existing-home logging;
- reset or remount all selected-home state when the target changes;
- preserve the selected home identity through cancel/reopen cycles.

When the rep saves an outcome:

- create the visit for the selected home, not merely the neighborhood/address;
- set `home_visits.home_id` to the selected home ID;
- set `home_visits.blitz_campaign_id=218`;
- update only that home’s current state;
- render only that home’s outcome pin;
- preserve visit history and campaign siloing.

## Reproduction protocol

Use the public canonical host:

`https://route-blitzer.trustmvs.com`

Use a real authenticated browser/device path, preferably desktop Chrome with WebGL and a mobile-sized viewport when available:

1. Sign in without printing or changing credentials.
2. Campaigns → Erica Altoona Field Test → Open territory.
3. Open ZIP 16601.
4. Confirm the actual home/building-footprint layer loads.
5. Select three visibly different target homes with different addresses.
6. For each home, record before opening the logger:
   - visible footprint ID/data attribute if available;
   - displayed address if available;
   - selected coordinate;
   - selected home ID.
7. Tap the first home footprint.
8. Confirm the logger address and home ID match the first home.
9. Cancel without saving.
10. Tap the second home footprint.
11. Confirm the logger address and home ID differ and match the second home.
12. Cancel without saving.
13. Repeat for the third home.
14. Save one authorized test visit only if John explicitly authorizes a data-writing test; otherwise cancel.
15. If a test visit is authorized, verify only the selected home gets the outcome pin and that the visit references the selected home/campaign.

A headless browser with no WebGL is not sufficient to certify the normal map path. It may be used to test the fallback separately, but report WebGL limitations separately from data/click correctness.

## Required technical diagnostics

Add temporary or automated diagnostics that make the selected identity observable without exposing credentials:

- `data-home-id` on clickable building/target features where practical;
- `data-campaign-id="218"` on the logger or target container;
- visible/logged selected home ID in non-production diagnostics;
- browser console output in an authenticated test only, with no tokens/cookies;
- API request inspection confirming selected `homeId`, address, and campaign ID.

Do not diagnose repeated address behavior only from the displayed label. Inspect the actual MapLibre feature properties and React state transitions.

## API/database verification

After implementation, verify:

```sql
SELECT neighborhood_id,
       COUNT(*) AS homes,
       COUNT(*) FILTER (WHERE latitude IS NULL OR longitude IS NULL) AS missing_coordinates,
       COUNT(*) FILTER (WHERE parcel_boundary IS NULL) AS missing_parcels,
       COUNT(*) FILTER (WHERE building_boundary IS NULL) AS missing_buildings
FROM homes
WHERE blitz_campaign_id=218
GROUP BY neighborhood_id
ORDER BY neighborhood_id;
```

Verify the selected-home path with a read-only API request where possible:

- `GET /api/homes?campaignId=218&neighborhoodId=304`
- `GET /api/homes?campaignId=218&neighborhoodId=305`
- `GET /api/neighborhoods/304?campaignId=218`
- `GET /api/neighborhoods/305?campaignId=218`

After any authorized test visit, read the exact visit back and verify:

- `home_id` is the clicked home;
- `blitz_campaign_id=218`;
- address and coordinates match the clicked home;
- no Toledo visit/home/appointment changed;
- no duplicate visit was created.

## Safety boundaries

- Do not delete campaign 218 and recreate it.
- Do not delete campaign 191, its homes, visits, appointments, or history.
- Do not delete campaign 218 homes with visits/tasks to clean up a presentation problem.
- Do not change credentials, Cloudflare routing, or unrelated services.
- Do not fabricate building footprints or owner/property data.
- Do not use an unverified building source without recording provenance and coverage.
- Do not restart the supervised Route Blitzer service until the owner explicitly authorizes the restart in that session.
- Do not write a test visit unless explicitly authorized.

## Required validation before completion

Run:

1. frontend typecheck;
2. API typecheck if API/schema changes are made;
3. scripts typecheck if importer/source tooling changes are made;
4. frontend production build;
5. API production build if API changes are made;
6. migration/schema validation if schema changes are made;
7. `git diff --check`;
8. authenticated normal-WebGL browser/device workflow;
9. three distinct home click/logger identity checks;
10. public-host health check;
11. campaign and Toledo count/history checks.

## Acceptance criteria

The work is complete only when:

- Altoona shows verified actual home/building footprints rather than painted parcel lots;
- every matched target footprint is clickable;
- clicking three different homes opens three corresponding addresses/home IDs;
- the visit logger never reuses the prior home’s address;
- unvisited homes have no status pins;
- a saved outcome creates only the selected home’s pin/state;
- campaign ID 218 is carried through the visit/logger/API path;
- no Toledo history changes;
- the public browser path is exercised and verified;
- any unmatched/ambiguous building footprints are reported honestly rather than hidden.

Do not claim completion based only on API counts, a headless no-WebGL fallback, or a build that was not exercised in the normal map workflow.
