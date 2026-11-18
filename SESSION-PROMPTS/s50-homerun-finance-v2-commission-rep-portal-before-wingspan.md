# New Session Prompt — HomeRun Finance V2 Commission Engine and Rep Portal

Copy this prompt into a new Hermes session and follow it as the session contract.

/goal

OBJECTIVE

Continue building the HomeRun Network financial control plane inside MindVault.

The product decision is:

- MindVault owns HomeRun deal identity, installer evidence, commission rules, expected/earned commission, approval, payout-batch control, accounting, reconciliation, and audit history.
- Wingspan is the planned first contractor-payment and 1099 execution provider.
- Mercury is the planned online bank and funding layer.
- The architecture must remain provider-neutral so Wingspan can later be replaced or supplemented without rebuilding Finance V2.

This session must build the MindVault-native commission and rep-portal slice up to, but not including, a live Wingspan connection.

HARD STOP BOUNDARY

Do not, during this session:

- Use live Wingspan credentials.
- Call the live Wingspan API.
- Submit a real contractor payable.
- Run Wingspan payroll or initiate a payout.
- Store raw W-9, SSN, taxpayer ID, bank-account, or routing-number data in MindVault.
- Apply migrations to production.
- Deploy production.
- Change Mercury or any external bank state.
- Invent Erica’s actual commission rates, installer rules, payout triggers, or tax treatment.

Build and verify using synthetic data and a disposable local database only.

AUTHORITATIVE REFERENCES

Read these before changing code:

- `/root/projects/route-blitzer/docs/plans/2026-09-04-homerun-finance-v2-v3-wingspan-benchmark.md`
- `/root/projects/route-blitzer/docs/field-sales-os/2026-08-25-field-sales-os-data-spine-and-finance-architecture.md`
- `/root/projects/route-blitzer/docs/research/2026-09-04-homerun-network-1099-finance-platform-recommendation.md`
- `/root/business/mindvault-platform/README.md`
- `/root/business/mindvault-platform/server/migrations/040_finance_foundation.sql`
- `/root/business/mindvault-platform/server/migrations/041_finance_receipt_metadata.sql`
- `/root/business/mindvault-platform/server/migrations/049_finance_v2_control_plane.sql`
- `/root/business/mindvault-platform/server/internal/handler/finance.go`
- `/root/business/mindvault-platform/server/internal/handler/finance_v2.go`
- `/root/business/mindvault-platform/server/internal/financev2/provider.go`
- `/root/business/mindvault-platform/server/internal/financev2/contract.go`
- `/root/business/mindvault-platform/server/internal/financev2/wingspan.go`
- `/root/business/mindvault-platform/server/internal/financev2/provider_test.go`
- `/root/business/mindvault-platform/server/internal/financev2/wingspan_test.go`
- `/root/business/mindvault-platform/server/cmd/server/main.go`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/sales-nav.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/page.tsx`

CURRENT IMPLEMENTATION STATE

The active repository is:

`/root/business/mindvault-platform`

The current branch was clean on `master` before the Finance V2 work. Do not reset, clean, stash, amend, rebase, or discard existing work.

Finance V2 foundation already added:

- `server/migrations/049_finance_v2_control_plane.sql`
- `server/internal/financev2/provider.go`
- `server/internal/financev2/contract.go`
- `server/internal/financev2/wingspan.go`
- `server/internal/financev2/provider_test.go`
- `server/internal/financev2/wingspan_test.go`
- `server/internal/handler/finance_v2.go`
- Finance V2 routes in `server/cmd/server/main.go`

Current Finance V2 API routes:

- `GET /api/finance/v2/provider-connections`
- `POST /api/finance/v2/provider-connections`
- `GET /api/finance/v2/provider-events`

The Finance V2 migration has been applied successfully to a disposable local PostgreSQL database. It has not been applied to production.

Current verification already passed:

- `go test ./internal/financev2 ./internal/handler ./cmd/server`
- `go vet ./internal/financev2 ./internal/handler ./cmd/server`
- `go build -o /tmp/mindvault-server-finance-v2 ./cmd/server`
- Disposable PostgreSQL application of migrations 040, 041, and 049
- `git diff --check`

The repository-wide `go test ./...` currently has an unrelated pre-existing root-package failure because `reset_pass.go` and `clear_tasks.go` both define `main`. Do not “fix” or delete those helper files as part of this task unless explicitly directed.

PRODUCT MODEL

The rep portal must distinguish four different concepts:

1. Expected commission
   - A forecast based on the current deal, installer, plan version, and known milestone evidence.
   - Not yet earned or payable.

2. Earned commission
   - A commission whose configured eligibility conditions have been satisfied by verified evidence.
   - Still may be held or awaiting an approval window.

3. Approved payable
   - A finance-approved amount included in a locked payout batch.
   - Eligible for submission to Wingspan in a later session.

4. Paid commission
   - Confirmed by a future provider event and bank reconciliation.
   - Do not mark anything paid merely because MindVault calculated it or created a payable.

The rep-facing status flow should be:

`Projected → Milestone pending → Earned → Held → Approved → Batch locked → Awaiting provider → In transit → Paid`

This session stops at `Batch locked` / `Awaiting provider`.

Exception states should include:

`Blocked`, `Cancelled`, `Failed`, `Returned`, `Disputed`, `Clawback pending`, `Reversed`.

MINDVAULT AUTHORITY BOUNDARY

MindVault is authoritative for:

- Canonical HomeRun deal ID.
- Route Blitzer and installer source references.
- Rep, setter, closer, manager, installer, territory, and campaign attribution.
- Installer milestone evidence.
- Compensation-plan versions and effective dates.
- Commission calculations and explanations.
- Holds, adjustments, and clawbacks.
- Payout-batch approval and locking.
- Finance journals, reversals, and audit history.

Wingspan will later be authoritative for:

- Contractor onboarding completion.
- W-9/TIN verification status.
- Payout-method status.
- Actual payment execution.
- Payment receipts.
- 1099-NEC processing and delivery, subject to contract confirmation.

Do not move commission authority into Wingspan.

PRIMARY TASK 1 — VERIFY THE EXISTING FOUNDATION

Before editing:

1. Run `git status --short --branch` and `git log -5 --oneline --decorate`.
2. Inspect the current Finance V2 files and migration.
3. Confirm that the current working tree contains the expected Finance V2 work.
4. Inspect the current sales/team role model and existing dashboard layout.
5. Identify the current authenticated user/company middleware and existing role checks.
6. Identify whether existing sales records can provide canonical deal IDs and rep attribution.
7. Do not guess table names or relationship semantics; use the current code and schema.

If any current file differs materially from this prompt, preserve the repository’s actual behavior and document the difference.

PRIMARY TASK 2 — IMPLEMENT CONFIGURABLE COMMISSION PLANS

Add the smallest production-quality set of APIs and UI needed to configure plans without hard-coding Erica’s unknown business rules.

A compensation plan must support:

- Company scope.
- Optional installer partner.
- Name and description.
- Active/inactive status.
- Version number.
- Effective-from and effective-to dates.
- Draft/active/retired lifecycle.
- JSON or normalized rules with validation.
- Created-by and audit history.

The first rules implementation may be intentionally narrow, but it must be explicit and explainable. At minimum support:

- Fixed amount or percentage.
- A named commission base.
- One or more required milestone event types.
- Optional holdback.
- Optional cancellation/hold window.
- Setter/closer participant selection or split fields, only when explicitly configured.
- Effective-dated plan selection.

Do not invent default rates or default milestone triggers. Synthetic tests may use clearly labeled test values such as `TEST_PLAN_ONLY` and must never be presented as Erica’s real plan.

Plan versioning requirement:

- A calculation must retain the exact plan version used.
- Editing a future plan version must not change a prior calculation.
- An active plan must not have overlapping effective dates for the same installer/product scope unless the code explicitly rejects the conflict.

Add or extend APIs using the existing authenticated Finance feature gate and repository conventions. Suggested shape, subject to existing routing conventions:

- `GET /api/finance/v2/compensation-plans`
- `POST /api/finance/v2/compensation-plans`
- `GET /api/finance/v2/compensation-plans/{id}`
- `POST /api/finance/v2/compensation-plans/{id}/versions`
- `POST /api/finance/v2/compensation-plan-versions/{id}/activate`

Only owner/authorized finance users should mutate plans. Reps must not edit plans.

PRIMARY TASK 3 — IMPLEMENT COMMISSION EVENT INGESTION AND CALCULATION

Use the existing `finance_v2_commission_events` and `finance_v2_commission_calculations` model where possible. Add a service or handler layer that:

1. Accepts a verified/internal commission event.
2. Requires company scope, source system, source reference, event type, event time, and evidence.
3. Preserves the canonical deal ID and rep/installer attribution.
4. Rejects duplicate `(company_id, source_system, source_reference)` events or returns the existing record idempotently.
5. Selects the correct active plan version by effective date and scope.
6. Calculates an expected or earned amount only from explicit rule inputs.
7. Stores an explanation of every calculation input and rule.
8. Does not create a posted accounting journal merely by calculating a commission.
9. Does not mark a commission payable until configured eligibility is met and a finance workflow approves it.

The calculation output must include:

- Canonical deal ID.
- Rep/contractor profile.
- Installer partner.
- Event and evidence reference.
- Plan ID and plan version.
- Base amount.
- Rate or fixed amount.
- Gross commission.
- Holdback.
- Adjustments.
- Clawback.
- Net expected amount.
- Human-readable calculation explanation.
- Status.

Use decimal-safe money handling. Do not use floating-point arithmetic for persisted monetary values.

If existing installer/deal data is insufficient to calculate a real amount, expose the calculation as blocked or pending evidence instead of inventing a value.

PRIMARY TASK 4 — IMPLEMENT PAYABLE BATCH CONTROL

Implement the MindVault-side payout workflow up to the Wingspan boundary.

Required batch behavior:

- Create a batch for a period.
- Add eligible commission calculations as batch lines.
- Show gross, holdback, adjustment, clawback, and net totals.
- Prevent duplicate inclusion of the same calculation in the same or multiple active batches.
- Require finance approval.
- Require explicit lock before provider submission.
- Prevent reps from approving or locking a batch.
- Preserve approval actor, timestamp, and decision reason.
- Preserve append-only status history.
- Never call Wingspan in this session.

Allowed terminal state for this session:

`locked` or `awaiting_provider`

Disallowed in this session:

`submitted`, `provider_accepted`, `funded`, `in_transit`, or `paid`

Suggested APIs, subject to existing conventions:

- `GET /api/finance/v2/payout-batches`
- `POST /api/finance/v2/payout-batches`
- `GET /api/finance/v2/payout-batches/{id}`
- `POST /api/finance/v2/payout-batches/{id}/lines`
- `POST /api/finance/v2/payout-batches/{id}/approve`
- `POST /api/finance/v2/payout-batches/{id}/reject`
- `POST /api/finance/v2/payout-batches/{id}/lock`

The lock operation should verify:

- All lines have valid contractor mappings or an explicit blocked state.
- All calculations use an active/effective plan version.
- No line is already paid or reversed.
- Batch totals are internally consistent.
- Required approvals exist.
- The user has finance approval authority.

PRIMARY TASK 5 — BUILD THE REP COMPENSATION PORTAL

Add a rep-facing compensation surface inside the existing authenticated sales/workforce experience. Use the current UI routing and navigation conventions after inspection. Do not create a separate authentication system.

The portal should provide:

- Current expected commission total.
- Earned but not approved total.
- Approved/locked total.
- Paid total only when a future provider/bank record confirms it.
- Deal-level commission rows.
- Installer and milestone status.
- Gross, holdback, adjustments, clawbacks, and net amount.
- Plan version used.
- Calculation explanation.
- Current status and last-updated time.
- Payout-batch reference when applicable.
- Clear blocked/pending reason.

Rep authorization:

- A rep can read only their own compensation records.
- A rep cannot read another rep’s commission, tax, or bank information.
- A rep cannot edit calculations, plans, payables, or payout batches.
- Do not expose raw W-9, SSN, TIN, bank, or routing information.

Manager authorization:

- Can see assigned-team compensation summaries and deal-level rows according to current team membership.
- Cannot edit posted accounting history.
- Cannot view sensitive tax/bank values unless the existing permission model explicitly grants it.

Owner/finance authorization:

- Can see company-level summaries, exceptions, plan versions, payout batches, approval history, and audit records.

Use accessible loading, empty, error, and blocked states. Label estimates clearly as `Expected`, not `Paid`.

The portal may use polling or a refresh action for this slice. Do not add a WebSocket solely for this feature unless the current application already has a safe, reusable pattern and the addition is justified.

PRIMARY TASK 6 — ADD AUDIT AND PROVIDER-BOUNDARY READINESS

Ensure the following identifiers can be traced without live provider calls:

- MindVault calculation ID.
- MindVault payout batch ID.
- MindVault payout line ID.
- Canonical deal ID.
- Installer source ID.
- Rep/contractor profile ID.
- Plan and plan-version ID.
- Future provider connection ID.
- Future provider payable/payment ID.
- Future bank transaction ID.

Add audit records for:

- Plan creation and activation.
- Calculation creation/recalculation.
- Manual adjustment.
- Batch creation.
- Batch approval/rejection.
- Batch locking.
- Any blocked or rejected operation.

Do not store provider tokens in ordinary database fields or logs. Preserve only encrypted secret references or configuration placeholders.

TESTING REQUIREMENTS

Use synthetic local data only.

Before database commands, validate that the database is local/disposable. Never use production or the default production-like database.

At minimum test:

1. A synthetic installer and test compensation plan can be created.
2. A plan version can be activated.
3. A synthetic milestone event creates exactly one event through idempotent replay.
4. The correct plan version is selected.
5. A calculation retains its plan version and explanation.
6. A pending milestone does not become earned.
7. An earned calculation can enter review.
8. A calculation cannot be included twice in a payout batch.
9. A payout batch requires finance approval.
10. A rep cannot approve or lock a batch.
11. A finance user can approve and lock a valid batch.
12. A locked batch cannot be edited except through an explicit correction/reversal path.
13. A rep sees only their own expected/earned/approved records.
14. An unrelated rep cannot access another rep’s records.
15. A manager sees only the permitted team scope.
16. A paid status cannot be produced without a provider/bank confirmation record.
17. No test calls live Wingspan.
18. Existing Finance V1 tests still pass.
19. Existing server/UI tests relevant to the changed surfaces still pass.
20. The server builds successfully.

VERIFICATION COMMANDS

Run the narrowest useful checks first, then the broader checks:

- `gofmt -w` on changed Go files.
- `go test ./internal/financev2 ./internal/handler ./cmd/server`
- `go vet ./internal/financev2 ./internal/handler ./cmd/server`
- Relevant UI lint/typecheck/build commands discovered from package scripts.
- `go build -o /tmp/mindvault-server-finance-v2 ./cmd/server`
- `git diff --check`
- A disposable PostgreSQL migration/test run if a new migration is added.

If running `go test ./...`, report the known unrelated duplicate-`main` failure separately instead of modifying helper scripts.

WORKTREE AND SAFETY RULES

- Preserve unrelated work.
- Do not reset, clean, stash, discard, amend, rebase, push, or deploy.
- Do not read, print, expose, or commit `.env` credentials.
- Do not use live Wingspan credentials.
- Do not use live Mercury credentials.
- Do not apply the migration to production.
- Do not fabricate provider responses; use a local fake/test transport.
- Keep posted Finance V1 journals immutable.
- Use reversals or append-only corrections for posted financial facts.

REQUIRED FINAL REPORT

Report:

1. Files changed.
2. Database migrations added and where they were tested.
3. APIs added.
4. UI surfaces added.
5. The exact commission rule model implemented.
6. The exact rep/manager/owner authorization behavior.
7. Tests and build commands run with real output.
8. Any pre-existing failures that remain.
9. Confirmation that no live Wingspan call, payout, bank mutation, production migration, or deployment occurred.
10. The next isolated slice required to connect the Wingspan adapter safely.

Completion means the MindVault-native expected-commission and payout-batch workflow is real, tested, auditable, and usable with synthetic data, while the system stops cleanly before Wingspan submission.
