# S48 — Route Blitzer Altoona Campaign Map and Unapproved Home Status Correction

Date: 2026-08-21
Status: next-session implementation prompt; do not assume the current Altoona map is correct

## Objective

Correct Route Blitzer so the Altoona campaign behaves like the working Toledo/Georgia door-knocking map:

- every campaign target home is visible at its actual parcel/home location;
- the rep can click the actual home or parcel and open the visit logger;
- surrounding residential parcels can provide visual context;
- no import-time status such as `to_knock` is assigned without owner approval;
- no status filter hides campaign homes;
- campaign data remains siloed by campaign ID;
- company-wide historical data remains available only through explicitly company-scoped/admin views.

The current Altoona map is not accepted merely because its API returns homes or parcel polygons. The rendered phone workflow must be compared with the working Toledo/Georgia behavior.

## Owner correction that must be preserved

John explicitly said the `to_knock` designation was not approved as part of campaign map building.

All imported Altoona homes must be visible and open to knocking. Do not pre-tag them as `to_knock`, and do not add a hidden status filter that removes homes from the map.

`to_knock` may only appear after an actual approved workflow/visit state sets it. Imported homes should begin as neutral/unreviewed, or the map should render them without a current door-status designation.

Do not silently rename the owner’s desired behavior into a different workflow. If a neutral internal state is required by the schema, keep it non-targeting and do not display it as “To Knock.”

## Canonical app and live environment

Canonical URL:

`https://route-blitzer.trustmvs.com`

Legacy alias:

`https://route-erica.trustmvs.com`

Both currently route to the same Route Blitzer service. Do not create a user-specific URL.

Supervisor:

`/usr/local/bin/route-blitzer-supervise`

Live API port:

`:8099`

Project:

`/root/projects/route-blitzer`

Live database used by the supervisor:

`route_blitzer_blitz_test` via the supervisor’s PostgreSQL socket configuration. Do not use the unrelated `.env` database twin.

Only restart the existing Route Blitzer child after explicit owner authorization. Do not change Cloudflare routing, credentials, or unrelated services.

## Current campaign and identities

Campaign:

- ID: `218`
- Name: `Erica Altoona Field Test`
- Slug: `erica-altoona-visit-test-2026-08-21`
- Status: `active`
- Team: `61`
- Workspace: `28`
- Qualification setting: `detached_residential`
- Product context: Solar test / operational logging
- Current verified source state: `verified`

Active campaign regions after source correction:

- `16601`
- `16602`

ZIP `16603` was removed because the official source had no standard residential parcel inventory for it.

Erica account:

- User ID: `682`
- Username: `Erica Torres`
- Role: manager
- Team membership: `40357`
- Keep the first-login password-reset requirement intact. Do not print or change credentials in this session.

John account:

- Database username: `jb@trustmvs`
- Active manager in team `61`

## Current official data imported

Official source:

`https://gis.blaircountypa.gov/server/rest/services/CoB_Web/Parcels_Basic_External/FeatureServer/0`

Selection rule used for qualified campaign homes:

- `PROPERTY_TYPE = 'R'`
- `LAND_USE_CODE = 1000`

Imported campaign-owned target homes:

- ZIP 16601 / neighborhood ID `304`: `475`
- ZIP 16602 / neighborhood ID `305`: `514`
- Total: `989`

Every target home has:

- campaign ID `218` in `homes.blitz_campaign_id`;
- official parcel ID;
- situs address;
- parcel-centroid latitude/longitude;
- `parcel_boundary` JSON polygon;
- solar product context;
- source/provenance note.

Campaign parcel context table:

`blitz_campaign_parcels`

Current context records:

- ZIP 16601: `521` non-target residential-class parcel outlines;
- ZIP 16602: `471` non-target residential-class parcel outlines.

Context records are not clickable targets. They exist only to show surrounding residential parcel geometry and explain gaps between target homes.

## Important comparison with Toledo/Georgia

Read and inspect the actual working path before editing:

- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/territory.tsx`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/homes.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/home-visits.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/parcel-match.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/parcel-hulls.ts`
- `/root/projects/route-blitzer/data/parcel-subdivision-pilot/`
- `/root/projects/route-blitzer/docs/field-sales-os/s38-toledo-solar-improvement-feedback.md`

The Georgia source-backed data contains parcel records with address, parcel ID, subdivision, property class, and parcel-centroid coordinates. Toledo’s successful workflow was a campaign/neighborhood/home workflow, not a ZIP-centroid-only workflow.

Do not treat the current Altoona implementation as equivalent just because it has blue markers or parcel API rows.

## Known current architecture

Campaign territory overview:

- `CampaignNeighborhoodMap` in `territory.tsx` renders campaign/neighborhood overview markers.
- Clicking a ZIP marker should navigate to `/neighborhoods/:id?campaignId=218`.
- The overview marker is not itself a home target.

Neighborhood field map:

