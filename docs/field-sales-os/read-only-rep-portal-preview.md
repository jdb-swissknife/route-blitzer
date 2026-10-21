# Read-only rep portal preview

Status: implemented and verified locally on `feat/read-only-rep-portal`, based on main `b376e0c`. Not deployed; no running application, live database, credentials or permissions were changed.

## Manager workflow

1. Sign in normally as the team's owner/leader or manager.
2. Open Team.
3. On an active or paused rep's row, select **View rep portal**.
4. A separate tab opens at `/rep-preview/<userId>/my-zone`.
5. Browse Field, Visits, Calendar, Jobs, Coaching and Training.
6. The persistent amber banner names the rep and the actual signed-in manager. **Exit preview · Return to Team** leaves the preview using a full page navigation.

The original manager tab stays in manager mode. There is no rep password, login replacement, impersonation cookie, global preview setting or database migration.

## Scope and read-only guarantees

- Preview API calls use `/api/rep-preview/<userId>/...`.
- Fresh database authorization requires a canonical leader/manager membership, a non-deactivated account and completed password-reset flow. Legacy managers without canonical membership fail closed because team ownership cannot be established.
- The selected target must be a non-deactivated rep in the same current team and workspace. Paused reps can be inspected. Manager targets, foreign-team targets and invalid literal ids are rejected.
- Downstream reads receive the selected rep's user id, role, username and canonical membership. Existing campaign/assignment/zone and private-record rules still apply. Team calendar visibility remains available to exactly the same extent as the rep's existing Team View; this feature grants no new rep permissions.
- Every non-GET/HEAD preview request is rejected before downstream routes, including auth, presence, future routes and attempted direct API mutations.
- Preview reads are explicitly allowlisted. Manager, invitation, integration/agent and unbounded streaming surfaces are not opted in.
- Existing pilot/connected endpoint prohibitions apply through the namespace too. Re-running session middleware on legacy coaching reads cannot restore manager scope.
- The frontend routes legacy and shared fetch calls before App imports. It rejects mutations locally as an additional safeguard; the server remains authoritative. The manager SSE stream is not opened in preview.
- Shared write controls are disabled by default in preview. Only explicit navigation/read-filter controls opt back in. Form text inputs are read-only. Native visit-revision/task-update controls are disabled too.
- The Field preview reuses the existing map renderer and rep-scoped home/zone queries, but does not mount GPS capture, presence claims or private draft editors. Saved doors can be inspected without starting a visit.
- Training is guide-only: device-local completion is explicitly unavailable, not inferred to be zero or complete. It is neither read from nor written to a rep's device-local progress key.

## Real verification

- Library, API and frontend TypeScript checks: PASS.
- API and frontend production builds: PASS. Vite retains existing sourcemap/chunk-size warnings; builds exit successfully.
- Feature integration suite: 8 passed, 0 failed, 0 skipped. Includes a real headless Chrome test against the built frontend and a real disposable PostgreSQL database.
- Browser verification opens Team -> rep in a separate tab, reviews a saved door/note, navigates all six supported views, checks disabled training/availability controls, exercises calendar navigation, captures a phone-sized screenshot, attempts a blocked save and exits back to the unchanged manager account.
- HTTP tests cover anonymous/rep/legacy/foreign callers, malformed ids, non-allowlisted reads, forged filters, foreign campaigns, nested coaching auth, all write verbs, paused targets, deactivation and manager demotion. Before/after snapshots of every public table remain identical across preview reads and attempted writes.
- General regression run: 283 passed, 0 failed. Run sequentially on the disposable database; three specialized Georgia suites are excluded because they require their own fresh database/socket harness. The preview suite is opted in separately.

### Existing Georgia regression limitation

The specialized `scripts/pilot/test-parcel-regression.py` harness was also exercised. It stops in `georgia-capture.test.ts:109` with `same UUID retry one visit`. The identical failure was reproduced using a separate, untouched main worktree at `b376e0c`. This is a pre-existing release gate, not reported as a passing suite. Because the harness stops on its first failure, its later bootstrap and parcel suites were not completed in that run. No change to visit retry behavior is included in this PR.

An initial unpartitioned test run also demonstrated that those specialized suites cannot use the generic disposable DB; the subsequent 283-test general run used the appropriate exclusions. An initially flaky concurrent startup check passed when rerun independently and sequentially.

## Reproduce the feature suite

Use only the explicitly named disposable test DB. Never point this command at a live app database.

```sh
createdb route_blitzer_rep_preview_test
export DATABASE_URL='postgresql://root@localhost/route_blitzer_rep_preview_test?host=/var/run/postgresql'
pnpm install --frozen-lockfile
pnpm --filter @workspace/db run push
pnpm run typecheck:libs
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/sales-outreach run typecheck
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/sales-outreach run build
REP_PREVIEW_TEST=1 PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core/index.mjs \
  pnpm --filter @workspace/api-server exec tsx --test tests/rep-preview.test.ts
```

Without `PLAYWRIGHT_MODULE`, the browser case is explicitly skipped; the database-backed HTTP cases still run when `REP_PREVIEW_TEST=1`. The suite refuses a database name other than `route_blitzer_rep_preview_test` and removes its own fixture rows afterward. Chrome's path is the existing `/opt/google/chrome/chrome` used on this verification host.

Local execution evidence:

- `/root/business/operations/route-blitzer-rep-preview/feature-tests.log`
- `/root/business/operations/route-blitzer-rep-preview/general-regression.log`
- `/root/business/operations/route-blitzer-rep-preview/rep-preview-mobile.png`
- `/root/business/operations/route-blitzer-rep-preview/georgia-regression/georgia-capture.test.ts.log`
- `/root/business/operations/route-blitzer-rep-preview/baseline-georgia-regression/georgia-capture.test.ts.log`

## Release boundary

Source review and a paired frontend/API release are required before the new Team link appears in a running app. No automatic deployment, live test rep creation, live homeowner edit, permission change or production migration is part of this implementation. The existing Georgia pilot release gate above remains visible for the release owner.
