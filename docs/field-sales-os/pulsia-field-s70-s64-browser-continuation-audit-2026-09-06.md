# Pulsia Field S70 / S64 verification audit — 2026-09-06

## Scope and repository state

- Worktree: `/root/projects/route-blitzer-second-team-safety`
- Branch: `feature/pulsia-field-second-team-safety`
- No commit, push, deployment, live-service restart, production migration, live hostname, or shared/live-data change was performed.
- `git diff --check` passed at final inspection.

## Exact final changed files

Tracked modifications:

- `artifacts/api-server/src/index.ts`
- `artifacts/api-server/src/lib/blitz-campaigns.ts`
- `artifacts/api-server/src/lib/team-memberships.ts`
- `artifacts/api-server/src/lib/team-scoping.ts`
- `artifacts/api-server/src/lib/visit-access.ts`
- `artifacts/api-server/src/lib/zones.ts`
- `artifacts/api-server/src/routes/appointments.ts`
- `artifacts/api-server/src/routes/home-visits.ts`
- `artifacts/api-server/src/routes/homes.ts`
- `artifacts/api-server/src/routes/manager.ts`
- `artifacts/api-server/src/routes/neighborhoods.ts`
- `artifacts/api-server/src/routes/suggestions.ts`
- `artifacts/api-server/tests/multi-team-isolation.test.ts`
- `artifacts/api-server/tests/team-foundation.test.ts`
- `lib/db/src/seed-test-users.ts`
- `pnpm-lock.yaml`
- `scripts/package.json`
- `scripts/src/import-market.ts`
- `scripts/src/s64-zone-planner-browser-check.ts`

Untracked additions:

- `artifacts/api-server/src/lib/appointment-access.ts`
- `artifacts/api-server/src/lib/team-onboarding.ts`
- `artifacts/api-server/tests/second-team-safety.test.ts`
- `docs/field-sales-os/pulsia-field-s70-s64-browser-continuation-audit-2026-09-06.md`

## Isolated database method

- Every verification target was a newly created, disposable local PostgreSQL clone of `route_blitzer_test_attribution_clean`.
- The fixture clone was behind the repository schema. Before each relevant run, the current repository schema was synchronised only into that disposable clone with the documented `@workspace/db push-force` command. This was never run against a production or shared database.
- Focused/full S70 tests ran against one disposable schema-synchronised clone. The S64 browser result ran against a separate fresh schema-synchronised clone so test-suite residue could not affect browser state.
- The S64 harness starts the already-built API server on a random loopback port and supplies a test-only session secret. It never prints its database connection, cookie, or secret.
- The S64 fixture creates a synthetic manager, zone, membership, status event, and—only where the clean clone lacks it—a controlled legacy-owner workspace/team fixture. It performs this only inside the disposable clone, in explicit test setup rather than startup/login backfill.
- In `finally`, the harness removes the synthetic user, zone, campaign-member dependencies, membership status event, membership, and any locally-created workspace/team, then reads the target rows back.

## S70 verification

Focused suite command:

`pnpm --filter @workspace/api-server exec tsx --test tests/team-foundation.test.ts tests/multi-team-isolation.test.ts tests/second-team-safety.test.ts`

Result: PASS — 15 tests, 0 failures.

Full API suite command:

`pnpm --filter @workspace/api-server test`

Result: PASS — 110 tests, 0 failures.

The S70 focused suite includes synthetic first/second teams and actual `src/index.ts` startup/restart coverage. No S70 authorization behavior was weakened for the browser check.

## Typecheck and build

- `pnpm run typecheck`: PASS.
- `pnpm run build`: PASS.

The client build emitted pre-existing sourcemap-location notices and a bundle-size advisory but exited successfully.

## S64 browser/mobile result — PASSED

Command:

`S64_TEST_DATABASE=<fresh-disposable-schema-synchronised-clone> pnpm exec tsx scripts/src/s64-zone-planner-browser-check.ts`

Result: PASS.

Verified normal component path:

- Synthetic manager login returned 200.
- Territory and the synthetic zone card rendered.
- The planner opened and initially rendered Save Boundary disabled.
- The MapLibre canvas rendered with usable dimensions.
- Playwright Core 1.63.0 used documented genuine browser mouse actions: `mouse.move`, `mouse.down`, repeated `mouse.move`, then `mouse.up` over the canvas.
- That real pointer trace completed a non-degenerate polygon through the normal component/TerraDraw completion path.
- Save Boundary enabled.
- The preview counter updated.
- Save closed the planner.
- Direct database read-back confirmed a persisted boundary with at least three points.
- The synthetic cleanup read-back passed.

