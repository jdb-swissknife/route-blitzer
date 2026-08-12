# New Session Prompt — Slice 6: Campaign Visit Attribution, Product Interest, and Summary

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Implement Slice 6 of the Blitz Campaign Builder in:

/root/projects/route-blitzer

Authoritative product plan:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-foundation.md

Previous slice handoff:

/root/projects/route-blitzer/SESSION-PROMPTS/s13-campaign-builder-ui-and-roster.md

Slice 5 UI workflow documentation:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-ui.md

This is the next narrow vertical slice after the canonical roster and manager Campaign Builder UI:

Campaign-attributed visit logging, explicit product-interest capture, and a campaign summary.

A manager and rep must be able to operate a campaign without the system inferring product interest merely from campaign configuration. When a new operational visit is created during an active campaign, the backend must resolve campaign attribution from authenticated server context, preserve legacy/null attribution when it is not defensible, and persist any products explicitly discussed or selected by the rep. A manager must be able to open a campaign-scoped summary that reports attributed field and sales outcomes by campaign, rep, ZIP, and explicitly recorded product interest.

Build the smallest coherent vertical slice that proves attribution and product-result honesty. Reuse the existing authenticated visit form, home/visit services, campaign services, and manager UI architecture. Do not start the later CoS action-registry, text-command, voice, transcription, approvals, receipts, or audit-interface slice in this session.

Do not implement:

- the Sales Leader CoS command registry;
- natural-language text commands;
- voice commands or transcription;
- CoS approvals, receipts, or audit UI;
- a new HVAC, solar, or battery scoring model;
- installer integrations or customer-project attribution;
- production deployment or production database access;
- broad unrelated analytics redesign;
- destructive migration or historical attribution guesses.

PRODUCT PLAN ORDERING

The authoritative foundation plan places this work before the later CoS task:

- Task 7: Visit product attribution and campaign summary;
- Task 8: Sales Leader CoS text/voice admin vertical slice.

Implement Task 7 only. Leave a clear handoff for the future CoS slice.

PRODUCTION-READINESS POSITION

Slice 5 delivered the manager-facing roster and Campaign Builder UI in the working tree. Do not claim that Slice 5 or the full application is production-ready merely because this slice passes frontend checks.

Production readiness remains a separate gate. Before production, a later explicit readiness session must verify:

- production-like schema and startup backfill;
- real manager and rep authentication/session behavior;
- canonical team/workspace isolation;
- campaign attribution behavior against clean fixtures;
- scheduler/callback-cron wiring;
- external OSRM availability plus haversine fallback;
- clean production-like browser workflow;
- full-suite failures either fixed, explicitly excluded, or accepted with documented evidence.

CURRENT BRANCH AND WORKTREE SAFETY

- Continue on branch `feat/blitz-campaign-builder-foundation`.
- HEAD remains the foundation commit `934b7e7`; Slice 1 through Slice 5 are intentionally uncommitted working-tree changes.
- Do not create another branch.
- Do not reset, checkout, clean, stash, discard, overwrite, or stage existing work.
- Do not commit, push, open a PR, or deploy unless explicitly requested.
- Preserve all existing unrelated untracked files, especially:
  - `docs/research/`
  - `docs/benchmarks/`
  - `docs/plans/`
  - `SESSION-PROMPTS/`
- First inspect `git status --short --branch` and recent history.
- Treat all existing Slice 1, Slice 2, Slice 3, Slice 4, and Slice 5 changes as prerequisites. Do not broadly rewrite them.
- Do not delete or clean persistent test data from other slices unless a test created a uniquely tagged row and cleanup is necessary for this slice.

ISOLATED DATABASE — HARD GATE

The only authorized database for schema push, integration tests, runtime checks, or any other database command is:

`route_blitzer_blitz_test`

The default exported `DATABASE_URL` may point to another database. Never query or modify that database for this work. Never use a production database.

