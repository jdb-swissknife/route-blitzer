# New Session Prompt — Slice 5: Campaign Builder UI and Canonical Roster

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Implement Slice 5 of the Blitz Campaign Builder in:

/root/projects/route-blitzer

Authoritative product plan:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-foundation.md

Previous slice handoff:

/root/projects/route-blitzer/SESSION-PROMPTS/s12-campaign-scoped-route-generation.md

Previous slice compatibility documentation:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-routes-compatibility.md

Slice 5 is the next narrow vertical slice after campaign-scoped routes:

Canonical Team/Roster and Blitz Campaign Builder manager UI.

A manager/leader must be able to use the existing authenticated application surface to view the canonical team roster, understand active/paused/deactivated member status, create and resume a draft Blitz Campaign, configure dates/ZIPs/products/weights/participants/capacity, review data readiness, build targets, and activate the campaign. The UI must use the existing scoped APIs and domain services; it must not recreate authorization or scoring rules in frontend code.

Build the smallest coherent manager-facing product surface that proves the campaign workflow without implementing the later visit-attribution, analytics, CoS, voice, or production-deployment work.

Do not implement:

- visit campaign attribution;
- product-interest capture;
- appointment/job/customer-project campaign attribution;
- campaign performance analytics or summary dashboards;
- CoS action registry;
- text commands, voice, transcription, approvals, receipts, or audit UI;
- a new scoring model for solar or battery;
- production deployment or production database access.

PRODUCTION-READINESS POSITION

The Slice 4 focused implementation is complete and verified. The full API suite still contains pre-existing failures involving test fixtures, authentication harnesses, missing callback-cron wiring, and agent/coaching setup. Do not claim those failures are resolved by frontend work, and do not silently weaken tests or authorization to make them green.

Production readiness is a separate gate before deployment. This slice may record the gate and improve the testability of the UI, but must not access production or deploy. Before production, a later explicit readiness pass must verify:

- the production-like database/schema and startup backfill;
- real manager and rep authentication/session behavior;
- canonical team/workspace isolation;
- agent/coaching schema and API wiring;
- callback-cron module and scheduler wiring;
- external OSRM availability plus haversine fallback;
- a clean production-like end-to-end browser workflow;
- full-suite failures either fixed, explicitly excluded, or accepted with documented evidence.

CURRENT BRANCH AND WORKTREE SAFETY

- Continue on branch `feat/blitz-campaign-builder-foundation`.
- HEAD remains the foundation commit `934b7e7`; Slice 1 through Slice 4 are intentionally uncommitted working-tree changes.
- Do not create another branch.
- Do not reset, checkout, clean, stash, discard, overwrite, or stage existing work.
- Do not commit, push, open a PR, or deploy unless explicitly requested.
- Preserve all existing unrelated untracked files, especially:
  - `docs/research/`
  - `docs/benchmarks/`
  - `docs/plans/`
  - `SESSION-PROMPTS/`
- First inspect `git status --short --branch` and recent history.
- Treat all existing Slice 1, Slice 2, Slice 3, and Slice 4 changes as prerequisites. Do not rewrite them broadly.
- Do not delete or “clean up” persistent test data from other slices unless the test itself created a uniquely tagged row and cleanup is necessary for this slice.

ISOLATED DATABASE — HARD GATE

The only authorized database for schema push, integration tests, runtime checks, or any other database command is:

`route_blitzer_blitz_test`

The default exported `DATABASE_URL` may point to another database. Never query or modify that database for this work. Never use a production database.

Before every DB command, derive and validate the isolated URL without printing credentials:

    export DATABASE_URL="$(node -e 'const u = new URL(process.env.DATABASE_URL); if (!["localhost","127.0.0.1","::1"].includes(u.hostname)) process.exit(2); u.pathname = "/route_blitzer_blitz_test"; u.search = ""; process.stdout.write(u.toString())')"

If `DATABASE_URL` is absent, non-local, or the isolated DB is unreachable, stop and report the precise blocker. Do not substitute another database. Do not read `.env` files or print credentials.

Use `pnpm --filter @workspace/db run push` only after this guard is satisfied. No startup DDL, custom production migration, or deployment is allowed.

FRONTEND DISCOVERY REQUIRED BEFORE EDITING

Inspect the actual repository before changing files. At minimum, inspect:

