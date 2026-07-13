# Next-steps session prompt — Route Blitzer HVAC permit signal

Use this prompt to start a fresh Hermes session and pick up the
DeKalb HVAC permit work. Lane 1 is already evaluated; this session
makes the wiring / vendor decision.

---

## Context (already done)

Lane 1 — a standalone, read-only DeKalb HVAC permit pipeline — was
built and evaluated. **Nothing has been wired into Route Blitzer yet.**
The eval memo's recommendation is in `data/dekalb-hvac/eval-2026-07-03.md`.

Verified state as of 2026-07-03:

- Pipeline source: `/root/projects/route-blitzer/scripts/src/dekalb-hvac/`
  (run.ts, fetch-permits.ts, match-parcels.ts, endpoints.ts, README.md)
- Run command: `pnpm --filter @workspace/scripts run dekalb-hvac --all`
  (use `--skip-fetch` to reuse the cache)
- Raw permits: `data/dekalb-hvac/all.hvac-permits.json` (8,823 SFD HVAC/mech permits, ~7 MB)
- Matched per-zip + master link files: `data/dekalb-hvac/dekalb-{zip}.parcel-hvac-link.json` and `data/dekalb-hvac/dekalb-all.parcel-hvac-link.json`
- CSV views: `data/dekalb-hvac/dekalb-{zip}.eval.csv` + `dekalb-all.eval.csv`
- Eval memo: `data/dekalb-hvac/eval-2026-07-03.md`

Headline finding:

- 169 of 4,309 DeKalb target parcels (3.9%) carry a permit issued in the last 7 years (recent_install_0_7 band — good suppressor signal).
- 0 parcels land in the 12-18yr target band — the Hansen ArcGIS feed only goes back ~7-8 years, so the primary replacement-target band is structurally absent.
- Spot-audit of 14 random matched samples: all correct. The pipeline match rate is 6.1% against the upper bound (permits with house# in any of our 4-zip parcels).

Eval memo's recommendation (verbatim):

> Wire Lane 1 as a suppressor-only signal at the homes level. Add
> nullable `last_hvac_permit_date` + `last_hvac_permit_id` columns to
> `homes`. Backfill from the master link JSON. Surface a DO NOT KNOCK
> badge for the rep board. Estimate 3-5 hours, low risk.
>
> Do NOT wire the 12-18yr target band on DeKalb data alone. Gate
> that on a vendor pilot (Shovels first) for older history.

## What I want this session to do

Help me decide and execute the next concrete step. Pick one of
these branches at the start and stay on it:

### Option A — wire the suppressor (recommended)

If we agree with the eval's recommendation, the deliverable for
this session is:

1. Drizzle migration adding `last_hvac_permit_id` (text, nullable)
   and `last_hvac_permit_date` (timestamp, nullable) columns to the
   `homes` table.
2. Backfill script that joins `homes` (by parcel id or site address
   after the same normalization Lane 1 uses) to
   `data/dekalb-hvac/dekalb-all.parcel-hvac-link.json` and updates
   `last_hvac_permit_date` for any home whose parcel has a matched
   permit with a date within the last 7 years.
3. Visit-creation update: when a rep creates a visit on a home
   carrying a recent permit, surface a DO NOT KNOCK banner.
4. Manager dashboard tile showing the 169 suppressors with the
   matching parcel id + permit id so we can audit.
5. Re-run a fresh spot-audit on at least 25 of the 152 30087
   matches before merging.

Acceptance criteria:

- Backfill is idempotent.
- A rep trying to mark `Door Knock → Spoken` on a recent-install
  home gets a confirmation modal (not a hard block — managers can
  override).
- A test that proves a recent-install home cannot accidentally
  become a `ready-to-buy` lead without manager override.
- Eval memo updated to reflect the wiring.

### Option B — vendor pilot for older history

If we want the 12-18yr target band signal, the deliverable is:

1. Identify 2-3 vendors with HVAC permit history going back to at
   least 2008: Shovels (free dev API, 12-month history at no cost
   but full history is paid), BuildZoomData (paid, full US history),
   and County Office / Accela (free, sparse). Read the marketing
   pages, pricing, and any sample data we can find.
2. Pick a vendor based on coverage of Gwinnett zips (30047, 30071)
   AND DeKalb zips AND at least 5 years of historical data.
3. Run a 50-address test pull through that vendor's API and compare
   the matches against the DeKalb Hansen pipeline. Report: how many
   of those 50 have a 12-18yr permit in vendor data that does NOT
   show up in Hansen?
4. Produce a vendor-recommendation memo at
   `data/dekalb-hvac/vendor-pilot-2026-07-XX.md` with: vendor
   picked, coverage matrix, cost per 1000 lookups, integration
   shape, recommended next steps.

### Option C — pivot from HVAC permit to a different age-of-A/C signal

If we conclude the HVAC permit path is not the best approach,
explore these alternatives:

1. **First American / CoreLogic RESYRBLT**: county-recorded year
   built. We already saw it null in the iasWorldParcels layer; check
   if a different DeKalb layer exposes it.
2. **FEMA National Flood Insurance Policy database**: cross-reference
   policy effective dates as a proxy for homeowners who renovated
   10-20yr ago. Free, no API key needed.
3. **Atlanta gas utility (AGL) service records**: AGL has install
   date for gas meters; many homes have no gas service so this would
   only cover ~70%. Requires AGL partnership.
4. **Synthetic age from tract-level ACS median year structure built
   (B25035)**: combined with parcel subtype (SFR vs condo), gives a
   probabilistic age estimate. No API key needed. Lowest accuracy
   but free and immediate.

Produce a memo at `data/dekalb-hvac/age-signal-alternatives-2026-07-XX.md`
covering all four.

## Constraints (carry through from previous session)

- Cache-bust by default. Hard cuts over soft rollouts for internal
  tools (no interop window when old code is interim).
- Verified facts only. If something can't be verified in this
  session, mark it as `unverified - blocked` instead of guessing.
- Terse, solution-first. The user is John Bird (Minneapolis).
- All customer-facing copy must use real MindVault branding.
- `data/dekalb-hvac/` is a safe sandbox; do not write DB schema
  changes outside that sandbox without an explicit "go" from John.

## First message to send John

> Lane 1 eval is done. Pick the next move:
>
> (A) Wire the suppressor — Drizzle migration + backfill + DO NOT
>     KNOCK badge. 3-5 hours, low risk, removes false-positive leads
>     in 30087 / 30039 / 30021 / 30084.
>
> (B) Vendor pilot for older history — Shovels first. Costs time +
>     $$, but unlocks the 12-18yr target band that DeKalb permit
>     data alone cannot reach.
>
> (C) Pivot to a different age-of-A/C signal — RESYRBLT, FEMA flood
>     policies, AGL service records, or ACS median year built.
>     Lower confidence per signal, but each is free and immediate.
>
> If A, I'll start with the migration.
> If B, I'll read Shovels + BuildZoomData pricing first and report back.
> If C, I'll start with the cheapest one (ACS B25035 tract age) and
>     layer the others on top.