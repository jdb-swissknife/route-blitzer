# New Session Prompt — Slice 8: Runtime Verification, Browser Field Test, and Bug Fixes

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Continue work in:

/root/projects/route-blitzer

The previous session implemented and committed:

feat: add return visits and closer handoff workflow

The next task is runtime verification and focused bug fixing for the Route Erica / Route Blitzer return-visit workflow. Do not start a broad redesign. Exercise the actual local application against the isolated development database, then fix only defects proven by the tests or browser workflow.

CURRENT SLICE CONTRACT

The feature should support:

1. A first door visit that creates a booked appointment.
2. Manager assignment or reassignment to a different closer.
3. A server-generated return-visit brief for the assigned closer.
4. A new return visit linked to the existing appointment and shared home timeline.
5. Separate historical visit and appointment rows; never overwrite the first visit.
6. Explicit capture modes: full conversation, key moment, private recap, and notes only.
7. Recording states and fallback when upload, transcription, or coaching fails.
8. Closing outcomes: closed_won, closed_lost/lost compatibility, follow_up_required, rescheduled, no_show, customer_not_ready, and not_interested.
9. Reschedule history with a new appointment row linked from the historical row.
10. Follow-up tasks for return-visit follow-up outcomes.
11. Closed-won downstream readiness through an existing site-survey job stage, without marking installation complete.
12. Assignment-aware authorization and workspace/team isolation.

IMPORTANT CURRENT FILES

- `artifacts/api-server/src/routes/appointments.ts`
- `artifacts/api-server/src/routes/home-visits.ts`
- `artifacts/api-server/src/routes/media.ts`
- `artifacts/api-server/src/lib/visit-access.ts`
- `artifacts/api-server/src/lib/media-payload.ts`
- `artifacts/api-server/src/lib/home-state.ts`
- `artifacts/sales-outreach/src/pages/return-visit.tsx`
- `artifacts/sales-outreach/src/pages/calendar.tsx`
- `artifacts/sales-outreach/src/components/visit-form.tsx`
- `artifacts/sales-outreach/src/lib/api.ts`
- `lib/db/src/schema/home-visits.ts`
- `scripts/migrations/2026-08-11-return-visits.sql`
- `artifacts/api-server/tests/return-visit-contract.test.ts`
- `artifacts/api-server/tests/media-data-url.test.ts`

WORKTREE AND DATABASE SAFETY

- First run `git status --short --branch` and `git log -1 --oneline`.
- Preserve the existing commit and unrelated worktree artifacts.
- Do not reset, clean, stash, discard, amend, rebase, push, deploy, or rewrite history unless explicitly asked.
- Do not read, print, expose, or commit `.env` credentials.
- Use only the isolated local database `route_blitzer_blitz_test`.
- Never use the default database name or production.
- Before every database command, derive and validate the isolated URL without printing credentials:

    export DATABASE_URL="$(node -e 'const u = new URL(process.env.DATABASE_URL); if (!["localhost","127.0.0.1","::1"].includes(u.hostname)) process.exit(2); u.pathname = "/route_blitzer_blitz_test"; u.search = ""; process.stdout.write(u.toString())')"

- If the isolated database is unavailable, report the exact blocker. Do not substitute another database.
- Apply the current schema only to the isolated database. The return-visit migration is:
  `scripts/migrations/2026-08-11-return-visits.sql`
- If Drizzle schema push is required, use it only after the local/exact-database guard is confirmed.

TEST USER FIXTURES

The repository contains `lib/db/src/seed-test-users.ts`.

Expected credentials:

- Manager: `Test Manager` / `TestPass123!`
- Rep: `Test Rep` / `TestPass123!`

If the fixture needs to be created or refreshed, use the isolated database only. Do not create test users in any other database.

VERIFICATION ORDER

1. Inspect branch, commit, and worktree.
2. Confirm isolated PostgreSQL availability and exact database name without printing credentials.
3. Apply/push schema only to `route_blitzer_blitz_test` if necessary.
4. Seed the isolated test database and test users only if required.
5. Run:

    pnpm run typecheck
    pnpm --filter @workspace/api-server run build
    pnpm --filter @workspace/sales-outreach run build
    pnpm --filter @workspace/api-server exec tsx --test tests/home-state.test.ts tests/return-visit-contract.test.ts tests/media-data-url.test.ts

