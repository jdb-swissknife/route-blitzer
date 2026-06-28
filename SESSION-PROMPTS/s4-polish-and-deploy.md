# Route Blitzer Session Prompt: Route Map + Real Drive Times + Deploy

Project: Route Blitzer at /root/projects/route-blitzer
A D2D HVAC route planning tool for Erica's sales team in Atlanta. Cloned from
sales-visit-log (SVL), stripped Clerk auth, single-rep mode, no login.

Stack: pnpm monorepo, Node API + React/Vite frontend, Postgres, drizzle-orm,
wouter, maplibre-gl.

## STATE AT START OF THIS SESSION

Everything below is verified working. Do not re-do unless broken.

- API server: artifacts/api-server/dist/index.mjs (esbuild bundle)
  - Start: DATABASE_URL="postgres:///route_blitzer?host=/var/run/postgresql"
    PORT=8091 node artifacts/api-server/dist/index.mjs
- Frontend dev server: PORT=3000 npx vite --host 0.0.0.0
  (from artifacts/sales-outreach/)
- DB: route_blitzer (PostgreSQL). Schema pushed, 55 neighborhoods seeded.
  - Schema: pnpm --filter @workspace/db run push
  - Seed: pnpm --filter @workspace/db run seed
- 55 neighborhoods across 6 zips (30039, 30087, 30047, 30084, 30021, 30071)
- 37 route-eligible (score>=70, home value<=300K)
- Route generation: POST /api/routes/generate {startDate} -> 4 days x 3 stops
- Route dedup: FIXED. Consecutive generations produce zero neighborhood
  overlap. Each day gets unique neighborhoods from the candidate pool.
- Door log: full CRUD working. POST /api/visits creates visit, updates
  neighborhood lastKnockedAt + doorsKnocked. Door log page has outcome
  buttons, address, contact, HVAC age, gas/electric toggle, HEAR toggle,
  notes field, and recent visits list.
- Neighborhood detail: score breakdown (8 factors), demographics, visit
  history. All rendering correctly. Progress bar overflow fixed.
- Territory map: maplibre-gl renders, markers colored by tier, zip + tier
  filters, 55 neighborhoods grouped by zip.
- All 4 pages: zero horizontal overflow at all widths.
- Typecheck passes: pnpm run typecheck (drizzle-orm node_modules noise expected)

### What is NOT done yet (from the build plan Sprint 5 + gaps)

1. Daily route page has no map. It is a card list only. The build plan
   calls for a map with numbered markers showing route order.
2. Drive times between stops use haversine distance / 30mph estimate,
   not real OSRM routing. The rep sees "0.7 mi / 1 min" which is rough.
3. Door log has no voice note recording or photo upload. The schema for
   notes and media tables exist but are not wired to the door log form.
4. Rep name is hardcoded as "rep" in the API call (api.ts line 103).
   Build plan says "simple: name select on login, no Clerk yet."
5. No PWA installability tested (vite-plugin-pwa is configured but not
   verified end-to-end).
6. Not deployed. Build plan target: route.erica.mindvaultstudio.net.

## TASK 1: Route map on daily route page

The daily route page (artifacts/sales-outreach/src/pages/daily-route.tsx)
currently shows a card list of neighborhoods per day. It needs a map above
or beside the list showing the route as numbered markers connected by a
line.

1. Read the daily-route.tsx page. It renders DayRoute components in a list.
2. Read territory.tsx to see how the maplibre-gl map is already set up
   (same style URL, marker creation pattern). Reuse that map component
   pattern.
3. Add a map to each day section showing:
   - Numbered markers (1, 2, 3) for each neighborhood stop in route order
   - A line connecting the markers to show the route path
   - Centered on the first stop's coordinates
   - Zoomed to fit all stops
4. Marker colors should match the tier colors already used in territory
   (priority=green, strong=yellow, backup=orange, skip=gray).
5. Test: load the daily route page, confirm map renders with markers.

## TASK 2: Real drive times via OSRM

6. Read artifacts/api-server/src/routes/route-plans.ts. Find the
   haversineMiles function (around line 265). The route generator uses
   this to estimate drive distance, then divides by 30mph for drive time.
7. Replace haversine with OSRM API calls. Use the public demo server:
   http://router.project-osrm.org/route/v1/driving/{lon1},{lat1};{lon2},{lat2}
   Response JSON has routes[0].duration (seconds) and routes[0].distance
   (meters).
