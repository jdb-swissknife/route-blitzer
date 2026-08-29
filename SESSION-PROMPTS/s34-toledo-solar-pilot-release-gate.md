# New Session Prompt — S34 Toledo Solar Pilot Release Gate and Unscored Field Acceptance

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Continue work in both repositories:

- `/root/projects/route-blitzer`
- `/root/business/mindvault-platform`

Complete the smallest remaining implementations required to make the Toledo Solar Blitz technically ready for an owner-approved manager-only field pilot, while preserving Route Blitzer as the operational system of record and MindVault as a server-authorized read-only view context.

S34 is a release-gate session, not blanket production authorization. Do not deploy, activate the campaign, enable the live connector, invite representatives, or write production/canonical data unless the owner gives a separate explicit in-session approval after reviewing the release evidence. Never infer approval from this prompt.

READ FIRST

1. `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
2. `/root/projects/route-blitzer/docs/field-sales-os/s33-implementation-report.md`
3. `/root/projects/route-blitzer/SESSION-PROMPTS/s33-route-blitzer-toledo-solar-pilot-build.md`
4. `/root/projects/route-blitzer/docs/field-sales-os/s32-implementation-report.md`
5. `/root/projects/route-blitzer/docs/plans/2026-08-16-toledo-solar-blitz-readiness.md`
6. `/root/projects/route-blitzer/docs/plans/2026-08-16-toledo-solar-product-override-and-map-roadmap.md`
7. `/root/projects/route-blitzer/docs/plans/2026-08-18-route-blitzer-mindvault-field-sales-connector-v1.md`

Then inspect both worktrees, manifests, active branches, latest commits, current diffs, relevant schemas, migrations, campaign/readiness logic, territory provenance, route ordering, mobile visit flow, connector contract, and tests. Preserve all unrelated modified and untracked work. Do not reset, clean, stash, discard, rebase, amend, commit, or push.

AUTHORITATIVE CURRENT STATE

The disposable fixture exists only in local database `route_blitzer_blitz_test`:

- workspace slug: `s33-toledo-solar-pilot`;
- team slug: `s33-toledo-solar-managers`;
- campaign: `Toledo Solar Blitz`;
- campaign ID observed in S33: `137`—look it up by workspace/team/slug rather than hardcoding it;
- status: draft;
- pilot mode: true;
- dates: 2026-08-17 through 2026-08-24;
- timezone: America/New_York;
- ZIP reference: 43551, Ohio;
- Solar: targeting, weight 100;
- HVAC: offer-only, weight 0;
- qualification: detached residential;
- scores: hidden;
- route ordering: neutral;
- territory: `territory_not_loaded`;
- neighborhoods, targets, routes, visits, reps, and invites: zero;
- managers: explicitly synthetic Erica-visible manager plus John Bird fixture username `jb@trustmvs`;
- live connector flag: disabled/unset.

S33 passed focused tests, Route Blitzer typecheck/build, MindVault package tests/vet/build, MindVault production UI build, idempotent fixture verification, and a real 390px headless browser manager flow. Do not repeat S33 wholesale; use its report as evidence and rerun only the gates affected by S34.

NON-NEGOTIABLE PRODUCT BOUNDARY

- Route Blitzer exclusively owns campaign editing, territory import/assignment, routes, homes, visits, appointments, media, and operational field records.
- MindVault may display and select only campaign contexts already authorized and returned by the server.
- MindVault has no Route Blitzer write scope.
- Browser input may not override workspace, team, member, source, source URL/version, or arbitrary campaign authorization.
- Unavailable, stale, incomplete, synthetic, and not-connected states must remain visible.
- The connector remains disabled by default and after the session.

DATABASE SAFETY

Use database-backed commands only against:

- host: localhost, 127.0.0.1, or ::1;
- database: exactly `route_blitzer_blitz_test`.

Derive and validate the URL inside every foreground and background command. Do not rely on shell persistence. Never print credentials or a full connection string.

Important S33 lesson: one background server inherited localhost database `mindvault` when the safe URL was not derived inside the background command. Its first statement was a failed read and no write occurred, but S34 must prevent recurrence. Before accepting any local server, inspect the actual child process database target without printing credentials, or expose a safe startup assertion in the test harness.

Do not substitute another database if the disposable database is unavailable.

BUILD SCOPE

A. Explicit unscored solar targeting mode

The current draft correctly hides scores and uses neutral ordering, but activation readiness also reports that no approved targeting product exists because Solar has no approved score model. Do not solve this by fabricating or approving a score.

Implement an explicit, typed unscored/manual targeting mode for campaigns where all of the following are true:

- primary product is Solar;
- score visibility is hidden;
- route ordering is neutral or explicitly manager-defined;
- territory provenance is verified or clearly synthetic disposable data;
- the manager has deliberately selected unscored/manual targeting;
- no score, tier, color, score breakdown, or score-derived ordering is returned anywhere.

Requirements:

- distinguish `scored` from `unscored_neutral` or an equally explicit typed value;
- persist the value in campaign settings or the smallest appropriate schema surface;
- do not silently infer it only from product name;
- expose it in campaign detail, preview/readiness, territory, routes, and the read-only MindVault campaign fact;
- readiness may treat Solar as operationally targetable in explicit unscored mode, but only territory and pilot-release blockers should remain;
- existing scored HVAC behavior must remain unchanged;
- old campaigns must preserve compatibility;
- add focused tests proving no score values leak through API or UI models.

B. Pilot release transition

Add the smallest manager-only, server-enforced release transition needed to move an approved pilot from protected draft/pilot mode toward readiness. Do not activate the S33 fixture during implementation.

The transition must:

- require the campaign to be in the authenticated workspace/team;
- require explicit unscored/scored targeting mode;
- require verified or explicitly synthetic disposable territory;
- require hidden scores and neutral/manager-defined ordering for unscored Solar;
- require an explicit typed acknowledgement payload and record actor/time/reason in an auditable field/event;
- reject representatives, paused/deactivated members, cross-workspace IDs, missing territory, stale dates, and browser-supplied scope overrides;
- not create routes, visits, appointments, invitations, or connector configuration;
- leave activation as a separate deliberate owner action.

If the existing status machine already has a better release/readiness transition, extend it rather than creating a parallel authority.

C. Approved territory ingestion gate

Do not invent ZIP 43551 neighborhoods or addresses.

First determine whether an approved territory source and licensing/provenance rules are already documented or available locally. If not, keep `territory-not-loaded`, document the exact source decision needed, and do not proceed to activation readiness.

If an approved source is available:

- ingest only into `route_blitzer_blitz_test` first;
- preserve source name/version, import time, source record reference, verified-vs-synthetic state, and disposable marker;
- validate ZIP/state/country and reject Atlanta or cross-market rows;
- do not import homeowner/contact information;
- do not calculate solar scores;
- make ingestion idempotent and rollback-testable;
- use clearly synthetic names only if the source itself is an explicitly synthetic test fixture;
- add cross-workspace and provenance tests.

A ZIP reference alone is not loaded territory. Do not relabel the current fixture as verified.

D. Repeatable mobile/PWA acceptance harness

Promote the successful S33 headless approach into a safe, repeatable acceptance harness rather than relying on an ephemeral `/tmp` script.

The harness must:

- derive and guard the disposable database inside the server process command;
- use a generated synthetic password only for the synthetic manager/rep under test;
- restore passwordless fixture state and remove browser profiles/cookies in `finally` cleanup;
- run at 390px and at one desktop viewport;
- prove no horizontal document overflow;
- prove campaign draft, ZIP, product order/roles, managers, readiness, hidden scores, and disabled activation;
- when explicitly synthetic disposable territory and a synthetic rep exist, test GPS denial plus manual address entry;
- dispatch offline/online events and prove the authenticated-user-scoped local draft survives;
- interrupt/retry one visit request and prove only one database visit exists for the client request UUID;
- prove recording cannot start before consent;
- prove media failure does not remove the saved visit;
- clean all synthetic visits/media after the test.

Do not create a broad offline sync engine. If territory remains unloaded, test the visit component/model with isolated synthetic fixtures rather than inventing Toledo doors.

E. Full synthetic connector HTTP path

Keep the default connector disabled. Add or complete a fully synthetic, process-local HTTP acceptance test that temporarily enables the connector only for the test process and proves:

- Route Blitzer emits only authorized campaigns for the server-owned workspace/team/member mapping;
- the Toledo draft reports not-loaded/unscored/pilot readiness honestly;
- MindVault normalizes the campaign context and can select only an emitted campaign reference;
- arbitrary browser campaign/workspace/team/member/source selectors are rejected;
- no endpoint or model offers a write action;
- feature-off behavior returns unavailable after the test;
- no credentials or tokens are logged.

Do not connect to a live Route Blitzer or MindVault deployment.

F. Owner release packet

Produce a concise release packet that separates:

1. technically complete;
2. blocked on approved territory source;
3. blocked on owner date/window confirmation;
4. blocked on privacy/security approval;
5. blocked on supported Erica/John production manager provisioning;
6. blocked on explicit deployment/connector/pilot activation approval.

Because the planned window ends 2026-08-24, compare it to the actual current date using a tool. If the window has passed or is too short for safe acceptance, do not silently extend it; request owner confirmation and keep activation blocked.

IDENTITY AND INVITATION SAFETY

- Do not use a real Erica identity, email, password, code, cookie, or production member ID in fixtures.
- John’s S33 fixture username is owner-supplied but remains test-only; do not create a password or invitation for John.
- Use generated synthetic IDs and credentials for acceptance.
- Do not send or create representative invitations.
- Workspace/team authorization must come from memberships and server context, never name/email matching.

VERIFICATION ORDER

1. Read the files listed above and inspect both dirty worktrees.
2. Revalidate the disposable database and current fixture state.
3. Add focused pure tests for unscored mode and release transition.
4. Apply any migration only to `route_blitzer_blitz_test`.
5. Run database-backed campaign, territory, route, visit-idempotency, membership, and cross-workspace tests.
6. Run the repeatable 390px/desktop browser harness with cleanup.
7. Run the process-local synthetic connector HTTP test and restore feature-off state.
8. Run Route Blitzer:
   - `pnpm run typecheck`
   - `pnpm run build`
9. Run MindVault focused Go tests, focused `go vet`, and `go build ./cmd/server`.
10. Run MindVault UI:
   - `npx tsc --noEmit`
   - `NODE_ENV=production npm run build`
11. Run `git diff --check` in both repositories.
12. Re-run the guarded fixture and prove it is still draft, idempotent, passwordless, invite-free, and has no operational rows unless explicitly synthetic test rows are cleaned up.

KNOWN UNRELATED FAILURES

Do not expand S34 to repair these unless an S34 change directly causes them:

- Route Blitzer broad API glob includes pre-existing failures from missing `callback-cron`, old coaching schema/auth assumptions, and a legacy invite expectation.
- MindVault `go test ./...` at the server root is blocked by pre-existing `clear_tasks.go` and `reset_pass.go` files that both declare `main`.

Use focused suites and report the broad baseline honestly.

STOP CONDITIONS

Stop without guessing if:

- no approved ZIP 43551 territory source exists;
- territory licensing/provenance is unclear;
- the only path requires invented neighborhoods, addresses, scores, homes, sales, or appointments;
- a background process cannot prove it targets `route_blitzer_blitz_test`;
- owner approval is required for dates, deployment, identity provisioning, connector activation, invitations, or activation;
- unscored mode would leak old Atlanta/HVAC scores;
- cross-workspace/team/member isolation fails;
- the MindVault selector would accept an arbitrary browser campaign reference;
- the work would create a second operational authority.

DO NOT IMPLEMENT

- production deployment without separate explicit approval;
- production/canonical writes without separate explicit approval;
- live connector activation;
- representative invitations;
- fake Toledo territory or solar scores;
- automatic route optimization;
- automatic recording;
- MindVault writes to Route Blitzer;
- realtime sync;
- autonomous campaign release or activation;
- broad CRM, analytics, or offline-sync redesign.

DEFINITION OF DONE

S34 is complete when:

- unscored Solar targeting is explicit, typed, non-score-bearing, and tested;
- the protected pilot-release transition is manager-only, auditable, and blocked without territory;
- approved territory is either safely ingested with provenance in the disposable database or the exact source blocker remains visible;
- mobile/offline/manual-address/retry/consent/media behavior has a repeatable synthetic browser harness;
- the full connector HTTP path passes synthetically while default feature-off state remains intact;
- typechecks, focused tests, production builds, vet/build, and whitespace checks pass;
- the Toledo fixture remains draft and unactivated unless the owner separately authorizes release;
- the final report clearly states whether the pilot is technically ready, territory-ready, and owner-approved as three separate facts.

FINAL RESPONSE

Lead with the actual gate result, not a plan. Report:

- files changed;
- database target and migration result without credentials;
- unscored-mode behavior;
- territory provenance/result;
- release-transition result;
- manager/rep/cross-workspace authorization;
- browser/mobile/offline acceptance results;
- connector HTTP acceptance and final disabled state;
- exact test/build results;
- remaining owner/source/privacy/deployment blockers;
- confirmation that no unapproved production write, deployment, connector activation, invitation, campaign activation, commit, or push occurred.
```
