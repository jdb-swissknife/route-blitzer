# Pulsia Field three-manager capability correction

Date: 2026-09-07
Branch: `feat/pulsia-field-three-user-capability`
Base: `865443dd71a37127555dfcfa359ac789252c7493`
Status: verified in disposable databases; not deployed

## Problem reproduced first

A new acceptance case attempted to onboard three same-team managers through the real invite and redemption routes. Before the correction:

- John Bird synthetic manager login: `200`;
- Erica Torres synthetic manager invite/redeem: `200` / `200`;
- Julian Rodriguez synthetic manager invite: `409`;
- failing assertion: `manager 3 invite must not be blocked by a global account count`;
- expected-red run: 3 tests passed, 1 failed.

The cause was a hard-coded count of all active global `users.role='manager'` rows in three places:

- manager invite creation;
- invite redemption; and
- manager promotion.

The frontend separately disabled the Manager option at two active global managers. This was incompatible with the confirmed three-manager pilot and unsafe for multi-tenant growth because one team’s managers consumed another team’s cap.

## Correction

- Removed the global two-manager cap from invite creation, redemption, and promotion.
- Removed the matching frontend disable/error behavior.
- Preserved the existing manager authorization middleware and canonical team membership requirements.
- Scoped `/api/auth/team-roles` to active users in the session team instead of returning every active global user.
- Added current-team membership checks before manager-user PATCH and DELETE so a manager receives a plain `404` for a foreign-team user.
- Added explicit disposable-DB acceptance for three active managers named John Bird, Erica Torres, and Julian Rodriguez (synthetic tagged identities only).
- Added Ilia Kaz as the fourth synthetic pilot identity with global/team role `rep`, explicit manager-surface denial, and setter/closer access.
- Updated the integrated first-shift acceptance so the same synthetic Ilia Kaz rep performs both the setter visit/booking and closer brief/return-visit actions.
- Added cross-team role/roster/user-mutation regression coverage.
- Extended the integrated first-shift acceptance to create synthetic media and prove foreign-team media list/create requests return `404`.

No production account, credential, database, process, hostname, or source record was created or changed.

## Verified behavior

The three synthetic pilot managers are exactly three active same-team managers. Each independently:

- authenticates;
- receives global role `manager` and membership role `leader` or `manager`;
- accesses the manager roster surface;
- accesses the setter visit surface;
- accesses the closer appointment surface.

The fourth synthetic participant, Ilia Kaz:

- authenticates with global and team role `rep`;
- receives `403` from the manager surface;
- accesses the setter visit and closer appointment surfaces; and
- performs both setter and closer write paths in the integrated first-shift test, preserving attribution to the same rep identity.

This four-user test contract reflects owner approval in Speko session `736768d1-c884-410f-9d02-41ecf7e98c29`. It does not create a real Ilia Kaz account or authorize provisioning.

Logout returns an expired, empty `rb_session` cookie, and the cleared browser cookie is unauthenticated (`/api/auth/me` returns `401`).

Existing team foundation behavior remains covered:

- paused users can log in and read but operational mutation returns `403` with the paused-team code;
- deactivated users cannot log in;
- an existing session becomes unauthorized after deactivation;
- explicit reactivation restores login;
- invite redemption creates an active canonical membership.

Tenant isolation coverage proves:

- team-role and manager-user lists exclude foreign users;
- foreign-user PATCH and DELETE return `404`;
- foreign campaign, home, visit, appointment, appointment mutation, media list, media creation, attribution, alert, invite, zone, route, and territory requests do not expose or mutate protected state;
- synthetic test cleanup leaves zero residue for the integrated objects.

## Commands and results

All database-backed commands used uniquely named local disposable PostgreSQL databases derived only after validating that `DATABASE_URL` host was `localhost`. Every database was force-dropped by an exit trap.

1. Expected-red focused run before correction:
   - DB schema push: passed.
   - Team foundation: 3 passed, 1 failed.
   - Exact failure: Julian Rodriguez/third manager invite returned `409`, expected `200`.

2. Focused post-correction acceptance:

   `pnpm --filter @workspace/api-server exec tsx --test --test-concurrency=1 tests/team-foundation.test.ts tests/multi-team-isolation.test.ts tests/pulsia-field-first-shift.test.ts tests/second-team-safety.test.ts`

   Result: 18 tests, 18 passed, 0 failed, 4 suites.

3. Full API suite with a test-only `SESSION_SECRET`:

   `pnpm --filter @workspace/api-server exec tsx --test --test-concurrency=1 tests/*.test.ts`

   Result: 114 tests, 114 passed, 0 failed, 32 suites.

4. Build/type verification:

   `pnpm exec tsc -b lib/db lib/market-config && pnpm run build`

   Result: passed. API build and sales-outreach production build passed; 2,163 frontend modules transformed. Existing sourcemap-location and large-chunk warnings remained non-fatal.

5. S64 manager/zone browser gate:

   A newly created local disposable database was supplied through `S64_TEST_DATABASE`; the built app ran only on a random loopback port.

   Result: 15 checks passed, including real Chromium pointer drawing, persisted polygon read-back, and synthetic cleanup.

6. S65 mobile and synthetic voice-note gate:

   A distinct local disposable database was supplied through `S65_TEST_DATABASE`; `SPEKO_ROUTER_API_KEY` was explicitly empty.

   Result: 26 checks passed at a 390x844 Chromium viewport, including GPS camera stability, locate behavior, explicit recording consent, synthetic microphone start/stop, visit-first persistence, media upload/playback, foreign-team metadata/file denial, zero database residue, and uploaded-file deletion. Marker: `S65_MOBILE_FIELD_MAP_ACCEPTANCE=PASS`.

7. Cleanup read-back:

   Remaining PostgreSQL databases matching the Pulsia S64/S65 and capability-test prefixes: `0`.

8. Four-user participant-contract delta:

   - Speko approval session: `736768d1-c884-410f-9d02-41ecf7e98c29` (`ended`; owner said “Yes. Approval.” and “It’s yes.”).
   - Focused team-foundation plus integrated first-shift run: 5 tests, 5 passed, 0 failed, 2 suites.
   - Ilia Kaz synthetic fixture: global/team role `rep`; manager surface `403`; setter and closer surfaces `200`; same rep created the setter visit/booking, received the manager assignment, read the brief, and created the closer return visit.
   - Full API suite: 114 tests, 114 passed, 0 failed, 32 suites.
   - Full `pnpm run typecheck`: passed.
   - Full `pnpm run build`: passed; 2,168 frontend modules transformed. Existing sourcemap-location and large-chunk warnings remained non-fatal.
   - Disposable database cleanup read-back: passed; zero databases remained for the Ilia-focused and Ilia-full prefixes.

## Files changed

- `artifacts/api-server/src/routes/auth-local.ts`
- `artifacts/api-server/src/routes/manager.ts`
- `artifacts/api-server/tests/team-foundation.test.ts`
- `artifacts/api-server/tests/multi-team-isolation.test.ts`
- `artifacts/api-server/tests/pulsia-field-first-shift.test.ts`
- `artifacts/sales-outreach/src/pages/manager.tsx`
- `docs/field-sales-os/pulsia-field-three-manager-capability-correction-2026-09-07.md`

## Deployment gate

Do not deploy this branch directly. Merge through review, then provision the separate Pulsia Field pilot environment from an immutable release commit. Real-account creation and external ingress remain separate owner-approved actions.
