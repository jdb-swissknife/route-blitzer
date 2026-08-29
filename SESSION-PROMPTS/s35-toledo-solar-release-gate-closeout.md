# New Session Prompt — S35 Toledo Solar Pilot Release-Gate Closeout

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Continue and close out the S34 Toledo Solar pilot release gate in both repositories:

- `/root/projects/route-blitzer`
- `/root/business/mindvault-platform`

The previous session reached the tool-call limit after implementing the typed Solar targeting mode and manager pilot-release transition. This session must finish the remaining acceptance, browser harness, connector-path verification, and owner release packet work. Do not redo completed implementation unless verification finds a defect.

This is a release-gate and evidence session, not blanket production authorization. Do not deploy, activate the campaign, enable the live connector, invite representatives, import unapproved territory, or mutate production/canonical data without a separate explicit owner approval in this session. Never infer owner authorization from this prompt.

READ FIRST

1. `/root/projects/route-blitzer/SESSION-PROMPTS/s34-toledo-solar-pilot-release-gate.md`
2. `/root/projects/route-blitzer/SESSION-PROMPTS/s35-toledo-solar-release-gate-closeout.md`
3. `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
4. `/root/projects/route-blitzer/docs/field-sales-os/s33-implementation-report.md`
5. `/root/projects/route-blitzer/docs/plans/2026-08-18-route-blitzer-mindvault-field-sales-connector-v1.md`

Then inspect both dirty worktrees, current branches/status/diffs, manifests, relevant schemas, migrations, campaign code, visit/media code, browser/PWA code, connector code, and tests. Preserve all unrelated modified/untracked work. Do not reset, clean, stash, discard, rebase, amend, commit, or push.

SAFETY

- Only use the disposable PostgreSQL database `route_blitzer_blitz_test`.
- Accept only localhost/127.0.0.1/::1 database hosts.
- Derive and validate the database URL inside every foreground/background command; never print credentials or a full connection string.
- Do not read, print, copy, or summarize secret values from `.env` files.
- Do not use a live Route Blitzer or MindVault deployment.
- Keep the connector disabled by default after all tests.
- Do not use real Erica credentials, John credentials, production IDs, or representative invitations.
- Do not create Toledo homeowners, addresses, or contacts from a ZIP reference alone.

CURRENT IMPLEMENTATION STATE FROM THE PREVIOUS SESSION

The following changes were implemented and should be verified rather than assumed:

Route Blitzer:

- Added typed targeting modes `scored` and `unscored_neutral` in campaign logic/API/UI.
- Solar campaigns now require an explicit targeting mode instead of silently inferring one.
- `unscored_neutral` Solar behavior is intended to:
  - keep Solar operationally selectable;
  - expose no score, tier, color, score breakdown, or score-derived ordering;
  - hide score visibility;
  - use neutral route ordering;
  - preserve explicit `manager_selected_manual` provenance.
- Added `targetingMode` to campaign preview/readiness and route responses.
- Added manager-only `POST /api/blitz-campaigns/:id/release-pilot`.
- Added typed acknowledgement validation requiring:
  - `kind: "pilot_release"`;
  - `accepted: true`;
  - reason of at least 10 characters.
- Added immutable audit table/schema:
  - `/root/projects/route-blitzer/lib/db/src/schema/blitz-campaign-release-events.ts`
  - `/root/projects/route-blitzer/scripts/migrations/2026-08-18-campaign-pilot-release.sql`
- The migration was applied successfully to the disposable database in the previous session.
- Updated the S33 Toledo Solar pilot script to send `targetingMode: "unscored_neutral"`.
- Added campaign UI controls and manager detail-page “Release pilot” action.

MindVault:

- Added `targeting_mode` to the Route Blitzer campaign readiness fact.
- Added Go adapter validation for legal targeting modes and the unscored-neutral hidden-score/neutral-ordering invariant.
- Existing synthetic HTTP client tests remain the connector-path foundation.

VERIFICATION ALREADY PASSED

- `pnpm run typecheck` in `/root/projects/route-blitzer` passed.
- Focused campaign suite passed:
  - `NODE_ENV=test pnpm exec tsx --test tests/blitz-campaigns.test.ts`
  - 6 passed, 0 failed.
- MindVault adapter tests passed:
  - `go test ./internal/routeblitzeradapter` from `/root/business/mindvault-platform/server`.
- The pilot-release migration applied successfully to the disposable DB.

KNOWN BROAD-SUITE FAILURES

The previous full API glob had unrelated/pre-existing failures. Do not repair them unless an S35 change directly causes them:

- missing `callback-cron` module resolution;
- coaching tests with incompatible schema/auth fixtures;
- legacy team/invite fixture expectations;
- broad-suite cancellation caused by those failures.

The full API suite also initially failed two campaign tests because they omitted the newly required Solar targeting mode. Those campaign fixtures were updated, and the focused campaign suite passed afterward.

REMAINING S35 WORK

A. Verify the typed unscored-neutral contract end-to-end

1. Inspect the actual current diff and type definitions.
2. Run focused campaign tests again if needed.
3. Add or strengthen tests proving that an unscored-neutral Solar campaign returns no score-bearing fields in:
   - campaign preview/readiness;
   - built campaign targets;
   - campaign territory;
   - campaign routes/stops;
   - MindVault normalized campaign facts.
4. Ensure `targetingMode` is explicit everywhere while legacy scored HVAC behavior remains unchanged.
5. Confirm old campaigns without a mode do not silently become unscored Solar campaigns.
6. Ensure no UI component renders a Solar score, score tier, color, or score breakdown in unscored-neutral mode.

B. Verify the manager-only release transition

1. Test successful manager release using clearly synthetic disposable territory only.
2. Test rejection for:
   - representative actor;
   - paused/deactivated selected member;
   - cross-team/cross-workspace membership;
   - missing territory;
   - stale end date;
   - missing/invalid acknowledgement;
   - missing targeting mode;
   - invalid unscored Solar visibility/order settings.
3. Query the audit table and prove actor, membership, transition, reason, acknowledgement, and timestamp are persisted.
4. Confirm release does not activate the campaign and does not create routes, visits, appointments, invitations, or connector configuration.
5. Confirm owner authorization and activation remain separate.

C. ZIP 43551 territory decision

1. Search local docs/config/source catalogs for an approved ZIP 43551 territory source and provenance/licensing rules.
2. If no approved source exists, preserve `territory_not_loaded` and document the exact owner/source decision needed.
3. Do not invent Toledo neighborhoods, addresses, homeowners, or contacts.
4. If and only if an approved source exists, ingest only into `route_blitzer_blitz_test` with:
   - source name/version;
   - source record reference;
   - import timestamp;
   - verified versus synthetic state;
   - disposable marker;
   - ZIP/state/country validation;
   - idempotency and rollback tests;
   - no homeowner/contact data;
   - no Solar score calculation.
5. Never relabel ZIP 43551 as verified merely because the ZIP is present in campaign settings.

D. Repeatable browser/mobile acceptance harness

Promote the prior ephemeral headless browser approach into a checked-in, repeatable harness. Do not rely on `/tmp` scripts.

The harness must:

- live under a checked-in scripts/tests path;
- use generated synthetic credentials only;
- derive and guard the disposable DB in the child process command;
- clean browser profiles/cookies in `finally`;
- restore passwordless synthetic fixture state;
- run at 390px and one desktop viewport;
- assert no horizontal document overflow;
- assert campaign draft, ZIP, Solar-first product role/order, manager selection, readiness state, hidden scores, and activation disabled;
- use isolated synthetic visit fixtures if territory remains unloaded;
- test GPS denial plus manual address entry;
- dispatch offline/online events and prove the authenticated-user-scoped draft survives;
- submit/retry one visit request using one client request UUID and prove one database visit only;
- prove recording cannot start without explicit consent;
- prove recording can start only after consent;
- simulate media upload failure and prove the saved visit remains available;
- remove all synthetic visits/media/browser artifacts after the run.

Prefer the project’s installed browser/Chrome and existing dependencies. Do not add a large browser dependency unless necessary. If using Chrome DevTools Protocol directly, make the harness deterministic and document startup/readiness/cleanup.

E. Visit/media focused synthetic fixtures

Add focused isolated tests where needed for:

- offline draft persistence and restoration;
- manual address validation and payload generation;
- retry idempotency by `clientRequestId`;
- consent gating before recording;
- media upload failure after visit creation;
- no duplicate visit after an interrupted response.

Use synthetic fixtures only. Do not use Toledo homeowner data.

F. Full synthetic connector HTTP path

Complete a process-local HTTP acceptance path across Route Blitzer and MindVault while leaving the default connector disabled.

Prove:

- feature-off returns unavailable;
- feature-on is scoped only to the test process;
- Route Blitzer emits only authorized workspace/team/member campaign context;
- the Solar draft reports `territory_not_loaded`, explicit `unscored_neutral`, hidden scores, and neutral ordering honestly;
- MindVault normalizes and validates the emitted campaign fact;
- arbitrary browser-supplied workspace/team/member/source selectors are rejected;
- no write operation is exposed by the connector contract;
- no credentials/tokens are logged;
- connector feature-off state is restored after the test.

Use process-local synthetic HTTP servers only. Do not call a live service.

G. Owner release packet

Create a concise checked-in release packet, for example:

`/root/projects/route-blitzer/docs/field-sales-os/s35-toledo-solar-release-packet.md`

Separate these sections clearly:

1. Technical readiness
   - implementation status;
   - tests/build/typecheck results;
   - mobile/browser evidence;
   - connector evidence;
   - known unrelated failures.
2. Territory readiness
   - ZIP 43551 source decision;
   - verified/synthetic/not-loaded state;
   - provenance and licensing status;
   - exact remaining territory blocker.
3. Owner authorization
   - date/window confirmation;
   - privacy/security approval;
   - manager provisioning approval;
   - deployment approval;
   - connector enablement approval;
   - pilot activation approval.
4. Explicit no-go conditions.
5. Exact commands and fixture cleanup evidence.

Use a tool to compare the campaign window against the actual current date. Do not silently extend dates. If the window has passed or is too short for safe acceptance, mark owner date confirmation as blocked and keep activation blocked.

VERIFICATION ORDER

1. Read S34 and this prompt.
2. Re-check both worktrees and current diffs.
3. Validate the database URL and fixture scope.
4. Run focused typed-mode/release tests.
5. Verify territory source decision; do not invent territory.
6. Implement and run the checked-in browser harness.
7. Run visit/media isolated synthetic tests.
8. Run process-local connector HTTP acceptance.
9. Run:
   - `pnpm run typecheck`
   - `pnpm run build`
10. Run MindVault focused Go tests, focused vet, and server build from the correct server module directory.
11. Run MindVault UI typecheck/build if applicable.
12. Run `git diff --check` in both repositories.
13. Re-check the fixture after cleanup:
   - campaign remains non-active unless separately approved;
   - connector disabled;
   - no invitations;
   - no synthetic operational rows left unless explicitly documented;
   - no passwords/cookies/browser profiles remain.
14. Write/update the release packet with real command output only.
15. Report what passed, what is blocked, and whether the pilot is technically ready, territory-ready, and owner-authorized as three separate decisions.

FINISHING RULE

Do not stop at a plan or source inspection. Execute and verify the requested work. Do not fabricate browser output, territory data, connector responses, test results, or owner approval. If a real path is blocked, state the blocker and preserve the safe no-go state.
```
