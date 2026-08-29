# New Session Prompt — Field Sales OS Authenticated Verification, Hardening, and Erica Content Intake

Read and follow this prompt first. Continue from the implemented Field Sales OS foundation without repeating migrations, reseeding fake evidence, or altering unrelated dirty-tree work.

## Mission

Complete the next bounded build stage for the reusable MindVault Field Sales OS using only the controlled June Bug / Twin Cities Solaris workspace:

- User: June Bug
- Workspace: Twin Cities Solaris
- Company slug: `twin-cities-solaris`
- Company ID: `c3a03d15-f9f7-4bd0-b7e0-afe6cf083f85`
- Tier: `workforce`
- Industry/configured product: `solar`

The foundation is implemented. The next stage is authenticated UI/API verification, security/runtime hardening, and preparation for Erica’s real content and Route Blitzer integration—not another generic CRM or guessed solar-content expansion.

## Read first

MindVault:

- `/root/business/mindvault-platform/README.md`
- `/root/business/mindvault-platform/server/migrations/039_sales_os_mvp1.sql`
- `/root/business/mindvault-platform/server/migrations/041_test_field_sales_os.sql`
- `/root/business/mindvault-platform/server/migrations/042_field_sales_os_advancement.sql`
- `/root/business/mindvault-platform/server/migrations/043_twin_cities_solaris_scope_correction.sql`
- `/root/business/mindvault-platform/server/internal/handler/sales_os.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement_test.go`
- `/root/business/mindvault-platform/server/cmd/server/main.go`
- `/root/business/mindvault-platform/ui/lib/api.ts`
- `/root/business/mindvault-platform/ui/types/api.ts`
- `/root/business/mindvault-platform/ui/app/dashboard/layout.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/sales-nav.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/coach/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/training/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/coaching/page.tsx`

Route Blitzer and rollout docs:

- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/docs/plans/2026-08-17-field-sales-os-template-and-june-bug-build.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s21-field-sales-os-template-foundation-and-june-bug-build.md`

## Completed implementation

### Reusable data model

Migration `042_field_sales_os_advancement.sql` adds:

- reviewed training submissions with `submitted`, `under_review`, `passed`, and `revision_requested` states;
- versioned advancement tracks and requirements;
- rep enrollment and official decision state;
- external verified metric references;
- governed knowledge records with versions, source references, effective/review dates, and approval state;
- unanswered coach-question escalations;
- Level key, submission requirement, rubric, and source references on training modules.

Migration `043_twin_cities_solaris_scope_correction.sql` ensures the solar tenant does not receive HVAC product guidance. Chance materials are used only as clearly labeled field-process patterns.

### Exact June Bug advancement gates

The current `setter_to_closer` v1.0 track contains:

1. 30 verified appointments set.
2. 8 setter-attributed closed sales.
3. Level 1 passed.
4. Level 2 passed.
5. Level 3 passed.
6. Final closer-readiness assessment passed.
7. Erica promotion approval.

Completion, source verification, human review, measurable readiness, and official approval remain separate states.

### Backend APIs

Implemented routes include:

- `GET /api/sales/advancement`
- `GET /api/sales/advancement/team` — leader-only
- `POST /api/sales/advancement/{user_id}/decision` — leader-only
- `POST /api/sales/advancement/metrics` — leader-only interim import boundary
- `GET/POST /api/sales/training/submissions`
- `POST /api/sales/training/submissions/{id}/review` — leader-only
- `POST /api/sales/coach/ask`
- `GET /api/sales/coach/knowledge`
- `POST /api/sales/coach/knowledge/{id}/approve` — leader-only
- `GET /api/sales/coach/escalations` — leader-only
- `POST /api/sales/coach/escalations/{id}/resolve` — leader-only

Existing practice review, coaching queue, activity, and submission endpoints were tightened so reps receive only their records and leader actions require owner/admin role.

### UI

Implemented:

- first-class desktop `Field Sales OS` navigation;
- mobile bottom-nav `Sales` entry;
- Field Sales OS subnavigation;
- personal advancement workspace with exact gates and next action;
- explicit “Route Blitzer verification is not connected” state;
- self-directed evidence submission instead of self-mark-complete;
- leader module-review queue;
- personalized Digital Coach conversation;
- source/provenance and truth-state display;
- team readiness and promotion decisions;
- unanswered question → leader answer → knowledge draft → explicit approval workflow;
- leader final-assessment review.

### Provenance distinction

Do not collapse these:

- `advancement_requirements` is attributed to Erica because the exact policy gates were supplied for this build.
- Field-skill records are attributed to `MindVault sourced starter (Chance materials)`.
- The coach prefixes those answers as governed sourced-starter guidance, not Erica-specific methodology.
- No AI response, starter card, preliminary feedback, or measurable-readiness result may be represented as official promotion.

## Live database state verified

The migrations were applied to the canonical MindVault database and rerun successfully for idempotency.

Verified Twin Cities Solaris state:

- tenant exists with workforce/solar and `sales_os=true`;
- active motion: `field_sales_setter_to_closer` / `Twin Cities Solaris Field Sales`;
- old `mindvault_b2b_outbound` motion inactive;
- 1 active field-sales playbook;
- 6 reviewed training modules;
- 5 practice scenarios;
- 7 advancement requirements;
- 8 approved governed knowledge records;
- 0 external advancement metric rows;
- 0 `field_sales_setter_to_closer` motions in other tenants;
- 0 stale heating-and-air, BTU, or tonnage phrases in active playbook items.

Because metric count is zero, Route Blitzer remains unconnected and production gates must display as unavailable/unverified.

## Verification completed

Passing commands:

```bash
cd /root/business/mindvault-platform/server
gofmt -w internal/handler/sales_advancement.go internal/handler/sales_advancement_test.go internal/handler/sales_os.go cmd/server/main.go
go test ./internal/handler ./cmd/server
```

Result:

- handler tests pass;
- server command compiles.
- all `./internal/...` package tests pass;
- safe-worker-mode unit tests pass;
- knowledge source-placeholder rejection tests pass.

```bash
cd /root/business/mindvault-platform/ui
npx tsc --noEmit
NODE_ENV=production npm run build
```

Result:

- TypeScript passes;
- Next.js production build passes;
- 30 static routes generated, including `/dashboard/sales`, `/coach`, `/training`, `/coaching`, `/playbook`, `/practice`, and `/performance`;
- only existing hook warnings remain in Voices and auth-context;
- static export warns that rewrites are not exported, which is expected because the Go service hosts `/api` on the same origin in deployment.

Other checks:

- `git diff --check` passes in MindVault and Route Blitzer;
- new server health endpoint returned 200;
- protected advancement and coach routes returned 401 without authorization;
- a real headless Chromium visit to `/dashboard/sales/` redirected to `/login/`, with no page errors;
- no authenticated June Bug session was available in the controllable browser profile, so no token/session was fabricated.

## Important shared-database worker warning

Do not casually start the full Go server against the canonical database.

During local verification, starting `go run ./cmd/server` on port 18081 also started existing cron/escalation workers. They logged two placeholder `NOTIFY owner ... via email` actions for another company. Source inspection confirmed the current notification function only logs and does not send email. Database checks found no `contact_interactions` or `escalation_logs` persisted in the verification window. The test server was stopped.

For future API runtime verification, first find or add a documented way to disable background schedulers/pollers, or use an isolated database. Do not repeat a full-server canonical-DB start without that safeguard.

That safeguard is now implemented and verified:

- set `DISABLE_BACKGROUND_WORKERS=true` when starting the server for local/API verification;
- the server then skips the handler scheduler, reminder/no-show cron, escalation engine, and review poller;
- `server/.env.example` documents the setting;
- `cmd/server/main_test.go` tests accepted true/false values;
- a real server start on port 18081 logged `Background workers disabled by DISABLE_BACKGROUND_WORKERS`, served `/health` with 200, and emitted no worker startup/activity logs.

All temporary session-owned development processes were stopped. A pre-existing process on port 8081 was not modified.

## Dirty-tree safety

Both repositories contain substantial unrelated pre-existing modifications and untracked files. Preserve them.

MindVault is on `master`, ahead 3 and behind 12 at the last status check. Do not pull, reset, rebase, stash, commit, or overwrite unrelated files without explicit approval.

Route Blitzer is on `feat/blitz-campaign-builder-foundation` with extensive campaign-builder and visit-attribution work in progress. This stage added only documentation there:

- `docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `docs/plans/2026-08-17-field-sales-os-template-and-june-bug-build.md`