- root `package.json`, `pnpm-workspace.yaml`, and relevant package manifests;
- the frontend application package and its scripts;
- the existing router/navigation and authenticated session hooks;
- current manager/team/territory/zone pages and shared layout components;
- existing API client/query utilities and their error/loading conventions;
- existing form components, validation patterns, responsive layout primitives, dialogs, toasts, and confirmation patterns;
- current frontend test/build configuration;
- the Slice 3 and Slice 4 backend routes and focused tests.

Trace existing symbols and routes before editing. Do not invent a new frontend framework, router, data-fetching library, component library, or API contract if the repository already has an established pattern. Reuse the current design system and visual conventions.

SLICE 4 CONTRACT TO PRESERVE

Slice 4 delivered and independently verified the following. Preserve the behavior and build UI against these contracts:

- Product catalog:
  - `hvac`
  - `solar`
  - `battery`
- Campaign statuses:
  - `draft`
  - `data_review`
  - `ready`
  - `active`
  - `paused`
  - `completed`
  - `archived`
- Campaigns belong to the authenticated workspace and canonical session team.
- Campaign members reference `team_membership_id`; campaign membership is not canonical employment data.
- Only active canonical memberships can be selected for new campaign work.
- Paused members remain visible/readable but cannot receive new routes or perform operational mutations.
- Deactivated members cannot authenticate or receive new work; history remains preserved.
- HVAC scoring uses existing verified parcel/tract/door facts only.
- Solar and battery do not fabricate targeting factors or scores.
- Offer-only products do not affect targeting scores.
- Campaign target scores do not overwrite `neighborhoods.knock_score`.
- Target building is idempotent and preserves stale/history rows safely.
- Route Erica backfill is transactional and rerunnable.
- Existing canonical team leader is preserved during reruns.
- Campaign territory and zones are scoped by campaign, not by client-provided planning scope.
- Campaign route plans are scoped by campaign and canonical team membership.
- Campaign routes are generated only from eligible built campaign targets.
- Same campaign/member/date planned or active route generation is idempotent.
- Reps may read only their own eligible campaign routes and cannot generate or mutate them.
- Legacy null-campaign route plans remain readable through legacy endpoints and cannot be mutated through campaign routes or guessed legacy IDs.

CURRENT API SURFACE

Use the existing APIs rather than duplicating business logic in the browser:

    GET    /api/teams/current
    GET    /api/teams/:teamId/members
    PATCH  /api/teams/:teamId/members/:teamMembershipId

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
    GET    /api/blitz-campaigns/:id/routes
    POST   /api/blitz-campaigns/:id/routes/generate
    GET    /api/blitz-campaigns/:id/routes/:routePlanId
    PATCH  /api/blitz-campaigns/:id/routes/:routePlanId/status

Inspect the actual response shapes and API client conventions before binding UI fields. Do not trust client-provided workspace/team/member IDs for authorization; the backend remains authoritative.

SLICE 5 PRODUCT WORKFLOW

Implement this manager/leader workflow:

1. Team/Roster
   - Manager can open the canonical team view.
   - Show team name and workspace context using the authenticated session.
   - Show every canonical member with name, role, and roster status:
     - active
     - paused
     - deactivated
   - Make paused status visibly read-only/sabbatical rather than hiding the member.
   - Make deactivated status visibly historical/ineligible rather than presenting it as selectable.
   - Surface status reason/timestamps when the existing API provides them.
   - Use the existing member status PATCH endpoint for allowed manager transitions.
   - Require an explicit confirmation for consequential pause/deactivate/reactivate actions if the current UI convention supports confirmation.
   - Do not implement bulk reassignment or route mutation in this slice.

2. Campaign list
   - Manager can see draft, active, paused, completed, and historical campaigns in the authenticated team/workspace scope.
   - Show useful summary fields already returned by the API: name, status, dates, timezone, objective, team, and product/region indicators where available.
   - Clearly distinguish the active campaign from historical campaigns.
   - Provide an obvious create-new-campaign action.
   - Provide resume/edit behavior for drafts without losing partially configured data.
   - Do not expose campaigns from another workspace/team.

