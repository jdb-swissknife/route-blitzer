# New Session Prompt — Slice 3: Campaign-Scoped Territory and Zones

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Implement Slice 3 of the Blitz Campaign Builder in:

/root/projects/route-blitzer

Authoritative product plan:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-foundation.md

Slice 2 handoff:

/root/projects/route-blitzer/SESSION-PROMPTS/s10-blitz-campaign-and-product-foundation.md

Slice 3 is the next narrow vertical slice after the campaign/product foundation:

Campaign-scoped territory and zone ownership.

A manager must be able to open a specific Blitz Campaign and see only that campaign’s eligible target territory and zones. A zone must belong to one campaign, its neighborhood membership must be campaign-scoped, and its owner must be an eligible active canonical team member from that campaign. Historical campaigns must remain queryable without colliding with current campaign territory.

Do not implement route generation, visit attribution, product-interest capture, frontend UI, CoS, voice, or production deployment in this slice.

CURRENT BRANCH AND WORKTREE SAFETY

- Continue on branch `feat/blitz-campaign-builder-foundation`.
- HEAD remains the foundation commit `934b7e7`; Slice 1 and Slice 2 are intentionally uncommitted working-tree changes.
- Do not create another branch.
- Do not reset, checkout, clean, stash, discard, overwrite, or stage existing work.
- Do not commit, push, open a PR, or deploy unless explicitly requested.
- Preserve all existing unrelated untracked files, especially:
  - `docs/research/`
  - `docs/benchmarks/`
  - `docs/plans/`
  - `SESSION-PROMPTS/`
- First inspect `git status --short --branch` and recent history.
- Treat all existing Slice 1 and Slice 2 changes as prerequisites. Do not rewrite them broadly.

ISOLATED DATABASE — HARD GATE

The only authorized database for schema push, backfill testing, integration tests, and runtime checks is:

`route_blitzer_blitz_test`

The default exported `DATABASE_URL` may point to `mindvault`. Never query or modify that database for this work. Never use a production database.

Before any DB command, derive and validate the isolated URL without printing credentials:

    export DATABASE_URL="$(node -e 'const u = new URL(process.env.DATABASE_URL); if (!["localhost","127.0.0.1","::1"].includes(u.hostname)) process.exit(2); u.pathname = "/route_blitzer_blitz_test"; u.search = ""; process.stdout.write(u.toString())')"

If `DATABASE_URL` is absent, non-local, or the isolated DB is unreachable, stop and report the precise blocker. Do not substitute another database. Do not read `.env` files or print credentials.

Use `pnpm --filter @workspace/db run push` only after this guard is satisfied. No startup DDL, custom production migration, or deployment is allowed.

SLICE 2 CONTRACT TO PRESERVE

Slice 2 delivered and verified the following. Preserve the behavior:

- Product catalog: `hvac`, `solar`, `battery`.
- Campaign tables:
  - `products`
  - `blitz_campaigns`
  - `blitz_campaign_regions`
  - `blitz_campaign_products`
  - `blitz_campaign_members`
  - `blitz_campaign_targets`
  - `blitz_campaign_target_product_scores`
- Campaign status lifecycle:
  - `draft`
  - `data_review`
  - `ready`
  - `active`
  - `paused`
  - `completed`
  - `archived`
- One active campaign per workspace through the partial unique index.
- Campaigns belong to the authenticated session workspace and canonical session team.
- Campaign participation references `team_membership_id`; it never replaces canonical employment data.
- Only active canonical memberships can be selected for campaign work.
- Reps cannot create, edit, activate, pause, or complete campaigns.
- Paused/deactivated memberships cannot be selected for new campaign work.
- HVAC scoring uses existing verified parcel/tract/door scoring facts only.
- Solar and battery do not fabricate factors or scores.
- Offer-only products never affect targeting scores.
- Campaign target scores never overwrite `neighborhoods.knock_score`.
- Target building is idempotent and preserves stale/history rows safely.
- Route Erica product and historical campaign backfill is transactional and rerunnable.
- Existing canonical team leader is preserved during reruns.

