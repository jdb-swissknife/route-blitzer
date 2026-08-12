# New Session Prompt — Slice 2: Blitz Campaign and Product Foundation

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Implement Slice 2 of the Blitz Campaign Builder foundation in:

/root/projects/route-blitzer

Authoritative plan:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-foundation.md

Preflight and Slice 1 handoff:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-preflight.md

This session owns only the Blitz Campaign/product schema, data-readiness/scoring adapters, campaign domain services, campaign API, deterministic historical campaign backfill, and tests. Do not implement routes/zones/visit attribution, frontend UI, CoS, voice, browser proof, or production deployment in this slice.

CURRENT BRANCH AND WORKTREE SAFETY

- Continue on branch `feat/blitz-campaign-builder-foundation`.
- HEAD is still `934b7e7`, but Slice 1 is intentionally present as uncommitted working-tree changes.
- Do not create another branch, reset, checkout, clean, stash, discard, overwrite, or stage the current worktree.
- Do not commit, push, open a PR, or deploy unless the user explicitly requests it.
- Preserve these unrelated untracked files:
  - `docs/plans/2026-07-17-georgia-hvac-rebate-tablet-app-plan.md`
  - `docs/research/`
  - `docs/plans/2026-08-09-blitz-campaign-builder-foundation.md`
  - `SESSION-PROMPTS/s9-blitz-campaign-builder-foundation.md`
- Treat the Slice 1 files as prerequisites, not unrelated work. First verify they remain present and typecheck before editing.

ISOLATED DATABASE — HARD GATE

The only authorized database for schema push, DML backfill testing, integration tests, and local runtime checks is the dedicated localhost database:

`route_blitzer_blitz_test`

The default exported `DATABASE_URL` points at `mindvault`; do not modify or query it for this work. Never use a production database.

Before any DB command, derive the test URL without printing credentials and refuse non-local hosts:

    export DATABASE_URL="$(node -e 'const u = new URL(process.env.DATABASE_URL); if (!["localhost","127.0.0.1","::1"].includes(u.hostname)) process.exit(2); u.pathname = "/route_blitzer_blitz_test"; u.search = ""; process.stdout.write(u.toString())')"

If `DATABASE_URL` is absent, the host is not local, or the derived test DB cannot be reached, stop and report the precise blocker. Do not substitute another database or read `.env`/credentials.

SLICE 1 CONTRACT TO PRESERVE

Slice 1 added canonical team foundation behavior:

- `workspaces`, `teams`, `team_memberships`, and append-only `team_member_status_events`;
- team-aware invite creation/redemption;
- request/session workspace and team-membership context;
- centralized paused-membership read-only enforcement;
- deactivated authentication/session revocation;
- `GET /api/teams/current`, roster read, and member status/role mutation APIs;
- idempotent Route Erica team backfill before API startup.

Campaign authorization must use this canonical context. Derive workspace/team from the authenticated session; never trust client-supplied workspace IDs, team IDs, user IDs, or rep names as authorization authority.

Read the current Slice 1 schema, `team-memberships` service, auth middleware, auth routes, route index, manager routes, neighborhoods/scoring code, market-config package, existing migration/backfill conventions, and relevant tests before editing.

PRODUCT AND DOMAIN RULES

Use these terms exactly:

- Market: durable geography and verified data configuration.
- Canonical Team: durable hired-rep roster independent of campaigns.
- Blitz Campaign: time-bound field-sales initiative.
- Customer Project: sold customer job; do not use `project` to name a campaign.

A Blitz Campaign belongs to the session workspace and one canonical team. Campaign participation is temporary and must reference `team_membership_id`; it must never redefine employment status or delete the canonical roster.

Implement the Version 1 product catalog:

- `hvac`
- `solar`
- `battery`

Campaign product roles:

- `targeting`: affects territory score and requires an integer weight.
- `offer_only`: is available to reps but must have weight zero and must not affect score.

Targeting-product weights must total exactly 100. At least one product is required. Campaign activation requires at least one approved targeting product.

DATA HONESTY — NON-NEGOTIABLE

- HVAC may use existing parcel/tract/door-confirmed scoring facts only.
- Solar must expose partial or unavailable readiness until verified sources exist.
- Battery must expose unavailable readiness unless an approved targeting model actually exists.
- Missing factors remain null. They must never silently earn points or be relabeled as zero without explicit unavailable metadata.
- Preserve source-veracity labels: `parcel_verified`, `public_record_verified`, `tract_estimate`, `proxy`, `door_confirmed`, `unavailable`, `dev_only`.
- Never fabricate solar/battery records, factors, coverage, or scores.
- Campaign-specific target/product scores must never overwrite `neighborhoods.knock_score` or other legacy/global scoring truth.

IN SCOPE

1. Schema and constraints

Create and export schema for:

- `products`
- `blitz_campaigns`
- `blitz_campaign_regions`
- `blitz_campaign_products`
- `blitz_campaign_members`
- `blitz_campaign_targets`
- `blitz_campaign_target_product_scores`