3. Campaign creation/edit wizard

   Basics:
   - campaign name;
   - objective;
   - start date;
   - end date with the existing 10-day default behavior;
   - timezone.

   Region:
   - ZIP entry using the existing backend validation;
   - state/country fields where supported by the API;
   - deduplicate ZIPs in the UI without weakening backend validation;
   - display preview match counts and missing ZIP/data warnings.

   Product mix:
   - HVAC, solar, battery from `/api/products`;
   - targeting versus offer-only role;
   - targeting weights;
   - visible explanation that offer-only products do not affect targeting;
   - prevent obviously invalid local input, but retain backend validation as the authority;
   - never display unavailable solar/battery factors as real scores.

   Team and capacity:
   - source campaign participant options from the canonical roster;
   - allow only active canonical memberships to be selected;
   - show paused members as unavailable with their status;
   - exclude deactivated members from new selection while preserving historical visibility;
   - configure doors per rep per day where supported.

   Review:
   - show the complete draft configuration;
   - show readiness warnings, blockers, matched neighborhoods, estimated doors, estimated rep-days, and score distribution from the preview API;
   - distinguish warnings that require acknowledgement from informational warnings;
   - save as draft;
   - build targets from the manager action;
   - activate only after the existing backend activation contract succeeds.

4. Campaign detail and active campaign selector

   - Provide a campaign detail surface for the selected campaign.
   - Display status, dates, objective, ZIPs, product mix, participant summary, and readiness state.
   - Display campaign-scoped territory, zones, and route-plan summaries using the existing APIs where the current frontend architecture supports those views.
   - Keep campaign context visible so a manager cannot mistake historical territory/routes for the active campaign.
   - Add or adapt the global active-campaign selector only where the current navigation/layout supports it.
   - The selector must use `/api/blitz-campaigns/active` and historical campaign data from the existing API; it must not infer an active campaign locally.
   - Reps may see only the campaigns/routes already permitted by backend authorization.

5. Empty/loading/error states

   Every new view must handle:

   - initial loading;
   - empty roster;
   - no campaigns;
   - draft with missing territory data;
   - incomplete product readiness;
   - no built targets;
   - paused/deactivated member availability;
   - 401/403/404/409 responses;
   - network failure and retry;
   - successful save/build/activate with clear feedback.

   Do not convert authorization errors into empty data. Do not silently retry consequential mutations.

ARCHITECTURE REQUIREMENTS

1. Frontend is a consumer of domain services

- Use existing APIs and API client/query conventions.
- Do not put campaign authorization, score calculation, membership eligibility, or lifecycle transition rules only in frontend code.
- Do not call the database from frontend code.
- Do not duplicate the full campaign payload in multiple components if a shared query/context already exists.
- Keep query invalidation/refetch behavior explicit after save, build, status transition, or roster mutation.

2. Draft persistence

- Prefer the existing backend draft PATCH/POST behavior over localStorage as the source of truth.
- If a multi-step wizard needs temporary client state, make it recoverable and do not claim it is saved until the API succeeds.
- Do not create a second campaign when a save/retry is repeated.
- Preserve server validation messages in a user-readable form.

3. Authorization and mutation safety

- The frontend may hide unavailable actions for usability, but backend authorization remains required.
- Never send a client-selected workspace/team as authority.
- Do not allow a rep to reach manager-only campaign creation or roster mutation through UI routing.
- Handle stale membership status after a page was opened; refresh and show the server response.
- Prevent duplicate submissions with pending state, but rely on backend idempotency where available.

4. Responsive accessibility

- Follow existing responsive layout conventions for mobile, tablet, and desktop.
- Use semantic labels and keyboard-accessible controls.
- Ensure status badges, warnings, and errors are understandable without color alone.
- Do not introduce a large visual redesign unrelated to the campaign workflow.

IN SCOPE

- Canonical Team/Roster manager page or equivalent existing manager route.
- Roster status display and existing status mutation UI.
- Campaign list page/view.
- Campaign create/edit draft wizard.
- Campaign detail/readiness review view.
- Active campaign selector integration where appropriate.
- Campaign territory/zone/route summary links or embedded read views using existing APIs.
- Form validation, loading/error/empty states, mutation feedback, and responsive behavior.
- Focused frontend tests or browser-level tests using the repository’s existing tooling.
- Small backend/API-client adjustments only when required to consume an already-defined Slice 4 contract safely.
- Documentation of the UI workflow and the separate production-readiness gate.

OUT OF SCOPE — DO NOT IMPLEMENT

- Visit attribution to campaigns.
- `home_visit_products` or product-interest capture.
- Appointment/job/customer-project campaign attribution.
- Campaign analytics or performance summary implementation.
- CoS action registry, text, voice, transcription, approvals, receipts, or audit UI.
- New HVAC/solar/battery scoring logic.
- Installer integrations, CRM integrations, billing, organizations, or multi-workspace redesign.
- Full route optimizer rewrite.
- Destructive migration/history cleanup.
- Production database access.
- Production deployment.
- Broad unrelated test-suite repair unless a failure is directly caused by Slice 5 changes.