- `NeighborhoodDetailMap` in `neighborhood-detail.tsx` is the actual door-knocking map.
- It receives campaign-scoped homes from `/api/homes?campaignId=218&neighborhoodId=<id>`.
- Qualified homes should have blue/neutral target parcels and clickable home markers.
- `parcelContext` contains nearby non-target residential parcel polygons and must not open a visit logger.

Campaign API:

- `GET /api/blitz-campaigns/218/territory` must return Altoona, not Toledo.
- `GET /api/neighborhoods/304?campaignId=218` must return campaign-scoped `parcelContext`.
- `GET /api/homes?campaignId=218&neighborhoodId=304` must return all `475` qualified homes.
- `GET /api/homes?campaignId=218&neighborhoodId=305` must return all `514` qualified homes.

## Required correction: remove unapproved `to_knock`

Inspect all of the following:

- database rows for campaign 218 homes;
- the import/seed path that populated `current_status`;
- `STATUS_META` in `rep-board.tsx`;
- `NeighborhoodDetailMap` pin color and popup logic;
- any API status filtering;
- any `status=to_knock` or equivalent map query.

Required behavior:

1. Set campaign 218 imported homes to a neutral state such as `unreviewed`.
2. Do not show “To Knock” on imported homes before a visit/workflow action.
3. Do not remove neutral homes from the map or Board.
4. Keep actual visit outcomes working:
   - `not_home` → retry state;
   - `callback` → callback state;
   - `book` → booked state;
   - `not_interested` → not-interested state.
5. Ensure the neutral state has a deliberate map/Board representation rather than falling through to `STATUS_META.to_knock`.
6. Do not change historical Toledo visit statuses or delete any visits.

## Required correction: map presentation

The actual field map must:

- fit to the imported home/parcel extent, not the ZIP centroid;
- show target parcel polygons and target home markers;
- show surrounding residential context parcels in a neutral style;
- make the distinction obvious in a legend or explanatory copy;
- open the visit logger when a target parcel or target home marker is clicked;
- not open a visit logger for context-only parcels;
- preserve map position/zoom when the visit overlay closes where practical;
- work in mobile portrait mode as well as desktop;
- not rely on a WebGL-only feature without a useful fallback.

If hundreds of DOM markers make the map unreadable or slow, implement clustering or viewport-aware loading rather than silently dropping homes.

## Campaign-silo requirements

Every operational view must carry campaign context:

- Territory
- Neighborhood detail
- Homes/Rep Board
- Visits
- Calendar
- Jobs
- Manager summary/dashboard
- Appointment detail/return workflow

Do not use the active campaign as a hidden substitute when an explicit `campaignId` is present.

Do not mix campaign 191 Toledo appointments, homes, tasks, or visits into campaign 218.

Current expected API facts:

- campaign 218 appointments: `0`;
- campaign 191 Toledo appointments: `7`;
- campaign 218 homes: `989` after the imported-home correction;
- campaign 218 territory: Altoona only.

## Verification protocol

Before editing:

1. Read the actual source paths above.
2. Query the current campaign 218 home statuses and counts.
3. Query campaign 218 target homes and parcel boundaries.
4. Compare the Toledo neighborhood/home rows and map behavior.
5. Record the exact current failing behavior in a temporary note.

After editing:

1. Run frontend typecheck.
2. Run API typecheck.
3. Run market-config typecheck if market config is touched.
4. Run frontend production build.
5. Run API production build.
6. Run `git diff --check`.
7. Apply only the necessary database migration/schema change.
8. Restart only the existing Route Blitzer service on `:8099` after owner authorization.
9. Verify the live public host, not only localhost.
10. Use a real authenticated browser/device path when possible:
    - Campaigns → Erica Altoona Field Test → Open territory;
    - click ZIP 16601;
    - confirm actual field map opens;
    - confirm target parcels/homes are visible;
    - click a target home;
    - confirm visit overlay opens;
    - cancel without writing a test visit unless explicitly authorized.
11. Verify API response counts and campaign IDs after deployment.
12. If browser WebGL is unavailable in a headless test, report that separately; do not confuse it with missing data.

## Safety and data rules

- Do not delete campaign 218 and recreate it until a replacement is verified.
- Do not delete Toledo campaign 191, its visits, appointments, or homes.
- Do not fabricate parcel boundaries, detached classifications, addresses, owners, or home points.
- Do not import owner names, mailing addresses, phone numbers, or unnecessary assessment fields.
- Preserve source URL, source version, exact selection rule, and source-readiness metadata.
- Keep imported homes campaign-owned; do not make them company-wide by default.
- Do not add a status filter that hides campaign homes.
- Do not claim completion until a live browser/device workflow is exercised.

## Final acceptance statement

The work is complete only when John can open campaign 218, enter ZIP 16601 or 16602, see a normal street-level door-knocking map with all campaign homes/parcel outlines, click a specific home/parcel, and open the campaign-218 visit logger without seeing Toledo data or an unapproved import-time “To Knock” designation.
