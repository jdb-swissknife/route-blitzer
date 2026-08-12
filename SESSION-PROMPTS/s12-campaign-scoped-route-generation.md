# New Session Prompt — Slice 4: Campaign-Scoped Route Generation

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Implement Slice 4 of the Blitz Campaign Builder in:

/root/projects/route-blitzer

Authoritative product plan:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-foundation.md

Slice 3 handoff:

/root/projects/route-blitzer/SESSION-PROMPTS/s11-campaign-scoped-territory-and-zones.md

Slice 3 compatibility note:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-territory-compatibility.md

Slice 4 is the next narrow vertical slice after campaign-scoped territory and zones:

Campaign-scoped route plans and deterministic route generation.

A manager must be able to generate a route plan for an eligible participating rep on a specific Blitz Campaign and date. The generated plan must select only that campaign’s eligible target neighborhoods, preserve campaign/team/member authorization, remain idempotent, and keep legacy non-campaign route plans readable. A rep may read only their own eligible campaign route plans and must not generate or mutate route plans.

Do not implement home-visit campaign attribution, product-interest capture, appointment attribution, campaign analytics, frontend UI, CoS, voice, or production deployment in this slice.

CURRENT BRANCH AND WORKTREE SAFETY

- Continue on branch `feat/blitz-campaign-builder-foundation`.
- HEAD remains the foundation commit `934b7e7`; Slice 1 through Slice 3 are intentionally uncommitted working-tree changes.
- Do not create another branch.
- Do not reset, checkout, clean, stash, discard, overwrite, or stage existing work.
- Do not commit, push, open a PR, or deploy unless explicitly requested.
- Preserve all existing unrelated untracked files, especially:
  - `docs/research/`
  - `docs/benchmarks/`
  - `docs/plans/`
  - `SESSION-PROMPTS/`
- First inspect `git status --short --branch` and recent history.
- Treat all existing Slice 1, Slice 2, and Slice 3 changes as prerequisites. Do not rewrite them broadly.

ISOLATED DATABASE — HARD GATE

The only authorized database for schema push, backfill testing, integration tests, and runtime checks is:

`route_blitzer_blitz_test`

The default exported `DATABASE_URL` may point to `mindvault`. Never query or modify that database for this work. Never use a production database.

Before any DB command, derive and validate the isolated URL without printing credentials:

    export DATABASE_URL="$(node -e 'const u = new URL(process.env.DATABASE_URL); if (!["localhost","127.0.0.1","::1"].includes(u.hostname)) process.exit(2); u.pathname = "/route_blitzer_blitz_test"; u.search = ""; process.stdout.write(u.toString())')"

If `DATABASE_URL` is absent, non-local, or the isolated DB is unreachable, stop and report the precise blocker. Do not substitute another database. Do not read `.env` files or print credentials.

Use `pnpm --filter @workspace/db run push` only after this guard is satisfied. No startup DDL, custom production migration, or deployment is allowed.

SLICE 3 CONTRACT TO PRESERVE

Slice 3 delivered and independently verified the following. Preserve the behavior:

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

Slice 3 campaign-scoped territory and zone behavior:

- `zones.blitz_campaign_id` is nullable so legacy zones remain null-scoped.
- `zone_neighborhoods.blitz_campaign_id` is nullable so legacy memberships remain readable.
- Both campaign columns have explicit foreign keys to `blitz_campaigns`.
- `planning_scope_key` remains a legacy compatibility field and is never an authorization boundary.
- Campaign-zone and membership campaign equality is enforced by the shared territory service transactionally. Do not authorize from a client-provided planning scope.
- Active campaign membership uniqueness is scoped by `(blitz_campaign_id, neighborhood_id)`.
- Active zone membership uniqueness is scoped by `(zone_id, neighborhood_id)`.
- `zone_neighborhoods.revoked_at` preserves membership replacement history.
- Historical legacy zones are not automatically attached to the Route Erica campaign when attribution cannot be proven.
- Legacy `/api/manager/territory` and `/api/manager/zones` remain compatibility views.
- Legacy manager owner mutation cannot mutate campaign-scoped zones through the weaker legacy path.

Current Slice 3 API surface:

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
    GET    /api/blitz-campaigns/:id/territory
    GET    /api/blitz-campaigns/:id/zones
    POST   /api/blitz-campaigns/:id/zones
    PATCH  /api/blitz-campaigns/:id/zones/:zoneId/owner
    PUT    /api/blitz-campaigns/:id/zones/:zoneId/neighborhoods

Slice 3 verification already passed:

- `pnpm run typecheck`
- `pnpm run build`
- isolated schema push to `route_blitzer_blitz_test`
- focused Slice 3 integration test: 2/2 passed
- combined territory/zone/assignment/Slice 3 tests: 7/7 passed
- isolated runtime `GET /api/healthz`: HTTP 200, `{ "status": "ok" }`