Do not alter Route Blitzer implementation or production data unless explicitly authorized.

## Next stage priorities

### 1. Safe authenticated verification

Use a normal authenticated June Bug Clerk session. Do not request, print, copy, or store passwords, verification codes, cookies, bearer tokens, or session data. Do not fabricate JWTs or spoof localStorage.

Verify as June Bug:

- post-login routing reaches `/dashboard` normally;
- desktop and mobile Field Sales OS navigation;
- personal readiness displays all seven exact gates;
- appointments and sales are explicitly unverified, not zeroed or invented;
- “When do I get to close?” returns requirements, personal verified status, missing source warning, and next action;
- field-skill questions display sourced-starter provenance;
- an unknown question creates an escalation rather than an invented answer;
- evidence submission reaches pending review;
- no “Mark complete” control exists for reviewed modules;
- only June Bug’s permitted data is visible.

Use a separate authorized leader session only if available through a normal supported login. Verify team readiness, module review, final assessment review, question resolution, draft approval, and promotion enforcement.

### 2. Preserve safe runtime test mode

Always use `DISABLE_BACKGROUND_WORKERS=true` for local/API verification against shared data. Keep its unit test green. Prefer an isolated database for mutation-heavy endpoint tests.

### 3. Runtime integration tests

The first database-backed test now exists at `server/internal/handler/sales_advancement_integration_test.go`. It verifies the real controlled tenant’s seven gates, unavailable Route Blitzer state, no false readiness/approval, and rejection of a user outside the tenant. Run it with:

```bash
cd /root/business/mindvault-platform/server
set -a; source .env
MINDVAULT_INTEGRATION_DATABASE_URL="$DATABASE_URL" go test ./internal/handler -run TestIntegrationJuneBugReadinessAndTenantIsolation -v
```

It passed against the canonical database. Extend coverage with an isolated test database for mutation scenarios:

Add database-backed tests for:

- rep isolation on readiness, training submissions, practice submissions, and activity;
- leader-only review, metric verification, knowledge approval, and promotion decisions;
- promotion approval rejected until all measurable gates pass;
- only `verified` metrics count;
- pending metrics do not count;
- level completion requires every required module to be leader-passed;
- final assessment requires approved human review;
- unknown coach questions create tenant-scoped escalations;
- draft knowledge is not retrieved until approved;
- cross-tenant IDs are rejected.

### 4. Erica content intake

Do not invent Erica’s solar methodology. Prepare a structured intake/import path for:

- exact language and scripts;
- tests and rubrics;
- exceptions and override policy;
- approval and review dates;
- manager-only notes;
- prohibited language;
- source references;
- replacement/retirement of sourced starter cards.

### 5. Route Blitzer adapter design

Use `docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md` as the boundary. The production connector still needs service authentication, rep/company mapping, idempotent replay/correction, health reporting, and source links. Do not copy media or visit tables into MindVault.

## Known limitations

- No authenticated June Bug UI walkthrough has been completed for the new build.
- No automated Route Blitzer connector exists.
- No real metric evidence is loaded.
- June Bug appears to be the workspace owner, so a separate rep-role account may be needed to prove leader/rep UI differences through normal supported onboarding.
- Erica has not reviewed the sourced starter skill content or supplied her final solar corpus, exception policy, or detailed rubrics.
- The interim metric endpoint is leader-authenticated, not service-to-service authenticated.
- Training attempt numbering can race under simultaneous submissions; consider a unique attempt constraint/transaction if this becomes operationally relevant.

## Definition of done for the next stage

Do not call the next stage complete until:

- authenticated June Bug UI behavior is exercised through the normal session;
- rep privacy and leader authorization are proven with real responses or a controlled integration test database;
- full-server tests cannot activate shared background workers;
- all relevant tests, TypeScript, and production build remain green;
- any new content is correctly labeled as Erica policy, leader-approved tenant knowledge, or sourced starter;
- Route Blitzer is still reported as unconnected unless an authenticated adapter is actually verified;
- no unrelated tenant, Erica account, Jay workspace, or Route Blitzer production data is changed.
