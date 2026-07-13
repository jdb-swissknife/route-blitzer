# Route Blitzer Next Session -- Parcel/Subdivision Migration First

## Date
2026-06-30

## Primary Goal
Move Route Blitzer from census-tract targeting to parcel/subdivision-level targeting for Erica's Atlanta HVAC team.

Do NOT start by reviving the 2-day route generator. That feature is still not back to full working confidence, but it is secondary. First priority is improving targeting fidelity so the routing engine has honest, useful entities to work with.

---

## What Is Live Right Now
- Public URL: https://route-erica.trustmvs.com
- API: public `/api/neighborhoods` returns 200
- Local API: `http://localhost:8099`
- DB: PostgreSQL `route_blitzer` via Unix socket
- Seeded records: 86 rows in `neighborhoods`
- Current entities are real ACS-based census tracts, not fake subdivisions

### Current tier distribution
- priority: 18
- strong: 25
- backup: 26
- skip: 17

### Current scoring model
The scoring model is now based on real ACS-derived factors:
- HVAC replacement age proxy
- gas infrastructure
- owner occupancy
- HEAR-fit income range
- home value
- housing density

### Verified live fixes from this session
- Runtime DB now points at `route_blitzer`, not `sales_visit_log_dev`
- Frontend rebuilt and serving live on `route-erica.trustmvs.com`
- `score_breakdown` in Postgres was repaired to valid JSON for all 86 rows
- Neighborhood detail page now shows the new 6-factor score breakdown live

---

## Honest State of the MVP
This is much better than before, but it is still not parcel-level truth.

### What is real now
- ACS tract-level demographics and housing proxies are real
- scores are derived from real ACS inputs
- no fake subdivision names remain in the live dataset

### What is still a proxy / limitation
- each "neighborhood" is currently a census tract, not a true subdivision
- map points are tract centroids
- HEAR fit is inferred from tract medians, not household-level eligibility
- no parcel-level year built, ownership tenure, assessed value, or subdivision boundaries yet

That is the next job.

---

## Next Session Mission
Build the first real parcel/subdivision pipeline.

Priority order:
1. Find real parcel/subdivision sources for Erica's target area
2. Decide the entity model: parcel, subdivision, or subdivision-with-parcel-rollups
3. Build the first persistent import script(s) inside the repo
4. Replace or augment the current seed process with parcel/subdivision-derived entities
5. Preserve honest provenance in the UI and seed comments

Do not spend the session polishing tract scores further unless it directly helps the parcel migration.

---

## Strong Recommendation
Use a two-layer model:

### Layer A: parcel facts
Per parcel, collect if available:
- parcel id
- county
- address
- lat/lng
- subdivision name
- year built
- assessed/appraised value
- owner-occupancy proxy (mailing address match if available)
- sale date / ownership tenure if available
- land use / property class
- square footage if available
- heating fuel only if a real source exists

### Layer B: subdivision aggregates
Roll parcel facts up into a routable subdivision or micro-area entity:
- subdivision name
- parcel count
- median / p25 / p75 build year
- % likely owner-occupied
- median assessed value
- % in target vintage band
- tract/zcta ACS context joined as secondary enrichment only

This gives better routing than raw parcels while preserving parcel-level truth underneath.

---

## Likely Counties / Geography
Current target zips:
- 30039
- 30087
- 30047
- 30084
- 30021
- 30071

These span mainly:
- Gwinnett
- DeKalb
- plus some Rockdale / Walton spillover

Start with Gwinnett and DeKalb. If needed, ship a strong first pass there before expanding to spillover counties.

---

## Repo / Runtime Facts
Project root:
- `/root/projects/route-blitzer`

Important files changed this session:
- `lib/db/src/seed.ts`
- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- `.env`

Current startup script:
- `/usr/local/bin/route-blitzer-start`

It contains:
- `DATABASE_URL="postgres:///route_blitzer?host=/var/run/postgresql"`
- `PORT=8099`
- `node artifacts/api-server/dist/index.mjs`

Crontab persistence exists:
- `@reboot /usr/local/bin/route-blitzer-start >> /tmp/route-blitzer.log 2>&1`

Manual start command:
```bash
cd /root/projects/route-blitzer
DATABASE_URL="postgres:///route_blitzer?host=/var/run/postgresql" PORT=8099 \
  node artifacts/api-server/dist/index.mjs
```

Build commands:
```bash
cd /root/projects/route-blitzer/artifacts/api-server && pnpm run build
cd /root/projects/route-blitzer/artifacts/sales-outreach && pnpm run build
```

---

## Known Current Git State
Uncommitted modified files:
- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- `lib/db/src/seed.ts`

Recent commits:
- `08dd8cd` Update checkpoint: scoring fix, git state, route regeneration
- `d4f5f82` Fix scoring: all 8 factors scored with correct weights, UI keys aligned
- `3697afd` Checkpoint: Stage 5 field test checkpoint doc
- `80a22a4` GPS door logging: geocode API, tap-to-log, visit form, read-only visits page

---

## Suggested First Actions Next Session
1. Inspect county parcel / GIS sources for Gwinnett and DeKalb
2. Determine what can be fetched reproducibly without manual browser scraping
3. Create persistent scripts under the repo, not `/tmp`
4. Decide whether `neighborhoods` should temporarily hold subdivision rows or whether a new parcel/subdivision table is needed
5. Produce a small real pilot dataset for one zip first
6. Verify the UI can display subdivision names and provenance honestly

---

## Important Constraints
- Be explicit about what is measured vs inferred
- Do not invent subdivision names, roof age, ownership tenure, or fuel source
- Keep human-visible artifacts honest
- Prefer real county parcel data over more ACS massaging
- If parcel coverage is incomplete, ship partial-county truth rather than fake completeness

---

## Secondary Task To Revisit Later
The 2-day route generator still needs revival / re-verification, but only after parcel/subdivision targeting is materially improved.

When that happens, inspect:
- `artifacts/api-server/src/routes/route-plans.ts`
- frontend generate route flow
- whether reseeding and tract replacement changed assumptions in the routing logic

But do not lead with that.