Known baseline test limitations are unrelated and must remain separately identified:

- Full API suite has pre-existing agent/coaching/callback harness failures.
- `team-foundation.test.ts` assumes a fresh shared Route Erica leader and is not reliable against the persistent shared test workspace.
- Do not fix those by weakening campaign authorization or deleting shared test data.

CURRENT LEGACY ROUTE MODEL

Inspect these actual files before editing:

- `lib/db/src/schema/route-plans.ts`
- `artifacts/api-server/src/routes/route-plans.ts`
- `artifacts/api-server/src/routes/index.ts`
- relevant route-plan, team-membership, campaign, territory, and assignment tests
- `lib/db/src/schema/blitz-campaigns.ts`
- `lib/db/src/schema/blitz-campaign-members.ts`
- `lib/db/src/schema/blitz-campaign-targets.ts`
- `lib/db/src/schema/zones.ts`
- `artifacts/api-server/src/lib/blitz-campaign-territory.ts`
- `artifacts/api-server/src/lib/blitz-campaigns.ts`
- `artifacts/api-server/src/lib/team-memberships.ts`
- `artifacts/api-server/src/middlewares/local-auth.ts`

Current legacy facts:

- `route_plans` currently has `id`, `rep_name`, `route_date`, `status`, `total_doors`, `estimated_time_min`, and `created_at`.
- `route_plan_neighborhoods` currently has `route_plan_id`, `neighborhood_id`, `stop_order`, `drive_time_from_prev_min`, and `drive_dist_from_prev_miles`.
- Legacy route plans are identified by the absence of campaign scope and still use `rep_name`.
- `GET /api/routes` reads route plans by `repName` and date range.
- `POST /api/routes/generate` globally selects neighborhoods by legacy score/cooldown and writes legacy route plans.
- Legacy route generation currently avoids neighborhoods assigned to any existing route plan, not campaign-scoped route plans.
- Legacy route generation uses geographic clustering and OSRM with a haversine fallback.
- `PUT /api/routes/:id/status` mutates route status without campaign scope.
- The global router applies `requireAuth` and `requireActiveOperationalMembership` before operational routes.
- Paused members retain read access but must not perform operational mutations.
- Existing route, visit, appointment, job, and coaching history must not be deleted or rewritten by this slice.

ARCHITECTURE REQUIREMENTS

1. Do the architecture check before editing.

Trace the route-plan creation, read, replacement, and status paths. Decide whether the new campaign route plan should store:

- nullable `blitz_campaign_id`;
- nullable canonical `team_membership_id`;
- nullable `rep_user_id` for direct ownership lookup;
- legacy `rep_name` retained for compatibility.

Prefer canonical membership ownership for new campaign route plans. Do not use `repName` or a client-supplied username as authorization. Do not assume `users.role` is sufficient.

Document the chosen relation and compatibility model in code/tests. If a composite database constraint would conflict with legacy null rows or Drizzle push ordering, do not add a fragile constraint blindly; enforce the invariant in the shared transactional service and add the strongest reliable named foreign keys/indexes available.

2. Add campaign scope to route plans safely.

The likely direction is:

- add nullable `blitz_campaign_id` to `route_plans` with restrictive/correct delete behavior;
- add nullable `team_membership_id` to `route_plans` with the correct canonical membership foreign key;
- add nullable `rep_user_id` if needed for efficient ownership and historical compatibility;
- preserve nullable legacy fields and existing rows;
- add named indexes for campaign/date, campaign/member/date, and route status lookup;
- add a named uniqueness strategy that prevents duplicate active/planned route plans for the same campaign, eligible team member, and route date while allowing legacy null-scope rows;
- do not delete or rewrite existing route plans.

Do not add campaign IDs to home visits, appointments, jobs, or customer projects in this slice.

3. Define campaign route eligibility.

A campaign route plan may be generated only when:

- the campaign exists in the authenticated session workspace and team;
- the campaign is `active` or another explicitly documented generation-eligible state;
- the route date is within the campaign start/end dates in the campaign timezone;
- the selected team membership belongs to the campaign team;
- the selected team membership is an active canonical membership;
- the selected membership is a selected campaign participant;
- the selected member is a rep for rep-owned routes;
- paused/deactivated members cannot receive new routes;
- the campaign has built targets;
- each selected neighborhood is a campaign target in an eligible state;
- stale, excluded, or nonexistent campaign targets are not routed;
- a neighborhood is not duplicated within the generated route;
- rerunning the same request does not create duplicate route plans or duplicate stops.

Do not select candidates from all neighborhoods by ZIP or legacy score. Campaign target membership is the authority. Use campaign target score/tier and campaign territory data as the candidate source.

4. Preserve route-generation behavior without rewriting the optimizer.