REQUIRED VERIFICATION

Before any DB command, confirm the local-only isolated URL guard. Then run the relevant checks that actually exist in the repository, including:

    pnpm run typecheck
    pnpm run build

Run the focused Slice 4 backend test to prove UI work did not regress its contract:

    pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaign-routes.test.ts

Run focused Slice 3 compatibility tests independently where practical:

    pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaign-territory.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/manager-territory.test.ts tests/manager-zones.test.ts tests/neighborhood-assignments.test.ts

Run the frontend’s existing test/lint/build commands after inspecting its package scripts. Do not invent a passing result if the repository has no frontend test harness.

If adding browser tests, prove at least:

1. manager can open Team/Roster;
2. active, paused, and deactivated statuses render distinctly;
3. paused/deactivated reps cannot be selected for a new campaign;
4. manager can create/save/resume a draft campaign;
5. invalid dates/ZIPs/product weights display server/client validation;
6. readiness warnings and blockers render without fabricating scores;
7. building targets and activating use the correct campaign ID;
8. duplicate submission does not create duplicate campaigns;
9. a rep cannot access manager-only campaign creation/roster mutation;
10. historical campaign context remains distinct from the active campaign.

Run the full API suite once if practical and report its exact result. Keep pre-existing agent/coaching/callback fixture failures, persistent-workspace fixture failures, and Slice 5 regressions separately identified. Do not claim the full suite passed if it did not.

Runtime check, only against `route_blitzer_blitz_test`:

- startup backfill remains idempotent;
- `GET /api/healthz` returns HTTP 200;
- if a local frontend/API server is started, exercise one safe authenticated or unauthenticated route check and stop the server afterward;
- do not leave a background server running.

PRODUCTION-READINESS NOTE

Do not perform the production-readiness pass in this Slice 5 implementation session unless explicitly requested as a separate task. Record the known gate and exact observed failures honestly.

After Slice 5, before production deployment, schedule a dedicated readiness session that:

- uses an approved production-like environment, not the production database by default;
- verifies real auth/session, schema/backfill, API-to-frontend connectivity, scheduler/cron, external service dependencies, and clean data fixtures;
- resolves or explicitly accepts the full-suite failures;
- captures browser evidence for the complete campaign workflow;
- receives explicit deployment approval.

DEFINITION OF DONE

Slice 5 is complete only when:

- the actual existing frontend architecture has been inspected and reused;
- a manager can view the canonical roster and distinguish active/paused/deactivated members;
- paused/deactivated members are not offered as eligible new campaign participants;
- a manager can create and save a draft campaign through the UI;
- a manager can resume/edit a saved draft;
- the campaign wizard supports dates, timezone, ZIPs, products, roles, weights, participants, and capacity;
- readiness preview displays matched data, estimated capacity, product readiness, warnings, and blockers from the backend;
- the UI never fabricates solar/battery scores or silently treats unavailable data as a valid score;
- target building and activation use the existing scoped APIs and preserve backend authorization;
- active and historical campaigns are visibly distinct;
- campaign territory/zone/route context remains scoped and identifiable where displayed;
- loading, empty, validation, authorization, conflict, and network states are usable;
- responsive/accessibility conventions are preserved;
- focused Slice 4 and relevant legacy backend tests remain passing independently;
- frontend checks, typecheck, and build pass, or exact unrelated blockers are documented;
- the full API suite result is reported honestly and unrelated failures are not misrepresented as fixed;
- the production-readiness gate is documented but production is not accessed or deployed;
- no commit, push, PR, or deployment occurs.

FINAL REPORT

Report:

- branch and current worktree state;
- whether anything was committed, pushed, or deployed;
- exact files changed;
- frontend routes/pages/components added or adapted;
- API contracts consumed and any minimal API-client changes;
- Team/Roster behavior and status-mutation behavior;
- campaign wizard steps and draft persistence model;
- readiness warning/blocker presentation;
- active campaign selector and historical campaign behavior;
- authorization/error/loading/empty-state behavior;
- responsive/accessibility verification;
- isolated database used, without credentials;
- exact frontend test/lint/typecheck/build/backend test/runtime results;
- full API suite result with unrelated failures separated;
- production-readiness items explicitly deferred;
- confirmation that production was not accessed or deployed.
```
