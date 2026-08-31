# New Session Prompt — Field Sales OS Market Intelligence Slice B Owner Review

Copy everything inside the block below into a new Hermes session.

---

OBJECTIVE

Conduct owner review and acceptance of the completed local/isolated Field Sales OS Market Intelligence Slice B public solar/property evidence baseline and benchmark.

This is a review/acceptance session, not Slice C implementation. Do not add sources, schemas, economics, utilities, tariffs, installers, scenarios, campaigns, connectors, recurring workers, production configuration, or Route Blitzer changes unless John separately authorizes a bounded corrective fix discovered during review.

APPROVED BASELINE

Read completely:

1. `/root/projects/route-blitzer/docs/market-intelligence/12-slice-b-implementation-report.md`
2. `/root/projects/route-blitzer/docs/market-intelligence/11-slice-a-implementation-report.md`
3. `/root/projects/route-blitzer/SESSION-PROMPTS/s44-field-sales-os-market-intelligence-slice-b-public-solar-property-evidence-benchmark.md`
4. the dated Slice B continuation at the end of `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

Inspect the actual implementation in `/root/business/mindvault-platform`, especially:

- `server/migrations/046_market_intelligence_slice_b.sql`;
- `server/scripts/acquire_market_intelligence_slice_b.py`;
- `server/scripts/generate_market_intelligence_slice_b_fixture.py`;
- `server/internal/marketintelligence/slice_b*.go`;
- `server/internal/handler/sales_market_intelligence.go`;
- `ui/app/field-sales-preview/market-intelligence-view.tsx`;
- `ui/lib/field-sales-preview/market-intelligence-*`;
- `ui/app/field-sales-preview/preview.css`.

REPOSITORY SAFETY

Both repositories remain heavily dirty with pre-existing work.

Before any change:

- run `git status --short --branch` in both repositories;
- do not pull, push, commit, reset, clean, stash, rebase, switch branches, or create a worktree;
- do not modify Route Blitzer implementation/data/API paths;
- do not use production/shared/unknown databases;
- keep `DISABLE_BACKGROUND_WORKERS=true`;
- use targeted fixes only if owner review exposes a real Slice B defect.

VERIFIED SLICE B BASELINE

The owner should see:

1. Slice A geography/designation evidence unchanged: 786/283, 327/15, 309/3.
2. Separate adoption and property-denominator panels for Western PA, Buffalo and Rochester.
3. Remaining actionable-home inventory withheld in all three markets.
4. Western PA:
   - Pittsburgh PLI permit milestones: 1,841 total, including 1,417 Completed and 352 Issued;
   - Completed labeled permit-final/likely, never PTO;
   - Allegheny assessment records: 584,999;
   - Residential source class: 523,741;
   - CC0 parcel points limited; parcel polygons rejected by license.
5. Buffalo:
   - 1,357 permit keyword rows and 1,354 candidates;
   - issued permit evidence only;
   - NYSERDA Erie residential Complete/Pipeline: 3,628/49;
   - Erie parcel records: 370,424;
   - residential 200-series classes: 296,186.
6. Rochester:
   - DataROC permit source unavailable;
   - NYSERDA Monroe residential Complete/Pipeline: 2,547/25;
   - Monroe parcel service explicitly prohibited because terms are blank;
   - no denominator count or remaining inventory.
7. Thirteen source decisions with approved/limited/deferred/rejected labels, permitted resolution, dates, checksums, rights, retention and deletion evidence.
8. Benchmark:
   - 168 frozen samples and 168 source-backed labels across three markets;
   - 72 existing-solar/status rows and 96 property rows;
   - precision/recall/specificity/NPV/F1 unavailable because no independent confirmed-negative imagery set exists;
   - unavailable values render as unavailable, never zero/NaN.
9. No address/home points, owner PII, raw parcel IDs, restricted imagery, economics, savings, commission, propensity, close probability, campaign readiness, or fixture fallback.

LOCAL REVIEW

If the isolated processes from Slice B are still running:

- open `http://127.0.0.1:3015/field-sales-preview/`;
- choose **Market Intelligence**;
- on a fresh/no-token browser context, choose **Start isolated owner review**.

If they are not running, reconstruct only the documented disposable local review environment. Do not use production or a shared database. Keep it loopback-only and development-only.

OWNER REVIEW CHECKLIST

Walk John through:

1. the command brief and preserved market sequence;
2. the three adoption/property cards;
3. why permit counts are not installed/PTO counts;
4. why NYSERDA Complete and Pipeline differ;
5. why Rochester parcel data is prohibited despite public access;
6. why adoption, denominator and remaining inventory are separate;
7. the source-rights/retention panel;
8. the benchmark sample rationale and unsupported confusion metrics;
9. the existing map/table and absence of address/home points;
10. rep denial and no-fixture-fallback behavior;
11. the production blockers and limitations.

Ask the owner to classify each area as:

- accepted;
- accepted with a documented limitation;
- requires a bounded corrective fix before acceptance;
- rejected with reason.

Do not silently reinterpret feedback as authorization for Slice C.

REQUIRED VERIFICATION

Before presenting the review:

- verify the local API reads back three markets, 13 source decisions, 168 samples, 168 labels, 13 retention source lanes and `remaining_actionable_home_inventory: null`;
- verify source/benchmark checksums against the implementation report;
- verify owner and rep role behavior;
- verify no raw/private fields in API or browser storage;
- verify no page-level overflow or console/page errors at desktop and mobile;
- verify the raw acquisition inputs remain deleted while permitted audit evidence remains queryable;
- verify no Route Blitzer or production path changed.

If a verified defect is found, propose the smallest corrective patch and obtain owner agreement before editing when the correction materially changes source interpretation, rights posture, benchmark labels, counts, or UI claims. Pure implementation defects within the accepted Slice B contract may be fixed and fully retested.

CLOSEOUT

Record the owner decision in one targeted dated section appended to:

- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`.

If corrective code is changed, update:

- `/root/projects/route-blitzer/docs/market-intelligence/12-slice-b-implementation-report.md`.

Run final whitespace/status checks and report exact changed files.

Do not create a Slice C implementation prompt unless John explicitly requests it after Slice B review. If John accepts Slice B but does not authorize Slice C, stop with the accepted limitations and next decision options.

END STATE

The session ends with an explicit owner acceptance/rejection/corrective-action record for Slice B. It does not end with production deployment, campaign-ready inventory, a paid-source purchase, Google data, Slice C economics, a Route Blitzer handoff, or campaign activation.

---