Reuse the existing geographic clustering, nearest-neighbor ordering, OSRM drive estimates, and haversine fallback only where appropriate. Do not rewrite the weighted route optimizer in this slice.

Create a shared campaign route-generation service rather than putting campaign authorization and writes directly inside Express handlers. The service should:

- validate context and campaign/member scope;
- select eligible campaign targets deterministically;
- exclude neighborhoods already assigned to another active/planned route for the same campaign/member/date according to the chosen product rule;
- preserve stable ordering for equal scores and coordinates;
- calculate stop order and drive estimates;
- write the route plan and stops transactionally;
- return a route receipt/result with campaign ID, route plan ID, member ID, date, stop count, and any readiness warnings.

Make the drive-estimate dependency testable. Tests must not depend on an unreliable external OSRM network call. Use an injectable/mockable estimator or a deterministic fallback for tests while preserving production fallback behavior.

5. Add explicit campaign route APIs.

At minimum, add narrowly scoped endpoints such as:

    GET   /api/blitz-campaigns/:id/routes
    POST  /api/blitz-campaigns/:id/routes/generate
    GET   /api/blitz-campaigns/:id/routes/:routePlanId
    PATCH /api/blitz-campaigns/:id/routes/:routePlanId/status

Use the existing route naming if inspection shows a better compatibility pattern, but do not make campaign APIs depend on global `/api/routes` behavior.

Suggested generate body:

    {
      "teamMembershipId": 123,
      "routeDate": "2026-08-20",
      "maxStops": 6,
      "startLat": 33.75,
      "startLng": -84.39
    }

Validate all body and URL values. URL IDs and body IDs are authorization inputs to validate, never authorization authority.

Response behavior:

- campaign route responses include campaign ID;
- route plan owner includes canonical membership/user identity where available;
- stops include target score/tier, estimated knocks, stop order, and drive estimates where available;
- empty eligible territory returns a clear empty/readiness result, never global candidates;
- a route from another campaign returns a scoped not-found or explicit scope error;
- legacy route endpoints remain compatible and must not accidentally expose campaign route plans unless explicitly documented and tested.

6. Enforce authorization.

Managers/leaders:

- may read campaign routes in their authenticated workspace/team;
- may generate a route for an eligible selected rep;
- may change route status only through the campaign-scoped route service;
- may not use a client-supplied team/workspace/rep identifier to bypass session scope.

Reps:

- may read only route plans for campaigns where they are selected eligible participants;
- may read only their own campaign route plans unless an existing product rule explicitly permits broader team visibility;
- may not generate routes;
- may not reassign ownership;
- may not mutate route status while paused/deactivated;
- must receive scoped not-found behavior for unrelated campaigns/routes.

Legacy `/api/routes` behavior:

- preserve existing legacy null-campaign route compatibility;
- do not let the legacy generate endpoint create campaign route plans;
- do not let legacy route IDs bypass campaign scope or mutate campaign route plans;
- preserve paused-member read-only behavior and existing route tests.

7. Preserve operational history.

This slice must not implement campaign attribution on home visits, appointments, jobs, or customer projects. Do not add route-generation behavior that mutates visits or creates campaign attribution side effects.

Do not delete or rewrite existing route plans, route stops, visits, appointments, jobs, users, assignments, or coaching history. If an existing legacy route cannot be defensibly attached to a campaign, preserve it null-scoped and document why.

IN SCOPE

- Schema changes for nullable campaign-scoped route plans.
- Canonical team membership and rep ownership for new campaign routes.
- Named route-plan campaign/member/date indexes and compatibility handling.
- Shared campaign route-generation domain service.
- Campaign-scoped route list/detail APIs.
- Campaign-scoped route generation API.
- Campaign-scoped route status mutation if required for a complete vertical slice.
- Deterministic campaign target selection and route-plan idempotency.
- Testable drive-estimate abstraction with OSRM/haversine compatibility.
- Focused unit/integration tests.
- Documentation of the chosen legacy route compatibility model.

OUT OF SCOPE — DO NOT IMPLEMENT

- Campaign attribution on `home_visits`.
- Product-interest capture or `home_visit_products`.
- Appointment, job, or customer-project campaign attribution.
- Campaign summary/performance analytics.
- Frontend route/campaign pages or global navigation changes.
- CoS action registry, text commands, voice, transcription, approvals, receipts, or audit UI.
- Solar/battery scoring changes.
- Full weighted route optimizer rewrite.
- Destructive route/history cleanup.
- Automatic historical campaign attribution when evidence is insufficient.
- Production deployment or production database access.

REQUIRED TESTS

Add focused tests that prove:

1. Schema/relationship integrity:

- campaign-scoped route plan can be created;
- route plan references the intended campaign;
- route plan ownership references the canonical team membership correctly;
- campaign/member/date named indexes exist after isolated schema push;
- legacy null-campaign route plans remain readable;
- campaign route plans do not collide with legacy route-plan uniqueness;
- route stops remain linked to their route plan and preserve stop order.

