# DeKalb HVAC Permit Ingestor (Lane 1, eval-only)

Standalone pipeline that pulls DeKalb County HVAC/mechanical permits and matches them to existing parcel/home records. **No Route Blitzer code, DB, or API is modified by this script.** This is an evaluation pipeline only.

## What it does

1. Pulls all `Building_Permit_Applications` records from the public DeKalb ArcGIS endpoint where:
   - `OccupancyTypeDescription = 'Single Family Detached'` (current feed's spelling for SFD), OR
   - location is absent but `workType` is a known HVAC/mechanical code.
2. Filters to HVAC-relevant `workType` codes plus comment/description keyword matches.
3. Normalizes the address and emits one JSON record per permit application.
4. Loads existing DeKalb parcel JSON files (`data/parcel-subdivision-pilot/dekalb-*.parcels.json`) for the requested zips.
5. Matches each permit to its nearest parcel/home by normalized address (primary), or by nearest point within a radius (fallback when addresses don't match cleanly).
6. Derives permit recency bands per parcel:
   - `recent_install_0_7` — HVAC permit in the last 7 years (suppressor)
   - `midlife_8_11` — 8 to 11 years (warming target)
   - `target_12_18` — 12 to 18 years (primary replacement target)
   - `old_19_plus` — 19+ years (some signal, often consider fuel-switch)
   - `unknown_no_permit` — no matched permit (older home + no permit = softer target)
7. Writes per-zip artifacts and one master joined-by-zip file.
8. Writes a CSV summary of every parcel in the targeted zips for human review.
9. Writes an eval memo with coverage stats, match rates, recency distributions, sample high-value homes, and a recommendation on whether to wire this into Route Blitzer.

## Output files

Under `data/dekalb-hvac/`:

- `dekalb-{zip}.hvac-permits.json` — raw normalized HVAC permit records for the zip.
- `dekalb-{zip}.parcel-hvac-link.json` — every parcel in the zip plus optional `lastHvacPermit`, `permitRecencyBand`, `permitConfidence`.
- `dekalb-all.parcel-hvac-link.json` — concatenation of all zip link files.
- `dekalb-all.eval.csv` — one row per parcel, easy to open in a spreadsheet.
- `eval-2026-07-02.md` — eval memo with coverage, stats, samples, recommendation.

## Running it

```bash
cd /root/projects/route-blitzer
pnpm --filter @workspace/scripts run dekalb-hvac
# or directly:
pnpm tsx scripts/src/dekalb-hvac/run.ts --all
pnpm tsx scripts/src/dekalb-hvac/run.ts --zip 30087 --zip 30084
```

By default the script uses:
- endpoint: `https://dcgis.dekalbcountyga.gov/mapping/rest/services/Building_Permit_Applications/FeatureServer/0/query`
- zips: 30087, 30084, 30021, 30039
- parcel data dir: `data/parcel-subdivision-pilot/`
- output dir: `data/dekalb-hvac/`

## Constraints / non-goals

- This script never touches `lib/db/src/**`, `artifacts/api-server/**`, or `artifacts/sales-outreach/**`.
- This script does not update `neighborhoods.score_breakdown` or the Knock Score.
- This script does not import from `@workspace/db` (avoids the workspace resolution snag that bit the TS rescore script).
- This script is read-only against the DeKalb ArcGIS public REST API; respect its rate limits (no concurrency higher than 2, 200ms delay between pulls).

If the eval memo says the data is valuable, a follow-up SESSION-PROMPT will describe how to wire the link table into the Route Blitzer scoring pipeline as a tract level fallback band.