Current Slice 2 API surface:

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

Slice 2 verification already passed independently:

- `pnpm run typecheck`
- `pnpm run build`
- `pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaigns.test.ts` — 4/4 passed
- Isolated schema push to `route_blitzer_blitz_test`
- Fresh rebuilt runtime `GET /api/healthz` — HTTP 200, `{ "status": "ok" }`

Known baseline test limitations are unrelated to this slice and must remain separately identified rather than silently ignored:

- Full API suite has pre-existing agent/coaching/callback harness failures.
- `team-foundation.test.ts` assumes a fresh shared Route Erica leader and is not reliable against a persistent shared test workspace.
- Do not “fix” those by weakening campaign authorization or by deleting shared test data.

CURRENT ZONE/TERRITORY MODEL

Inspect these actual files before editing:

- `lib/db/src/schema/zones.ts`
- `lib/db/src/schema/neighborhoods.ts`
- `lib/db/src/schema/neighborhood-assignments.ts`
- `lib/db/src/schema/blitz-campaigns.ts`
- `lib/db/src/schema/blitz-campaign-targets.ts`
- `artifacts/api-server/src/lib/zones.ts`
- `artifacts/api-server/src/routes/manager.ts`
- `artifacts/api-server/src/routes/blitz-campaigns.ts`
- `artifacts/api-server/src/lib/blitz-campaigns.ts`
- `artifacts/api-server/src/lib/team-memberships.ts`
- relevant zone, territory, assignment, and campaign tests

Current legacy facts:

- `zones` has `planning_scope_key`, `owner_rep_user_id`, `status`, and sort/name uniqueness scoped by `planning_scope_key`.
- `zone_neighborhoods` currently belongs to `zone_id` and has a global unique neighborhood membership constraint.
- `buildManagerZoneRows()` reads all active zones, joins `zone_neighborhoods`, and calculates neighborhood/zone hulls.
- `/api/manager/territory` and `/api/manager/zones` are legacy manager-wide views.
- `/api/manager/zones/:id/owner` changes the owner and synchronizes legacy primary neighborhood assignments.
- Legacy neighborhood assignments and visits remain historical operational truth and must not be deleted by this slice.

ARCHITECTURE REQUIREMENTS

1. Do the architecture check before editing.

Determine whether `planning_scope_key` is only a legacy compatibility field or can safely coexist with an explicit campaign foreign key. Prefer explicit `blitz_campaign_id` relationships for campaign authorization and filtering. Do not authorize a campaign from a client-provided `planningScopeKey`.

2. Add campaign scope to zones safely.

The likely direction is:

- add nullable `blitz_campaign_id` to `zones`;
- add nullable `blitz_campaign_id` to `zone_neighborhoods`, or derive it only when the zone relation is unambiguous;
- add foreign keys to `blitz_campaigns` with restrictive/correct delete behavior;
- preserve legacy rows with null campaign scope;
- add named indexes for campaign lookup and campaign/status lookup;
- ensure a zone and its neighborhood memberships cannot cross campaigns;
- enforce that a campaign-scoped zone belongs to the same campaign as its neighborhood membership.

Do not blindly implement this model if inspection shows a better existing compatibility pattern. Document the chosen invariant in code/tests.

3. Replace the global neighborhood-in-one-zone assumption only for campaign-scoped territory.

Required behavior:

- A neighborhood may belong to at most one active zone within one campaign.
- The same neighborhood may participate in zones belonging to different historical campaigns.
- Legacy null-campaign zone rows must remain readable and must not be silently reassigned.
- Keep unique `(zone_id, neighborhood_id)`.
- Use a carefully designed partial/named uniqueness strategy so null legacy rows do not create accidental cross-campaign authorization holes.
- Do not delete old zone membership history to make a new campaign fit.

4. Enforce campaign target membership.

A campaign-scoped zone may contain only neighborhoods represented by that campaign’s `blitz_campaign_targets` and only non-stale/eligible target states appropriate to the product decision. It must not be possible to attach an arbitrary neighborhood merely because its ZIP matches.

