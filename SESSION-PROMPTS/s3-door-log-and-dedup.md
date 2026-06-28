# Route Blitzer Session Prompt: Door Log + Dedup + Mobile Polish

Project: Route Blitzer at /root/projects/route-blitzer
A D2D HVAC route planning tool for Erica's sales team in Atlanta. Cloned from
sales-visit-log (SVL), stripped Clerk auth, single-rep mode, no login.

Stack: pnpm monorepo, Node API + React/Vite frontend, Postgres, drizzle-orm,
wouter, maplibre-gl.

## STATE AT START OF THIS SESSION

Everything below is verified working. Do not re-do unless broken.

- API server: artifacts/api-server/dist/index.mjs (esbuild bundle, 2MB)
  - Start: DATABASE_URL="postgres:///route_blitzer?host=/var/run/postgresql"
    PORT=8091 node artifacts/api-server/dist/index.mjs
- Frontend: artifacts/sales-outreach (Vite dev server, port 3000)
  - Start: cd artifacts/sales-outreach && PORT=3000 pnpm run dev
  - Vite proxy targets 8091 (configured in vite.config.ts + .env)
- DB: route_blitzer on local Postgres, Unix socket auth (no password)
  - Connection string: postgres:///route_blitzer?host=/var/run/postgresql
  - Schema pushed via: pnpm --filter @workspace/db run push
  - 55 neighborhoods seeded across 6 zips (30039, 30087, 30047, 30084, 30021, 30071)
  - 37 route-eligible (score>=70, home<=$300K)
  - Seed script: pnpm --filter @workspace/db run seed
- $300K ICP filter applied in route-plans.ts generate query (lte medianHomeValue, 300000)
- Route generation: POST /api/routes/generate with {dayCount, startDate} returns
  array of route plans, each with 3 stops sorted by knock_score desc
- Frontend daily-route page renders all data: score, tier, zip, gas, year built,
  income, owner occupancy, drive time between stops
- Typecheck passes: pnpm run typecheck (node_modules noise from drizzle-orm is expected)

## PROBLEM: NEIGHBORHOOD DEDUPLICATION

Current bug: generating multiple route plans reuses the same top neighborhoods
on different days. Idlewood Springs (score 95) appears on Jul 6, Jul 8, AND Jul 13.
The route generator should track which neighborhoods are already assigned to
a plan within the current generation batch and exclude them.

### Task 1: Fix route generation dedup

1. Read artifacts/api-server/src/routes/route-plans.ts. Find the generate
   endpoint (POST /api/routes/generate). It currently queries eligible
   neighborhoods and assigns the top N to each day.
2. The query already filters by score>=70 and medianHomeValue<=300000. It also
   excludes recently knocked (lastKnockedAt). But it does NOT exclude
   neighborhoods already assigned to OTHER route plans in the same batch.
3. Fix: when generating N days of routes, collect neighborhood IDs already
   assigned to earlier days in this batch and exclude them from subsequent
   days. Each neighborhood should appear at most once across the generated
   multi-day plan.
4. Rebuild the API: pnpm --filter @workspace/api-server run build
5. Restart the API server and verify: generate a 2-day plan, confirm all 6
   neighborhoods are distinct (no repeats across days).

### Task 2: Door log endpoint + frontend

The rep needs to record outcomes when knocking doors. The home_visits table
exists in the schema (lib/db/src/schema/home_visits.ts). Read it to understand
the columns.

6. Read lib/db/src/schema/home_visits.ts for the home_visits schema.
7. Read artifacts/api-server/src/routes/home-visits.ts. Check if the POST
   endpoint exists and works. If not, implement it:
   - POST /api/home-visits - creates a visit record for a neighborhood
   - Should update neighborhoods.lastKnockedAt and neighborhoods.doorsKnocked
   - Visit outcome options: interested, not_home, not_interested, callback,
     wrong_address
8. Read artifacts/sales-outreach/src/pages/door-log.tsx. Check if it fetches
   and displays recent visits. If broken, fix it.
9. Test: POST a home visit for one neighborhood, verify it appears in
   GET /api/home-visits, and verify the neighborhood's lastKnockedAt is updated.
10. Generate a new route plan and confirm the visited neighborhood is excluded
    (it should be filtered out by the lastKnockedAt check).

### Task 3: Neighborhood detail page

11. Read artifacts/sales-outreach/src/pages/neighborhood-detail.tsx.
12. Click a neighborhood on the daily-route page (the links already exist).
    Verify the detail page loads with: score breakdown, address, demographics,
    visit history.
13. Fix any broken fetches or rendering issues.

### Task 4: Territory map page

14. Read artifacts/sales-outreach/src/pages/territory.tsx.
15. Verify it shows neighborhoods plotted on the maplibre-gl map with score-
    colored markers. If the map doesn't render, check:
    - Map style URL is set (likely a free raster style like OpenStreetMap)
    - Neighborhood coordinates are passed correctly
    - Marker clustering works for 55 points
16. Fix any issues. The map should show all 55 neighborhoods colored by tier:
    priority=green, strong=yellow, backup=orange, skip=gray.

### Task 5: Mobile layout check

17. This tool is used on phones. Resize browser to 375px width (iPhone).
18. Check daily-route page: cards should stack vertically, text readable,
    no horizontal scroll.
19. Check door-log page: forms should be touch-friendly.
20. Check neighborhood-detail: all sections visible without horizontal scroll.

## KEY FILES

- Schema: lib/db/src/schema/ (index.ts, neighborhoods.ts, route_plans.ts,
  home_visits.ts)
- API routes: artifacts/api-server/src/routes/ (neighborhoods.ts,
  route-plans.ts, home-visits.ts, notes.ts, media.ts)
- Frontend pages: artifacts/sales-outreach/src/pages/ (daily-route.tsx,
  neighborhood-detail.tsx, door-log.tsx, territory.tsx)
- Seed: lib/db/src/seed.ts, lib/db/src/seed-runner.ts
- Build plan: /root/projects/sales-visit-log/docs/plans/2026-06-27-route-blitzer-build-plan.md

## CONSTRAINTS

- Single rep, no login, no auth
- API on port 8091, frontend on port 3000
- DB: postgres:///route_blitzer?host=/var/run/postgresql
- No neighborhood should appear twice in a single multi-day plan
- $300K home value cap is the ICP filter (already applied)
- Mobile-first: this runs on a phone in the field