Use stable numeric foreign keys, normalized relationships, named indexes/uniqueness constraints, and nullable fields where history/backfill certainty requires them.

Required constraints/validation:

- unique active product code;
- campaign slug unique within workspace;
- end date cannot precede start date;
- one active campaign per workspace, enforced by a partial unique index;
- region unique by campaign/type/value;
- campaign product unique by campaign/product;
- campaign member unique by campaign/team membership;
- target unique by campaign/neighborhood;
- target product score unique by target/product/model version as appropriate;
- service validation that selected membership belongs to the campaign team and is currently active;
- service validation that campaign team belongs to the authenticated session workspace.

The existing `workspaces.active_blitz_campaign_id` is only a nullable seam from Slice 1. The partial unique index on `blitz_campaigns.status = 'active'` is the truth. Do not introduce conflicting dual state. If a pointer is used later, update it transactionally and treat it as a cache.

2. Deterministic product catalog and historical campaign backfill

Implement an idempotent, transactional pure-DML service that:

- seeds/ensures the three product rows without duplicates;
- uses the Slice 1 Route Erica workspace/team;
- creates or reuses one clearly named historical Route Erica/Atlanta prototype campaign;
- attaches existing distinct neighborhood ZIPs as campaign regions where defensible;
- attaches HVAC as a targeting product at 100;
- adds only currently active canonical memberships as historical participants when defensible;
- creates no campaign targets, routes, zones, visits, appointments, or jobs in this slice;
- preserves all pre-existing operational rows untouched;
- uses stable slugs/unique constraints/upserts so reruns do not duplicate rows.

Safe default for this slice: the backfilled original prototype is `completed` or `archived`, never an invented active campaign. Do not infer current operational status from incomplete historical data. A manager will create an active campaign through the new API later.

The startup path may call only pure DML backfill after schema availability. Do not add startup DDL or custom production DDL scripts.

3. Product targeting adapters and readiness service

Create one shared product adapter interface; do not branch product behavior throughout API code.

Implement:

- HVAC adapter: read existing verified neighborhood scoring/breakdown facts and expose readiness/veracity honestly.
- Solar adapter: explicit partial/unavailable readiness; no fabricated score.
- Battery adapter: explicit no-approved-targeting-model/data-required readiness unless verified source data exists in the repository.
- deterministic combined-score service using only approved targeting product scores and configured weights.

The response must expose model/profile version, factor readiness, source-veracity, warnings, coverage/confidence, and score distribution. Offer-only products appear in readiness output but do not contribute to combined scoring.

4. Campaign domain service and API

Add manager/leader-only API behavior:

    GET    /api/products
    GET    /api/blitz-campaigns
    POST   /api/blitz-campaigns
    GET    /api/blitz-campaigns/:id
    PATCH  /api/blitz-campaigns/:id
    POST   /api/blitz-campaigns/:id/preview
    POST   /api/blitz-campaigns/:id/build-targets
    POST   /api/blitz-campaigns/:id/activate
    POST   /api/blitz-campaigns/:id/pause
    POST   /api/blitz-campaigns/:id/complete
    GET    /api/blitz-campaigns/active

Expected campaign fields:

- name, slug, objective;
- start/end date; default creation window is 10 calendar days if no end date is supplied;
- timezone, default `America/New_York`;
- generic ZIP regions for Version 1;
- selected products and roles/weights;
- selected active canonical membership IDs;
- target doors per rep per day;
- status: `draft`, `data_review`, `ready`, `active`, `paused`, `completed`, `archived`.

Endpoint rules:

- managers/leaders may create/update/lifecycle-manage only campaigns in their session workspace/team;
- reps cannot create, edit, activate, pause, or complete campaigns;
- reps may read only campaigns where they have current eligible participation once that representation exists;
- `teamId` in a request body, if retained for compatibility, must equal the session team; derive it from session rather than authorizing by it;
- invalid dates, ZIPs, roles, weights, membership IDs, team/workspace scope, and lifecycle transitions fail clearly;
- a campaign may save as draft with incomplete readiness;
- activation checks dates, regions, targeting product, 100 total targeting weight, active selected canonical members, built targets, and explicit acknowledgement of non-blocking readiness warnings;
- missing all approved targeting models is blocking;
- partial solar readiness may activate only after explicit manager acknowledgement persisted in campaign settings/audit metadata;
- activation must be atomic with the one-active-campaign-per-workspace constraint;
- completion/pause preserve all campaign history.

Preview must return:

- matching and missing ZIPs;
- matched/eligible neighborhood counts;
- estimated doors and rep-days;
- selected active team capacity;
- per-product readiness and source-veracity;
- score distribution where scores exist;
- explicit warnings, blockers, and required acknowledgements.

Target build must:

- select neighborhoods only from campaign ZIP regions;
- run selected targeting adapters;
- write campaign target and product-score rows transactionally;
- be idempotent for unchanged campaign config/model versions;
- mark stale/replaced derived targets safely without deleting history needed by later operational work;
- never mutate legacy neighborhoods, visits, routes, zones, appointments, jobs, or coaching.

OUT OF SCOPE — DO NOT IMPLEMENT IN THIS SESSION

- campaign-scoped zones or zone-membership constraints;
- campaign-scoped route generation or route plan columns;
- campaign attribution on visits/appointments/jobs;
- `home_visit_products`;
- manager/rep campaign pages, wizard, selector, or browser proof;
- CoS tables, text command pipeline, voice recording, transcription, approvals, receipts, or audit UI;
- customer `projects`, installer systems, CRM connectors, billing, drawn polygons, fake solar/battery data, or production deployment;
- a route-optimization rewrite;
- changes to unrelated coaching/callback/agent test failures.

IMPLEMENTATION DISCIPLINE

1. Before editing, run `git status --short --branch`, inspect recent history, and read the complete authoritative plan plus the current Slice 1 files.
2. Confirm the test DB guard before schema push or tests.
3. Make the schema/API/service changes in small verified increments.
4. Use the established isolated test DB only. Do not read or print secrets.
5. Run `pnpm --filter @workspace/db run push` only after setting the guarded test `DATABASE_URL`.
6. Use transactions, database constraints, and idempotency tests; do not rely only on application checks.
7. Keep campaign domain logic in shared services so later UI and CoS use the same rules.
8. Do not patch around failed tests with broad bypasses. Fix root causes inside this slice only.
9. Do not claim skipped or unrelated-cancelled tests as passing.

REQUIRED TESTS AND VERIFICATION

Add focused unit/integration tests that prove:

- product catalog seeding and backfill rerun idempotency;
- Route Erica historical campaign backfill rerun idempotency;
- HVAC readiness derives only from actual existing scoring facts;
- solar/battery unavailable/partial output is honest and never fabricates points;
- deterministic weighting and offer-only exclusion;
- invalid dates, ZIPs, product roles, zero/missing products, and non-100 weights fail;
- manager can create the sample 30084/30087 HVAC 70 + solar 30 + battery offer-only draft;
- paused/deactivated canonical members cannot be selected;
- a member from another team/workspace cannot be selected;
- rep authorization is rejected for campaign mutations;
- preview returns readiness/capacity/warnings/blockers;
- build-targets is rerunnable without duplicates and leaves `neighborhoods.knock_score` unchanged;
- activation fails before required target/warning conditions are met;
- partial readiness activation requires recorded acknowledgement;
- one-active-campaign-per-workspace is transactionally enforced;
- pause and completion retain campaign history;
- existing Slice 1 team/auth tests and existing territory/zone/assignment tests still pass.

Run and report real output for:

    pnpm run typecheck
    pnpm --filter @workspace/api-server exec tsx --test tests/team-foundation.test.ts tests/<new-campaign-tests>.test.ts tests/manager-territory.test.ts tests/manager-zones.test.ts tests/neighborhood-assignments.test.ts
    pnpm --filter @workspace/api-server run build
    pnpm run build

Run the full API test suite once with the isolated DB and `SESSION_SECRET=test-session-secret`. Report its exact result. The known unrelated harness failures must remain clearly separated from Slice 2 results; do not silently ignore them.

Use a short local runtime check against `route_blitzer_blitz_test` after the API build. Confirm startup backfill remains idempotent and `GET /api/healthz` returns 200. Stop the local test server afterward.

DEFINITION OF DONE FOR THIS SLICE

- Slice 1 remains working and unmodified except for necessary shared schema/auth/startup integration.
- Campaign/product schema and constraints exist and are exported.
- Products, campaigns, regions, campaign products, campaign members, campaign targets, and target product scores are normalized and protected by appropriate DB constraints.
- Product catalog and Route Erica historical campaign backfill are deterministic/rerunnable and preserve legacy data.
- HVAC/solar/battery readiness is honest and deterministic.
- Campaign-specific score data is isolated from legacy neighborhood score.
- Manager/leader campaign API works end-to-end on the isolated DB.
- Authorization, team/workspace scope, paused/deactivated eligibility, activation validation, acknowledgement, and one-active-campaign rules are tested.
- Target build is idempotent.
- Typecheck and builds pass.
- New and relevant existing regression tests pass.
- No production deployment, production DB access, commit, or push occurred.

FINAL REPORT

Report:

- current branch and whether anything was committed/pushed/deployed;
- exact files changed;
- isolated DB used, without credentials;
- campaign/product schema and migration/backfill behavior delivered;
- readiness/scoring rules and explicit solar/battery limitations;
- campaign API/lifecycle behavior delivered;
- exact test, build, runtime-check results;
- full API suite result and separately listed unrelated failures;
- known limitations/deferred Slice 3+ work;
- confirmation that production was not accessed or deployed.
```