2. Campaign targeting and idempotency:

- generation uses only the campaign’s built targets;
- arbitrary same-ZIP neighborhoods are not selected;
- stale/excluded targets cannot be routed;
- a campaign with no built targets returns a clear readiness response;
- duplicate neighborhoods are not placed in one route;
- rerunning the same generation request does not create duplicate route plans or stops;
- a neighborhood can be routed in separate historical campaigns;
- active/planned duplicate route generation for the same campaign/member/date is rejected or deterministically refreshed according to the documented product rule;
- no unrelated legacy route, visit, appointment, job, or neighborhood score rows change.

3. Authorization:

- manager/leader can generate a route for a selected active campaign rep;
- manager cannot generate for a rep from another team;
- manager cannot generate for a paused/deactivated member;
- manager cannot generate for an unselected campaign member;
- rep can read their own selected campaign route;
- rep cannot read an unrelated campaign route;
- rep cannot generate routes;
- rep cannot mutate route ownership/status outside the allowed read-only behavior;
- URL campaign/route IDs and body team/member IDs cannot bypass session workspace/team scope;
- a route plan from another campaign returns scoped not-found or scope error;
- legacy route endpoints remain passing and cannot mutate campaign routes through ID guessing.

4. Response behavior:

- campaign route list is campaign-scoped;
- route detail includes campaign ID, canonical owner/member, route date/status, ordered stops, target score/tier, estimated knocks, and drive estimates where available;
- empty campaign route generation returns explicit empty/readiness information;
- route status transitions reject invalid transitions without partial writes;
- failed generation leaves route-plan and stop state unchanged;
- paused members retain permitted read access but cannot perform route mutations.

5. Legacy compatibility:

- existing null-scope route plans remain readable through `/api/routes`;
- existing legacy generation behavior remains passing independently;
- legacy endpoint responses do not silently include campaign route plans unless explicitly documented;
- existing route/territory/assignment tests remain passing when run independently.

ISOLATED VERIFICATION

Before every DB command, confirm the local-only isolated URL guard. Then run:

    pnpm --filter @workspace/db run push
    pnpm run typecheck
    pnpm --filter @workspace/api-server exec tsx --test tests/<new-slice4-tests>.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/<route-generation-unit-tests>.test.ts tests/<new-slice4-tests>.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/manager-territory.test.ts tests/manager-zones.test.ts tests/neighborhood-assignments.test.ts tests/blitz-campaign-territory.test.ts tests/<new-slice4-tests>.test.ts
    pnpm --filter @workspace/api-server run build
    pnpm run build

Run the full API suite once with:

    SESSION_SECRET=test-session-secret pnpm --filter @workspace/api-server test

Report its exact result. Keep unrelated pre-existing agent/coaching/callback failures and shared persistent-workspace fixture failures clearly separated from Slice 4 results. Do not claim the full suite passed if it did not.

Run a local runtime check against `route_blitzer_blitz_test`:

- startup backfill remains idempotent;
- `GET /api/healthz` returns HTTP 200;
- if route generation uses a local runtime server, exercise one safe campaign-scoped read or empty-generation check;
- stop the local test server afterward.

DEFINITION OF DONE

Slice 4 is complete only when:

- campaign-scoped route plans have explicit campaign and canonical-member ownership relationships;
- legacy null-scope route plans remain usable;
- campaign route generation never falls back to global neighborhoods;
- generated stops come only from the campaign’s eligible built targets;
- route generation is deterministic and idempotent;
- paused/deactivated/cross-team/unselected members cannot receive new routes;
- campaign route reads and mutations are workspace/team/member scoped;
- reps cannot generate or mutate routes;
- route generation and route-plan writes are transactional;
- drive estimates are testable without requiring external OSRM availability;
- historical route/visit/appointment/job data is preserved;
- focused Slice 4 integration tests pass on `route_blitzer_blitz_test`;
- relevant legacy route/territory/zone/assignment tests pass independently;
- typecheck and builds pass;
- full-suite results and unrelated failures are reported honestly;
- no production database, deployment, commit, push, or PR occurred.

FINAL REPORT

Report:

- branch and current worktree state;
- whether anything was committed, pushed, or deployed;
- exact files changed;
- chosen route-plan schema and legacy compatibility model;
- campaign-scoped route API behavior;
- route-target selection and idempotency rules;
- canonical owner/member authorization rules;
- drive-estimate behavior and fallback;
- historical/backfill behavior;
- isolated database used, without credentials;
- exact test, typecheck, build, schema-push, and runtime results;
- full API suite result with unrelated failures separated;
- known limitations deferred to Slice 5+;
- confirmation that production was not accessed or deployed.
```