8. Add a helper function that batch-fetches OSRM routes between
   consecutive stops in a day's plan. Cache results by coordinate pair
   so repeated generations don't re-fetch.
9. Store the real drive time (minutes) and distance (miles) in
   route_plan_neighborhoods.driveTimeFromPrevMin and driveDistFromPrevMiles.
10. Handle OSRM failure gracefully: fall back to haversine if the API is
    down or rate-limited.
11. Rebuild API, regenerate routes, verify drive times show realistic
    values (e.g., "3.2 mi / 8 min" instead of "0.7 mi / 1 min").

## TASK 3: Voice notes + photo upload in door log

The notes and media tables exist (lib/db/src/schema/). The API routes
for notes and media exist (artifacts/api-server/src/routes/notes.ts,
media.ts). The door log form has no integration with either.

12. Read the notes and media schema files to understand columns.
13. Read the existing notes.ts and media.ts API routes.
14. On the door log form (door-log.tsx), after a visit is logged, add:
    - A voice note button that uses the browser MediaRecorder API to
      record audio, then POSTs it to /api/media with homeVisitId.
    - A photo upload button (file input, accept image/*) that POSTs to
      /api/media with homeVisitId.
    - A text notes field (already exists in the form) that POSTs to
      /api/notes with homeVisitId on submit.
15. The visit detail view (neighborhood-detail.tsx visit history, or a
    new visit detail view) should show notes and media for each visit.
16. Test: log a visit, add a text note, confirm it appears. Upload a
    test photo, confirm it appears.

## TASK 4: Rep name selection

17. Currently repName defaults to "rep" in api.ts. Add a simple name
    field to localStorage on first load (or a dropdown with known reps).
18. The name should be stored in localStorage as "rb_rep_name" and sent
    with every visit POST and route generation call.
19. Default to "Erica" if not set. Show the name in the header somewhere
    (small text, not prominent).

## TASK 5: PWA verification

20. The vite-plugin-pwa is configured in vite.config.ts. Build the
    frontend: cd artifacts/sales-outreach && npx vite build
21. Check dist/public/ for manifest.json and service worker registration.
22. Test that the manifest is valid and icons exist (pwa-192.png, pwa-512.png).
    If icons are missing, generate simple placeholder icons.
23. Verify the service worker registers without errors in console.

## TASK 6: Deploy

24. Build both API and frontend for production:
    - API: pnpm --filter @workspace/api-server run build
    - Frontend: cd artifacts/sales-outreach && npx vite build
25. Set up a reverse proxy (nginx or caddy) serving:
    - Frontend static files from artifacts/sales-outreach/dist/public/
    - /api/* proxied to the API server on port 8091
26. Deploy to route.erica.mindvaultstudio.net (or confirm existing setup).
27. Verify the deployed app loads, shows routes, and door log works.

## KEY FILES

- Schema: lib/db/src/schema/ (index.ts, neighborhoods.ts, route_plans.ts,
  home_visits.ts, notes.ts, media.ts)
- API routes: artifacts/api-server/src/routes/ (neighborhoods.ts,
  route-plans.ts, home-visits.ts, notes.ts, media.ts)
- API build: artifacts/api-server/build.mjs -> dist/index.mjs
- Frontend pages: artifacts/sales-outreach/src/pages/ (daily-route.tsx,
  neighborhood-detail.tsx, door-log.tsx, territory.tsx)
- Frontend lib: artifacts/sales-outreach/src/lib/api.ts
- Seed: lib/db/src/seed.ts, lib/db/src/seed-runner.ts
- Map component pattern: artifacts/sales-outreach/src/pages/territory.tsx
  (already has working maplibre-gl setup to reuse)
- Build plan: /root/projects/sales-visit-log/docs/plans/2026-06-27-route-blitzer-build-plan.md

## CONSTRAINTS

- Single rep, no login, no auth, no Clerk
- API on port 8091, frontend on port 3000 (dev) / static files (prod)
- DB: postgres:///route_blitzer?host=/var/run/postgresql
- No neighborhood should appear twice in a single multi-day plan
- $300K home value cap is the ICP filter (already applied in route-plans.ts)
- Mobile-first: this runs on a phone in the field
- OSRM demo server is rate-limited; cache results, fall back to haversine
- PWA must be installable on iOS Safari and Android Chrome
