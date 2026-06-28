# Route Blitzer Session Prompt: Fix Typecheck + Seed Data + Sprint 2

Project: Route Blitzer at /root/projects/route-blitzer
A D2D HVAC route planning tool for Erica's sales team in Atlanta. Cloned from
sales-visit-log (SVL), stripped Clerk auth, single-rep mode, no login.

Stack: pnpm monorepo, Node API + React/Vite frontend, Postgres, drizzle-orm,
wouter.

## FIX FIRST (Sprint 1 completion)

1. In lib/db/tsconfig.json, remove `"composite": true`,
   `"declarationMap": true`, and `"emitDeclarationOnly": true`. The
   tsconfig.base.json already has `customConditions: ["workspace"]` which lets
   all packages resolve @workspace/db at source level without pre-built
   declaration files.
2. Also remove the project reference to lib/db from the root tsconfig.json
   (since composite is gone, references aren't needed). Root tsconfig.json
   should just extend base with `files: []`.
3. Run `pnpm run typecheck` and confirm zero errors from our source code.
   node_modules noise from drizzle-orm (gel-core, singlestore, mysql2) is
   expected; skipLibCheck:true should suppress most of it. If not, it is
   pre-existing and not blocking.
4. Run `pnpm run build` in artifacts/api-server (node build.mjs) and confirm
   the API server bundles to dist/index.mjs.
5. Run `pnpm run build` in artifacts/sales-outreach (vite build) and confirm
   the frontend builds to dist/public/.

## TEST

6. Check if Postgres is running (pg_isready). If not, start it.
7. Create a route_blitzer database if it doesn't exist.
8. Set DATABASE_URL env var, then run `pnpm --filter @workspace/db
   push-force` to create tables.
9. Start the API server (node artifacts/api-server/dist/index.mjs) on port
   8090.
10. curl localhost:8090/api/neighborhoods - should return empty array.
11. curl localhost:8090/api/route-plans - should return 404 with "No
    available neighborhoods" message.
12. Start the frontend dev server (pnpm --filter @workspace/sales-outreach
    dev) and verify it loads at localhost:3000.

## SPRINT 2 - SEED DATA + WORKING ROUTES

The tool is useless without real neighborhood data. Sprint 2 populates the 6
target Atlanta zip codes with candidate neighborhoods.

Schema context: neighborhoods table has columns for zip, name, approx_homes,
median_year_built, gas_heat_pct, median_home_value, median_income,
owner_occupied_pct, knock_score, latitude, longitude, last_knocked_at.

13. Write a seed script at lib/db/src/seed.ts that populates neighborhoods for
    these 6 Atlanta zip codes: 30039, 30087, 30047, 30084, 30021, 30071. Use
    real Census/ACS data where available (median income, owner-occupied %,
    median home value, median year built). Gas heat percentage should be
    estimated from regional data (Atlanta metro is roughly 30-40% gas
    heating). Each zip should have 5-15 neighborhood entries (subdivision
    names or street clusters). Generate lat/lng from approximate centroid of
    each neighborhood. The knock_score should be calculated as: older homes
    (pre-1990) + gas heat + owner-occupied + lower income + home value under
    $300K = higher score. The seed function should be named seedNeighborhoods
    and exported from seed.ts.
14. Update seed-runner.ts to call seedNeighborhoods.
15. Run the seed and verify neighborhoods appear via the API.
16. Generate a 2-day route plan via the API and verify it returns 6
    neighborhoods (3 per day), sorted by knock_score, excluding recently
    knocked.
17. Confirm the frontend daily-route page shows the assigned neighborhoods.

## CONSTRAINTS

- Single rep, no login, no auth
- Load 2 days at a time
- If the first day's neighborhoods don't pan out, the rep can fall back to
  day 2
- The $300K home value cap is the ICP filter. Confirm it is applied in the
  route-plans query (WHERE median_home_value <= 300000)

## KEY FILES

- Schema: lib/db/src/schema/index.ts, neighborhoods.ts, route_plans.ts,
  home_visits.ts
- API routes: artifacts/api-server/src/routes/ (neighborhoods.ts,
  route-plans.ts, home-visits.ts, notes.ts, media.ts)
- Frontend: artifacts/sales-outreach/src/pages/ (daily-route.tsx,
  neighborhood-detail.tsx, door-log.tsx, territory.tsx)
- Build plan with full context:
  /root/projects/sales-visit-log/docs/plans/2026-06-27-route-blitzer-build-plan.md