6. Run the relevant DB-backed tests against the isolated database:

    pnpm --filter @workspace/api-server exec tsx --test tests/blitz-campaign-visit-attribution.test.ts tests/team-foundation.test.ts

7. Start the API and frontend locally using the isolated database. Do not leave background processes running after verification.
8. Exercise the browser workflow with the actual local app.
9. Fix only proven issues, rerun focused checks, and report unrelated/pre-existing failures separately.

BROWSER WORKFLOW

Use the seeded manager and rep accounts.

A. Manager creates a booked first visit:

- Open Territory.
- Choose a real seeded neighborhood.
- Log a door visit with outcome `Book`.
- Use a synthetic address/contact, not customer data.
- Set an appointment date/time.
- Assign the appointment to `Test Rep`.

B. Rep takes over:

- Log in as `Test Rep`.
- Open Calendar and the assigned appointment.
- Confirm `Start return visit brief` is visible.
- Confirm address, contact, appointment timing, assignment, prior visit, notes, and timeline appear.
- Confirm recording does not start automatically.

C. Notes-only return visit:

- Start the appointment.
- Choose `Notes only`.
- Enter synthetic notes.
- Select `Follow-up required` or `Customer not ready`.
- Save.
- Confirm a new visit row exists and the original visit remains unchanged.
- Confirm the appointment outcome and task behavior.

D. Reschedule:

- Use another synthetic appointment.
- Choose `Rescheduled` with a future date/time.
- Confirm the old appointment remains historical/rescheduled.
- Confirm a new appointment row exists and the chain link is present.
- Confirm the home is not duplicated.

E. Recording:

- Use synthetic audio only.
- Test full conversation or key-moment mode.
- Confirm elapsed time, stop/restart, upload, and media attachment.
- If Speko is unavailable, confirm the visit and recording remain saved and the UI reports analysis unavailable rather than failing the visit.
- Verify the audio data URL includes the complete payload for `audio/webm;codecs=opus`.

F. Closed-won:

- Close a synthetic appointment as `Closed won` with a test value.
- Confirm appointment status and value.
- Confirm a site-survey job stage is created.
- Confirm installation is not marked complete.

AUTHORIZATION TESTS

Verify:

1. Assigned closer can read the return brief and create the return visit.
2. Original booking rep cannot silently overwrite the closer's outcome data.
3. Manager can reassign or take over.
4. A rep cannot read or mutate another team's timeline.
5. A rep cannot edit another rep's historical visit.
6. Media list/upload/file access follows visit authorization.
7. Every new visit contains the authenticated actor ID.
8. Multiple visits and appointments stay distinct and correctly ordered.

DO NOT IMPLEMENT

- Production deployment.
- Production database changes.
- Route optimization.
- New scoring models.
- Automatic recording.
- Legal recording-consent claims.
- CRM rewrite.
- Installer integrations beyond existing job-stage readiness.
- Broad analytics redesign.
- Natural-language agent commands or autonomous actions.
- Destructive historical backfills.

DEFINITION OF DONE

The session is complete when:

- Isolated DB schema/runtime setup is verified or the exact blocker is documented.
- The real local browser flow passes from first visit to assignment to return visit to outcome.
- Return visits remain separate, linked, and auditable.
- Assignment authorization is proven.
- Recording failure does not lose the visit.
- Reschedule and closed-won downstream behavior are proven.
- Focused tests, typechecks, and builds pass.
- Any bug fixes are small, tested, and described by file path.
- No production database or deployment is touched.
- No commit/push occurs unless explicitly requested in the session.

FINAL REPORT

Report:

- commit tested;
- branch/worktree state;
- isolated database used, without credentials;
- schema setup result;
- exact commands and results;
- browser workflow results;
- authorization results;
- recording/Speko result;
- defects found and fixed;
- remaining blockers or known limitations;
- confirmation that production was not accessed or deployed.
```