The harness does not use raw CDP input dispatch, DOM-event dispatch, TerraDraw `addFeatures`, direct store mutation, the `__zonePlanner` probe, or a private completion callback. No direct-store diagnostic fallback remains.

## Legacy-data policy retained

- Startup does not enumerate users or assign missing members/invites to Route Erica/team 1.
- Explicit onboarding is tenant/team scoped and idempotent.
- The controlled historical Route Erica foundation remains fixture-compatible but is not invoked at application startup and does not perform login/startup enrollment.
- No production migration or legacy-row relabeling was performed.

## Remaining risks

- The isolated fixture requires schema synchronisation because its source clone is behind the repository schema. The schema-sync command is permitted only for a newly created disposable local clone; it must never be pointed at production or shared data.
- The browser result is Chromium/Playwright coverage. It establishes the real browser pointer path, but it is not a substitute for a future manual Safari/iOS device check.
- No deployment, production migration, live-data mutation, or live-service restart is authorized by this verification.

## Fresh readiness verification — 2026-09-07

John changed sequencing so a controlled current-state Pulsia Field test may proceed without waiting for Data Router V1. Data Router work remains separate and does not change the S70 safety gate.

Fresh disposable verification passed:

- disposable database `pulsia_field_readiness_20260907171512_14164` was cloned from `route_blitzer_test_attribution_clean`, schema-synchronised, used for tests/build, and dropped; catalog read-back returned zero databases with that name;
- focused S70 suite: 15 tests, 15 passed, 0 failed;
- full API suite: 110 tests, 110 passed, 0 failed;
- `pnpm run typecheck`: passed;
- `pnpm run build`: passed with only the previously documented sourcemap and bundle-size advisories;
- separate disposable browser database `pulsia_field_browser_20260907171808_31169` was schema-synchronised, used, and dropped; catalog read-back returned zero databases with that name;
- S64 Chromium/Playwright browser gate: 12 checks passed, including real pointer-drawn polygon persistence and synthetic cleanup read-back;
- `git diff --check`: passed.

Read-only live metadata inventory found no ready HomeRun/Route Erica campaign dataset for the new controlled test:

- campaign 242, `MN 55331 Excelsior Field Test`, is active with 6,640 homes but belongs to the existing Toledo pilot workspace/team;
- campaign 363, `JB Tampa test`, is active with 17,442 homes but also belongs to the Toledo pilot workspace/team;
- campaign 312, `Route Erica Atlanta Prototype`, is completed, has zero campaign homes, and its region list contains mixed historical/test ZIPs rather than a clean field-test boundary.

No campaign or dataset was activated, imported, enriched, or mutated during this inventory. John must approve exact ZIP/area boundaries, actual addresses, and source rights before either Georgia field-test campaign is loaded or activated; copying Toledo-pilot data into HomeRun or treating the completed Atlanta prototype as ready is not authorized.

## Post-main integration verification — 2026-09-07

After the S70 safety commit was created, current `origin/main` was merged into the isolated branch. `main` added campaign territory assignment-mode controls and overlapped four S70 paths. Three paths merged automatically. `scripts/src/s64-zone-planner-browser-check.ts` was resolved manually by preserving the safer Playwright/disposable-database harness and adding deterministic checks for the new Campaigns-page and Territory-page assignment controls.

Fresh post-merge verification used separate disposable database clones and a test-only `SESSION_SECRET`:

- full API suite: `111` passed, `0` failed;
- API typecheck: passed;
- scripts typecheck: passed;
- sales-outreach typecheck: passed;
- API production build: passed;
- sales-outreach production build: passed with only the existing sourcemap and chunk-size warnings;
- S64 Chromium/Playwright browser gate: `15` checks passed, including both assignment controls, a real pointer-drawn polygon, persistence, and cleanup;
- disposable-database cleanup read-back: `0` matching `pfbrowser*`, `pfmerge*`, or `pulsia_field_*` databases remain;
- `git diff --check` and staged diff check: passed.

The first merged-suite attempt omitted `SESSION_SECRET` and failed at the current local-auth startup guard. Rerunning with a test-only secret passed all `111` tests. Early browser reruns also exposed that campaign integration can render two map canvases. The harness now scopes pointer input to the map inside the open full-screen planner; the final run passed all `15` checks. These were test-harness integration corrections only. No live database, application process, deployment, DNS/tunnel, customer data, or production service was changed.

John confirmed by Speko call that the first HomeRun test geographies are Savannah and surrounding area plus Augusta and surrounding area. Geography approval does not yet approve exact ZIP boundaries, address data, source rights, data loading, campaign activation, or deployment.