The service must validate:

- campaign exists in the authenticated session workspace and team;
- zone exists in that campaign;
- neighborhood is a campaign target;
- target is not stale/excluded when assigning active territory;
- no duplicate campaign-zone-neighborhood membership;
- no neighborhood is assigned to two active zones in the same campaign;
- the operation is manager/leader-only unless a future explicit rep action is added.

5. Enforce canonical owner eligibility.

Zone ownership must be resolved through canonical team membership, not only `users.role` or a client-supplied username.

A campaign zone owner must:

- belong to the campaign’s canonical team;
- have an active `team_memberships` row;
- not be paused or deactivated;
- be a rep for rep-owned zones unless the existing product decision explicitly permits manager ownership;
- not be inferred from `repName`.

Changing a zone owner must be transactional with any legacy primary-assignment synchronization. Preserve prior assignment history. Do not revoke shared/supporting access accidentally.

6. Keep legacy APIs compatible.

Legacy `/api/manager/zones` and `/api/manager/territory` may remain as compatibility views, but new campaign endpoints must not silently return global territory.

Use explicit campaign-scoped endpoints, at minimum:

    GET   /api/blitz-campaigns/:id/territory
    GET   /api/blitz-campaigns/:id/zones

If zone mutation is required for a complete vertical slice, add narrowly scoped manager endpoints such as:

    POST  /api/blitz-campaigns/:id/zones
    PATCH /api/blitz-campaigns/:id/zones/:zoneId/owner
    PUT   /api/blitz-campaigns/:id/zones/:zoneId/neighborhoods

Only add mutation endpoints that are supported by a shared domain service and tested end-to-end. Do not add frontend UI in this slice.

API behavior:

- Managers/leaders see only campaigns in their authenticated workspace/team.
- Reps can read only campaigns where they are eligible selected participants.
- Reps must not mutate zones or territory ownership.
- Campaign IDs and zone IDs from URL/body are authorization inputs to validate, never authorization authority.
- A zone from another campaign must return a scoped not-found or explicit scope error, not leak details.
- Paused/deactivated owners cannot be assigned.
- A campaign with no built targets returns a clear empty/readiness response rather than global territory.

7. Preserve operational history.

This slice must not implement campaign attribution on routes, home visits, appointments, or jobs. Do not add route-generation behavior yet. Do not mutate legacy visits, routes, appointments, jobs, or coaching records.

Historical Route Erica zones should remain readable. If historical zones can be defensibly attached to the backfilled historical campaign, implement a deterministic idempotent backfill. If attribution is not defensible, preserve null campaign scope and document why. Never invent campaign attribution.

IN SCOPE

- Schema changes for campaign-scoped zones and zone memberships.
- Named constraints/indexes and compatibility handling for legacy null-scope rows.
- Shared campaign territory/zone domain service.
- Campaign-scoped territory read API.
- Campaign-scoped zone read API.
- Minimal manager-only zone creation/ownership/membership mutation if needed for a complete vertical slice.
- Canonical active-member owner validation.
- Campaign-target membership validation.
- Transactional owner and membership updates.
- Deterministic historical zone backfill only where defensible.
- Focused unit/integration tests.
- Documentation of the chosen legacy compatibility model.

OUT OF SCOPE — DO NOT IMPLEMENT

- Route generation or route-plan campaign IDs.
- Campaign attribution on home visits, appointments, jobs, or customer projects.
- Product-interest capture or `home_visit_products`.
- Campaign summary/performance analytics.
- Manager/rep campaign wizard or frontend pages.
- Global UI navigation changes.
- CoS action registry, text commands, voice, transcription, approvals, receipts, or audit UI.
- Solar/battery scoring changes.
- Rewriting the route optimizer.
- Deleting or rewriting existing zones, assignments, routes, visits, appointments, jobs, users, or coaching history.
- Production deployment or production database access.

REQUIRED TESTS

Add focused tests that prove:

1. Schema/relationship integrity:

- campaign-scoped zone can be created;
- zone membership references the same campaign;
- cross-campaign zone/neighborhood membership is rejected;
- duplicate neighborhood membership inside one campaign is rejected;
- same neighborhood can belong to separate historical campaigns;
- legacy null-scope rows remain readable;
- named constraints/indexes are present after isolated schema push.

2. Authorization:

- manager can read territory/zones for their campaign;
- manager cannot read a campaign from another workspace/team;
- rep can read only a selected eligible campaign;
- rep cannot read an unrelated campaign;
- rep cannot mutate zones or owners;
- paused/deactivated members cannot own new campaign zones;
- an active rep from another team cannot become a zone owner;
- client-provided team/workspace/user/rep identifiers cannot bypass session scope.

3. Target and owner rules:

- zone membership requires a campaign target;
- stale/excluded targets cannot be assigned as active territory;
- owner must be an active canonical member of the campaign team;
- owner change preserves historical assignment data;
- owner synchronization and zone mutation are atomic;
- failed mutation leaves both zone and assignment state unchanged.

4. Response behavior:

- campaign territory returns only campaign target neighborhoods;
- campaign zones return zone owner, campaign ID, neighborhoods, score/tier, estimated knocks, and hull data where available;
- an empty campaign returns an explicit empty result/readiness state;
- legacy manager territory/zones behavior remains passing;
- historical campaign lookup remains possible.

5. Backfill/idempotency:

- any historical zone backfill is rerunnable;
- rerunning creates no duplicate zone or membership rows;
- no unrelated route/visit/appointment/job rows change;
- legacy `neighborhoods.knock_score` remains unchanged.

ISOLATED VERIFICATION

Before DB commands, confirm the local-only isolated URL guard. Then run:

    pnpm --filter @workspace/db run push
    pnpm run typecheck
    pnpm --filter @workspace/api-server exec tsx --test tests/<new-slice3-tests>.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/manager-territory.test.ts tests/manager-zones.test.ts tests/neighborhood-assignments.test.ts tests/<new-slice3-tests>.test.ts
    pnpm --filter @workspace/api-server run build
    pnpm run build

Run the full API suite once with:

    SESSION_SECRET=test-session-secret pnpm --filter @workspace/api-server test

Report its exact result. Keep unrelated pre-existing failures and shared persistent-test-workspace fixture failures clearly separated from Slice 3 results. Do not claim the full suite passed if it did not.

Run a local runtime check against `route_blitzer_blitz_test`:

- startup backfill remains idempotent;
- `GET /api/healthz` returns HTTP 200;
- stop the local test server afterward.

DEFINITION OF DONE

Slice 3 is complete only when:

- campaign-scoped zone and zone-neighborhood relationships exist with explicit authorization-safe invariants;
- legacy null-scope zone data remains usable;
- campaign territory never falls back to global territory accidentally;
- a campaign can expose only its own targets and zones;
- a neighborhood can participate in separate historical campaigns without violating current-campaign uniqueness;
- zone owners are validated through active canonical team membership;
- paused/deactivated/cross-team owners are rejected;
- zone membership is limited to campaign targets;
- owner/membership updates are transactional and history-preserving;
- campaign-scoped APIs are manager/leader protected and rep reads are participant-scoped;
- relevant legacy territory/zone/assignment tests pass when run independently;
- focused Slice 3 integration tests pass on `route_blitzer_blitz_test`;
- typecheck and builds pass;
- full-suite results and unrelated failures are reported honestly;
- no production database, deployment, commit, push, or PR occurred.

FINAL REPORT

Report:

- branch and current worktree state;
- whether anything was committed, pushed, or deployed;
- exact files changed;
- chosen schema/legacy compatibility model;
- campaign-scoped territory/zone API behavior;
- owner and target authorization rules;
- historical backfill behavior and idempotency;
- isolated database used, without credentials;
- exact test, typecheck, build, schema-push, and runtime results;
- full API suite result with unrelated failures separated;
- known limitations deferred to Slice 4+;
- confirmation that production was not accessed or deployed.
```
