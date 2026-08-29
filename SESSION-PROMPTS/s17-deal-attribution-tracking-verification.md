# New Session Prompt — Slice 9: Deal Attribution Tracking, Team Role Contract, and Browser Verification

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Continue work in:

/root/projects/route-blitzer

The previous sessions implemented and committed:

1. `0f5b1ea feat: add return visits and closer handoff workflow`
2. `c354a8c fix: preserve setter and closer handoff attribution`
3. `cc4eb7d feat: add setter closer deal attribution tracking`

The next task is to verify and finish the tracking-first deal attribution slice. Do not implement commission calculations yet. The manager must later be able to choose commission behavior based on installer and actual approved split percentages, so this session must preserve auditable facts without inventing payout rules.

PRODUCT DECISION

A booked opportunity can involve multiple distinct sales actors:

- Setter / appointment setter: the authenticated rep who creates the original door visit and books the appointment.
- Assigned closer: the user currently assigned to join the appointment and work the deal.
- Actual closing closer: the authenticated actor who completes the successful return visit / close.
- Manager: may assign, reassign, or take over, but must not erase prior setter or closer history.

The system must track these identities separately for client ownership, reporting, auditability, and future commission splits.

COMMISSION BOUNDARY

Do not implement:

- Commission percentages.
- Installer-specific commission rules.
- Payout calculations.
- Payroll exports.
- Final payable/approved commission amounts.
- Guesses about whether commission triggers at close, site survey, installation, collection, or another milestone.

The current slice only creates and exposes tracking records. Future commission rules must be configurable by manager/workspace and tied to an approved installer and rule version.

CURRENT IMPLEMENTATION

The current code includes:

- `appointment_assignment_events` append-only history.
- `deals` record created for a closed-won appointment.
- `deal_participants` records for setter and closer.
- `GET /api/appointments/:id/attribution`.
- Calendar appointment detail attribution section showing setter, assigned closer, deal status, and assignment history.
- Return-visit authorization allowing the assigned closer to complete a return visit without an independent neighborhood assignment.
- Site-survey readiness after closed-won without marking installation complete.

IMPORTANT CURRENT FILES

- `artifacts/api-server/src/lib/deal-attribution.ts`
- `artifacts/api-server/src/routes/appointments.ts`
- `artifacts/api-server/src/routes/home-visits.ts`
- `artifacts/api-server/tests/return-visit-authorization.test.ts`
- `artifacts/api-server/tests/team-foundation.test.ts`
- `artifacts/sales-outreach/src/lib/api.ts`
- `artifacts/sales-outreach/src/pages/calendar.tsx`
- `lib/db/src/schema/deals.ts`
- `lib/db/src/schema/appointment-assignment-events.ts`
- `lib/db/src/schema/appointments.ts`
- `lib/db/src/schema/home-visits.ts`
- `lib/db/src/schema/job-stages.ts`
- `lib/db/src/schema/team-memberships.ts`
- `scripts/migrations/2026-08-12-deal-attribution.sql`
- `docs/plans/2026-08-12-setter-closer-commission-attribution.md`

WORKTREE AND DATABASE SAFETY

- First run `git status --short --branch` and `git log -3 --oneline`.
- Preserve the existing commits and unrelated worktree artifacts.
- Do not reset, clean, stash, discard, amend, rebase, push, deploy, or rewrite history unless explicitly asked.
- Do not read, print, expose, or commit `.env` credentials.
- Use only the isolated local database `route_blitzer_blitz_test`.
- Never use the default database name or production.
- Before every database command, derive and validate the isolated URL without printing credentials:

    export DATABASE_URL="$(node -e 'const u = new URL(process.env.DATABASE_URL); if (!["localhost","127.0.0.1","::1"].includes(u.hostname)) process.exit(2); u.pathname = "/route_blitzer_blitz_test"; u.search = ""; process.stdout.write(u.toString())')"

- If the isolated database is unavailable, report the exact blocker. Do not substitute another database.
- Apply migrations only to the isolated database.
- The relevant migration is:
  `scripts/migrations/2026-08-12-deal-attribution.sql`
- If Drizzle schema push is required, use it only after the local/exact-database guard is confirmed.

PRIMARY TASK 1 — RESOLVE THE TEAM ROLE CONTRACT

The DB-backed `team-foundation.test.ts` currently has a mismatch involving `manager` versus `leader`:

- The test expects the canonical membership role to be `leader`.
- The current API/backfill behavior may expose `manager` for the same user.
- The codebase supports both membership roles: `leader`, `manager`, and `rep`.

Investigate before changing anything:

1. Trace `backfillRouteEricaTeam()`.
2. Trace `getCurrentTeamMembership()`.
3. Trace `/api/teams/current` and roster responses.
4. Inspect `requireManager()` and `requireTeamManager()` semantics.
5. Determine whether the expected behavior should be:
   - the canonical team owner is `leader`, while operational managers are `manager`; or
   - the test fixture should expect `manager` for the seeded manager.
6. Preserve the distinction rather than collapsing all managers into leaders.
7. Fix the narrowest root cause and update/add tests to document the intended contract.

Do not change role semantics merely to make one assertion pass. The result must make clear:

- Who owns/leads the team.
- Who has manager permissions.
- Who is a rep/setter/closer.
- Whether `leader` and `manager` both have operational manager access.

PRIMARY TASK 2 — VERIFY THE ATTRIBUTION API

Against the isolated DB, verify:

1. A setter creates a booked first visit.
2. A manager creates or assigns an appointment.
3. Appointment creation records an assignment event.
4. Manager reassignment records an additional event.
5. Restoring/reassigning the closer records another event.
6. The original visit still contains the setter actor ID.
7. The appointment contains the current closer.
8. A return visit contains the authenticated closer actor ID.
9. The original booking rep cannot overwrite closer outcome data.
10. A closed-won appointment creates exactly one deal record.
11. The deal contains setter and closer participants.
12. Repeating closed-won processing is idempotent and does not duplicate the deal or participants.
13. `GET /api/appointments/:id/attribution` is visible to the setter, assigned closer, and manager according to the intended authorization contract.
14. An unrelated rep cannot read another team's attribution.
15. No commission entry or payout amount is created.

PRIMARY TASK 3 — VERIFY THE BROWSER UI

Use the local API and frontend with the isolated DB. Do not leave background processes running.

Use synthetic data only.

A. Manager/setter setup:

- Log in as `Test Manager` / `TestPass123!`.
- Open Territory or the relevant visit workflow.
- Create a synthetic first door visit with outcome `Book`.
- Use a synthetic address/contact.
- Set an appointment date/time.
- Assign the appointment to `Test Rep`.

B. Reassignment tracking:

- Open Calendar as manager.
- Open the appointment detail.
- Confirm the attribution section loads.
- Confirm the setter is shown separately from the assigned closer.
- Reassign to another synthetic closer if available.
- Reassign back to `Test Rep`.
- Confirm the visible assignment history contains the sequence, not only the current closer.
- Confirm the assignment reason/timestamp behavior is sensible.

C. Closer handoff:

- Log in as `Test Rep`.
- Open Calendar and the assigned appointment.
- Confirm the closer handoff brief remains available.
- Confirm the attribution section does not relabel the setter as the closer.
- Confirm the return visit can be opened and saved.

D. Closed-won tracking:

- Close a synthetic appointment as `Closed won` with a synthetic value.
- Confirm the appointment status/value.
- Confirm the deal tracking ID/status appears in the appointment detail.
- Confirm setter and closer identities remain visible.
- Confirm a site-survey stage exists.
- Confirm installation is not marked complete.
- Confirm no commission amount appears as final.

AUTOMATED VERIFICATION ORDER

Run the following after inspecting the code:

1. `pnpm run typecheck`
2. `pnpm --filter @workspace/api-server run build`
3. `pnpm --filter @workspace/sales-outreach run build`
4. Focused pure/contract tests:

   `pnpm --filter @workspace/api-server exec tsx --test tests/home-state.test.ts tests/return-visit-contract.test.ts tests/media-data-url.test.ts tests/return-visit-authorization.test.ts`

5. DB-backed attribution test:

   `pnpm --filter @workspace/api-server exec tsx --test tests/return-visit-authorization.test.ts`

6. Team foundation test:

   `pnpm --filter @workspace/api-server exec tsx --test tests/team-foundation.test.ts`

7. Relevant campaign/team tests if the role fix touches shared membership behavior:

   `pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaign-visit-attribution.test.ts tests/team-foundation.test.ts`

8. Rerun the attribution migration against the isolated DB to prove it is idempotent.

9. Start API/frontend locally, execute the browser workflow, and stop all temporary processes.

TEST EXPECTATIONS

The new/updated regression coverage should prove:

- Setter identity comes from the original booking visit actor.
- Closer identity comes from appointment/return-visit attribution.
- Assignment events are append-only.
- Manager reassignment does not rewrite the setter.
- Closed-won creates one deal and one setter/closer participant record each.
- Repeated processing does not duplicate participants.
- Unauthorized reps cannot read or mutate unrelated attribution.
- No commission calculation is performed.

DATA MODEL GUIDANCE

Keep the current tracking model focused:

- `deals` represents the closed-won opportunity identity and value snapshot.
- `deal_participants` represents people involved in the deal.
- `appointment_assignment_events` represents assignment history.
- `appointments.closerUserId` remains current-state convenience data.
- `home_visits.repUserId` remains the authenticated actor for each visit.

Do not add commission tables in this session unless a narrowly scoped schema placeholder is proven necessary. The next commission slice will need manager-selected installer rules, effective dates, approved percentages, milestone triggers, overrides, and adjustment/chargeback history.

DO NOT IMPLEMENT

- Installer integrations.
- ServiceTitan/CRM synchronization.
- Commission percentages.
- Payroll or payout calculations.
- Final commission approval/payment states.
- Production deployment.
- Production database changes.
- Destructive historical backfills.
- Broad analytics redesign.
- Route optimization.
- Automatic recording.
- Legal recording-consent claims.

DEFINITION OF DONE

The session is complete when:

- The team role mismatch is resolved at the correct semantic layer, or the exact remaining blocker is documented.
- The attribution migration is applied/idempotent on `route_blitzer_blitz_test`.
- Setter, assigned closer, actual closer, and manager reassignment history are all separately auditable.
- Closed-won deal creation is idempotent.
- Attribution authorization is proven.
- The browser UI visibly shows setter, closer, deal tracking, and assignment history.
- No commission amount is calculated or represented as final.
- Typechecks, builds, and focused tests pass.
- Existing unrelated worktree artifacts are preserved.
- No production database or deployment is touched.
- No commit/push occurs unless explicitly requested in the session.

FINAL REPORT

Report:

- commit tested;
- branch/worktree state;
- isolated database used, without credentials;
- migration/schema result;
- team role contract result;
- exact commands and results;
- attribution API results;
- browser UI results;
- authorization results;
- deal/participant idempotency result;
- defects found and fixed;
- remaining blockers or known limitations;
- confirmation that commission calculations were not implemented;
- confirmation that production was not accessed or deployed.
```