Before every DB command, derive and validate the isolated URL without printing credentials:

    export DATABASE_URL="$(node -e 'const u = new URL(process.env.DATABASE_URL); if (!["localhost","127.0.0.1","::1"].includes(u.hostname)) process.exit(2); u.pathname = "/route_blitzer_blitz_test"; u.search = ""; process.stdout.write(u.toString())')"

If `DATABASE_URL` is absent, non-local, or the isolated DB is unreachable, stop and report the precise blocker. Do not substitute another database. Do not read `.env` files or print credentials.

Use `pnpm --filter @workspace/db run push` only after this guard is satisfied. No startup DDL, custom production migration, or deployment is allowed.

FRONTEND AND BACKEND DISCOVERY REQUIRED BEFORE EDITING

Inspect the actual repository before changing files. At minimum inspect:

- root `package.json`, `pnpm-workspace.yaml`, and relevant package manifests;
- `artifacts/api-server/package.json` and `artifacts/sales-outreach/package.json`;
- the existing authenticated session and authorization middleware;
- `artifacts/api-server/src/routes/home-visits.ts`;
- existing home, neighborhood, appointment, manager-summary, and campaign routes;
- `artifacts/sales-outreach/src/components/visit-form.tsx`;
- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx` and other visit-entry surfaces;
- `artifacts/sales-outreach/src/pages/campaigns.tsx`;
- `artifacts/sales-outreach/src/lib/api.ts`;
- current schemas for `home_visits`, `homes`, `appointments`, `products`, and Blitz Campaign tables;
- schema exports and the database push/backfill conventions;
- focused Slice 4 and Slice 5 backend tests;
- existing frontend typecheck/build/test configuration.

Trace existing symbols, route registration, request scoping, and response shapes before editing. Do not invent a new frontend framework, router, data-fetching library, component library, database client, or API contract when an existing pattern can be reused.

SLICE 5 CONTRACT TO PRESERVE

Preserve these existing contracts while adding attribution:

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
- HVAC scores use existing verified parcel/tract/door facts only.
- Solar and battery do not fabricate targeting factors or scores.
- Offer-only products do not affect targeting scores.
- Campaign target scores do not overwrite `neighborhoods.knock_score`.
- Target building is idempotent and preserves stale/history rows safely.
- Campaign territory, zones, and route plans are campaign-scoped.
- Route generation is limited to eligible built campaign targets, selected campaign members, active canonical memberships, and campaign dates.
- Reps may read only their permitted campaign routes and cannot generate or mutate manager-owned route state.
- The Slice 5 manager UI routes are expected to exist:
  - `/team`
  - `/campaigns`
  - `/campaigns/new`
  - `/campaigns/:id`
  - `/campaigns/:id/edit`
- Do not break legacy null-campaign visits, route plans, homes, appointments, jobs, or manager views.

CURRENT CAMPAIGN API SURFACE

Use the actual response shapes in the repository. The known campaign APIs include:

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

Existing visit APIs must be inspected rather than assumed. The current surface is expected to include:

    GET    /api/visits
    GET    /api/visits/:id
    POST   /api/visits
    PUT    /api/visits/:id

The new campaign summary endpoint should be explicit and scoped:

    GET    /api/blitz-campaigns/:id/summary

All campaign summary reads must derive workspace/team scope from the authenticated session. Do not authorize from a client-provided workspace ID, team ID, rep name, or campaign membership claim.

SLICE 6 DATA MODEL

Inspect whether Slice 5 or existing work already added any campaign attribution column to `home_visits`. If it is absent, add the smallest compatible nullable relation:

`home_visits.blitz_campaign_id` nullable foreign key to `blitz_campaigns.id`, with an index suitable for campaign summary queries.

The nullable column is required for compatibility:

- new defensible campaign visits may be attributed;
- historical visits must not be guessed into a campaign;
- legacy/null-campaign visits remain readable and operational.

Add a normalized product-interest relation if it is absent:

`home_visit_products`

Suggested fields:

- `id`;
- `home_visit_id` foreign key;
- `product_id` foreign key to the stable product catalog;
- `interest_level` nullable, using a documented validated vocabulary or the repository's existing convention;
- `result` nullable, using a documented validated vocabulary or the repository's existing convention;
- `created_at`;
- `updated_at` if the existing schema convention requires it.

Required constraints:

- a visit/product pair must not be duplicated unintentionally;
- a product must come from the active catalog;
- deleting a product must not erase visit history; use the repository's safe foreign-key behavior;
- the relation must not imply that every selected campaign product was discussed;
- product rows must be replaceable or updated idempotently when a visit is edited;
- existing visits remain valid with zero product-interest rows.

Do not use comma-separated product codes in `home_visits`. Do not store inferred campaign products as if they were explicit homeowner interest.

CAMPAIGN ATTRIBUTION RULES

Implement attribution in the backend/domain service, not only in the browser.

For a new operational visit created by an authenticated user:

1. Derive the current workspace, team, user, and canonical membership from the authenticated session.
2. Resolve the active campaign through the existing campaign/domain service or a shared scoped helper. Do not infer active status from local frontend state.
3. Confirm the acting membership is eligible for the operation under the existing paused/deactivated rules.
4. Confirm the neighborhood/home is valid for the operation and, where the campaign contract requires it, belongs to an eligible campaign target or permitted campaign route/assignment.
5. Attribute `blitz_campaign_id` only when the campaign context is defensible and the backend has verified it.
6. Preserve null attribution for legacy operations with no active/defensible campaign rather than assigning the most recent or historical campaign.
7. Never accept a client-provided campaign ID as authority. If a client sends one, either ignore it in favor of server context or reject a mismatch clearly.
8. Keep existing recent-knock suppression, assignment access, route ownership, and visit authorization behavior intact.

If the repository's existing operational rules require a different precise policy for manager-created visits, document that policy and test it. Do not silently broaden manager access.

For visit edits:

- preserve attribution unless the backend has an explicit, authorized correction policy;
- do not let a rep move a visit between campaigns by editing JSON;
- do not retroactively attribute historical visits merely because a campaign is now active;
- product-interest rows may be corrected through the authorized visit-edit path without rewriting campaign history.

PRODUCT-INTEREST WORKFLOW

Update the existing visit-entry UI rather than creating a separate duplicate visit form.

A rep/manager logging a visit should be able to:

- see the campaign context when a defensible active campaign applies;
- select zero or more products explicitly discussed or relevant to the conversation;
- optionally record the product interest level and/or result using the validated backend vocabulary;
- leave products empty when no product was discussed;
- save the visit and product-interest rows together;
- edit the visit without duplicating product rows;
- understand that campaign product availability is not the same as homeowner product interest.

The form must:

- use `/api/products` or an existing shared product query;
- retain the existing outcome, appointment, homeowner, HVAC, HEARE, callback, notes, media, and geolocation behavior;
- keep product-interest input usable on mobile at the door;
- prevent duplicate submissions with pending state;
- show server validation errors clearly;
- not fabricate solar/battery readiness or product scores in the visit form.

Campaign context should be informational and server-confirmed. A rep must not be able to choose another campaign from the visit form to change attribution.

CAMPAIGN SUMMARY CONTRACT

Implement `GET /api/blitz-campaigns/:id/summary` through a shared authorized service. The response must be explicit about what is attributed and what is estimated. Inspect the existing manager summary types and preserve compatible naming conventions where practical.

The summary should include, where data exists:

- campaign identity, status, dates, timezone, and current campaign day;
- days remaining or an explicit completed/expired state;
- authenticated workspace/team context as appropriate, without exposing another tenant;
- selected campaign ZIPs and products;
- selected canonical campaign members and current participation/canonical status;
- selected/built campaign neighborhood target count;
- estimated doors from campaign readiness/targets;
- attributed visits/doors visited;
- conversations using the existing outcome semantics;
- callbacks;
- appointments booked;
- book rate with a defined denominator;
- closed-won count when appointment attribution is defensible;
- sold value when attributable;
- results by canonical rep/member;
- results by campaign ZIP;
- results by explicitly recorded product interest.

Product summary rules are strict:

- A visit counts under a product only when a corresponding `home_visit_products` row exists.
- Do not label every campaign visit as HVAC, solar, or battery because those products were selected for the campaign.
- A product being offer-only does not imply product interest.
- Missing product-interest data must be labeled unknown/not captured, not converted to zero interest.
- If appointment or job attribution is not yet defensible, report that limitation instead of joining by address or campaign dates heuristically.
- Preserve integer/currency conventions already used by manager and appointment APIs.

The summary should provide enough information for a manager-facing detail section without implementing a new analytics dashboard. A compact campaign detail summary, cards, tables, or a linked read view is in scope.

FRONTEND CAMPAIGN DETAIL INTEGRATION

Adapt the existing Slice 5 campaign detail page rather than creating a second campaign navigation system.

Add a campaign summary section that shows:

- campaign day and remaining days;
- estimated versus attributed doors;
- visits/conversations/callbacks/appointments;
- book rate and closed-won/sold value only when supported;
- rep and ZIP breakdowns;
- explicit product-interest breakdown;
- a clear “not captured” state when historical or legacy visits lack product-interest rows;
- loading, empty, 401/403/404, conflict, and network retry states.

Keep the active/historical campaign distinction visible. A historical campaign must remain readable without being treated as active. A rep must see only campaign summaries the backend permits; do not show a manager-only summary by simply hiding buttons.

BACKEND ARCHITECTURE REQUIREMENTS

- Use existing authenticated middleware and campaign/team context services.
- Put attribution, eligibility, and summary calculations in backend/domain services.
- Do not put campaign authorization or attribution truth only in React state.
- Do not call the database from frontend code.
- Use stable product IDs in relations; do not store comma-separated strings.
- Keep existing legacy endpoints working unless a compatibility wrapper is necessary and tested.
- Make campaign attribution and product-interest writes transactional where a visit and its product rows must succeed together.
- Use idempotent update/replace behavior for product-interest rows.
- Preserve audit/history semantics already present in visits and status data.
- Do not add raw SQL, shell access, or CoS behavior.

MIGRATION AND BACKFILL SAFETY

- Add only the schema required for nullable visit campaign attribution and normalized product interest.
- Use the existing Drizzle schema source of truth and isolated database push process.
- Do not backfill old visits to campaigns unless the relationship is already defensible and a deterministic, tested rule exists.
- Prefer leaving historical attribution null over inventing it.
- Do not delete/recreate visits, homes, appointments, jobs, users, campaigns, routes, or neighborhoods.
- If an existing migration/backfill convention is present, follow it and document rerun behavior.
- Test unique constraints and idempotent product-row replacement.

IN SCOPE

- Nullable campaign attribution on new defensible home visits.
- Normalized `home_visit_products` relation if absent.
- Backend visit create/update integration.
- Stable catalog-backed product-interest validation.
- Explicit product-interest controls in the existing visit form.
- Campaign-scoped summary service and endpoint.
- Campaign detail summary integration.
- Focused backend/API tests and frontend typecheck/build/tests using existing tooling.
- Documentation of attribution rules, product-interest semantics, and the later CoS handoff.

OUT OF SCOPE — DO NOT IMPLEMENT

- Sales Leader CoS action registry.
- Typed text commands or natural-language interpretation.
- Voice recording for CoS commands.
- Transcription providers or `/api/cos/voice/transcribe`.
- CoS approvals, receipts, audit-command UI, or benchmark harness.
- Campaign performance dashboard redesign.
- Product scoring changes.
- Solar/battery targeting model work.
- Appointment/job/customer-project attribution when the repository cannot prove it safely.
- Installer integrations, billing, CRM, organizations, or multi-workspace redesign.
- Full route optimizer rewrite.
- Destructive migration/history cleanup.
- Production database access.
- Production deployment.
- Broad unrelated test-suite repair.

REQUIRED VERIFICATION

Before any DB command, confirm the local-only isolated URL guard and use only `route_blitzer_blitz_test`.

Inspect package scripts first, then run the relevant checks that actually exist, including:

    pnpm run typecheck
    pnpm run build

Run focused attribution/product-interest/summary tests added for this slice. Also run the relevant existing tests independently, including where available:

    pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaign-routes.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaign-territory.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaigns.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/team-foundation.test.ts
    pnpm --filter @workspace/api-server exec tsx --test tests/manager-territory.test.ts tests/manager-zones.test.ts tests/neighborhood-assignments.test.ts

Run any existing visit, appointment, job, auth, and manager summary tests that are relevant. Do not claim a test passed if it was not run. Keep pre-existing failures separately identified from Slice 6 regressions.

If no frontend test harness exists, report that fact honestly. If adding browser tests, prove at least:

1. an active campaign is resolved by the backend for a new authorized visit;
2. a rep cannot select or submit another campaign ID to change attribution;
3. a visit with no product interest saves with zero product rows;
4. a visit with HVAC and solar interest persists two normalized rows;
5. editing the visit does not duplicate product rows;
6. offer-only campaign products are not presented as inferred homeowner interest;
7. paused/deactivated members cannot create operational visits where existing authorization forbids it;
8. historical/null-campaign visits remain readable and are not silently backfilled;
9. campaign summary is scoped to the authenticated workspace/team and campaign;
10. summary product results include only explicitly recorded visit-product rows;
11. unknown/not-captured product interest is not reported as zero interest;
12. manager and rep summary permissions follow backend authorization;
13. campaign detail shows loading, empty, validation, authorization, not-found, conflict, and retry states;
14. duplicate visit/product submissions do not create duplicate rows;
15. existing legacy visit, appointment, job, and manager workflows remain usable.

Run the full API suite once if practical and report its exact result. Do not misrepresent pre-existing fixture/auth/coaching/callback failures as Slice 6 failures or as fixed.

Runtime check, only against `route_blitzer_blitz_test`:

- verify schema/backfill behavior only if the isolated DB guard passes;
- `GET /api/healthz` returns HTTP 200;
- if a local frontend/API server is started, exercise one safe authenticated or unauthenticated route check and stop the server afterward;
- do not leave a background server running.

DEFINITION OF DONE

Slice 6 is complete only when:

- the actual existing visit, campaign, auth, and frontend architectures were inspected and reused;
- new defensible visits receive server-resolved active campaign attribution;
- client-provided campaign IDs cannot bypass campaign/workspace/team authorization;
- historical visits are not assigned to campaigns by guesswork;
- product interest is normalized, catalog-backed, explicitly captured, editable, and idempotent;
- the visit form clearly separates campaign product availability from homeowner product interest;
- no product-interest row is created when no product was discussed;
- campaign summary is scoped and reports attributed activity without inventing product outcomes;
- summary includes campaign progress, capacity/doors, visits, callbacks, appointments, rep/ZIP breakdowns, and explicit product-interest breakdown where supported;
- unavailable or uncaptured data is labeled honestly;
- legacy visits, appointments, jobs, routes, homes, and manager views remain usable;
- loading, empty, validation, authorization, not-found, conflict, network, and retry states are usable;
- responsive/accessibility conventions are preserved;
- focused Slice 4/Slice 5 contracts and relevant legacy tests remain passing independently, or exact unrelated blockers are documented;
- frontend checks, typecheck, and build pass, or exact blockers are documented;
- no CoS, voice, transcription, production deployment, or production database access occurs;
- no commit, push, PR, or deployment occurs.

FINAL REPORT

Report:

- branch and current worktree state;
- whether anything was committed, pushed, or deployed;
- exact files changed;
- schema changes and isolated migration/backfill behavior;
- visit attribution rule and authorization path;
- product-interest data model, validation, and idempotency behavior;
- frontend visit-form changes;
- campaign summary endpoint and response shape;
- campaign detail summary UI;
- legacy compatibility behavior;
- loading/empty/validation/authorization/error/retry behavior;
- responsive/accessibility verification;
- isolated database used, without credentials;
- exact frontend test/lint/typecheck/build/backend test/runtime results;
- full API suite result with unrelated failures separated;
- CoS/text/voice work explicitly deferred to Slice 7;
- confirmation that production was not accessed or deployed.
```
