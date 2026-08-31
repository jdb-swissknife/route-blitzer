# S33 Toledo solar pilot build implementation report

Date: 2026-08-18
Status: disposable manager-only draft implemented and verified; not activated, deployed, or ready for field launch

## Outcome

`Toledo Solar Blitz` now exists idempotently in the local disposable database `route_blitzer_blitz_test` as campaign `137` in workspace `s33-toledo-solar-pilot` and team `s33-toledo-solar-managers`.

The fixture is deliberately fail-safe:

- status: `draft`;
- pilot mode: enabled;
- window: 2026-08-17 through 2026-08-24;
- timezone: `America/New_York`;
- region reference: ZIP 43551, Ohio;
- primary product: Solar, targeting role, weight 100;
- secondary product: HVAC, offer-only role, weight 0;
- qualification: detached residential;
- score visibility: hidden;
- route ordering: neutral;
- territory state: `territory_not_loaded`;
- matched neighborhoods: 0;
- targets, routes, and visits: 0;
- active campaign pointer: null;
- representatives and invitations: 0.

No Toledo neighborhood, address, homeowner, score, appointment, visit, sale, or route was invented.

## Manager fixture

The disposable team has two active manager memberships:

- an explicitly synthetic `Erica-visible Manager (synthetic)` identity;
- John Bird using the owner-supplied local fixture username `jb@trustmvs`.

The Route Blitzer schema has no separate email field, so `jb@trustmvs` is a test username, not an invitation destination. John received no password or invitation. During headless acceptance, the synthetic Erica-visible account received an ephemeral random password; it was removed immediately afterward and restored to `password_hash = null`, `must_reset = true`.

## Route Blitzer implementation

### Campaign and readiness

- Added manager-supplied market city/state and pilot-mode metadata to campaign writes.
- Made same-workspace campaign creation idempotent by stable workspace-scoped slug.
- Added explicit territory source states: `territory_not_loaded`, `synthetic`, and `verified`.
- Excluded unverified neighborhood matches from pilot territory readiness.
- Added a pilot-mode activation blocker.
- Added hidden-score and neutral-order settings for solar-first campaigns.
- Added a visibly exact `territory-not-loaded` UI state.
- Added a guarded idempotent S33 fixture script at `artifacts/api-server/src/scripts/s33-toledo-solar-pilot.ts`.

### Territory and routes

- Hidden-score campaigns return null scores and no score tier/breakdown to territory and route consumers.
- Route candidate ordering can run without score preference and uses deterministic neutral/distance ordering.
- Route map coloring handles unavailable scores without implying priority.

### Mobile field workflow

- Added server/database visit idempotency through a client-generated UUID.
- Added a partial unique index for `home_visits.client_request_id`.
- Added authenticated-user-and-neighborhood-scoped local draft persistence.
- Added explicit offline state messaging; drafts remain local and reuse the retry key after reconnect.
- Kept manual street address editable and required independently of GPS.
- Put solar/campaign-targeting products before secondary products.
- Collapsed legacy HVAC details into an optional secondary section.
- Added explicit recording-permission confirmation before starting audio in first and return visits.
- Updated photo categories to property context, roof, tree/shade, meter/electrical panel, and other.
- Preserved the visit even when media upload or analysis fails.
- Fixed global mobile navigation overflow found by real 390px browser acceptance.

## MindVault read-only selection seam

Route Blitzer campaign snapshot facts now include authorized, source-linked campaign context:

- stable campaign reference and name;
- status and reporting window;
- product roles and weights;
- territory references;
- market and readiness state;
- score visibility and route ordering;
- selected-member count;
- authoritative Route Blitzer source link.

Only campaigns containing an authorized selected member are emitted. Browser-controlled campaign, workspace, team, member, source, and source-URL selectors remain rejected as authorization scope.

MindVault now normalizes typed campaign contexts and rejects malformed, duplicate, or unauthorized contexts. Its UI model can select only from the campaign objects already returned by the authorized server response. This is a read/filter context only; no Route Blitzer write capability was added.

The live connector remains disabled and was not exercised against live data.

## Database work

Allowed target used:

- host: `127.0.0.1`;
- database: `route_blitzer_blitz_test`.

Applied only there:

- `scripts/migrations/2026-08-18-visit-client-request-id.sql`.

Verified the new column and partial unique index. The Toledo fixture was run repeatedly and returned the same workspace `28`, team `61`, and campaign `137`; subsequent runs returned `idempotent: true`.

One browser-server attempt inherited localhost database `mindvault` rather than the guarded URL. It was stopped immediately. The captured startup log proves its first database statement was a failed `SELECT` against missing `workspaces`; the transaction/backfill was skipped, login returned 401, and no write occurred. The successful browser server was then started with an inline derived-and-validated `route_blitzer_blitz_test` URL.

## Verification

Passed:

- `pnpm run typecheck`;
- `pnpm run build` including API, sales UI, and PWA/service-worker generation;
- focused Route Blitzer suites: 19 tests, 0 failures;
- campaign idempotency;
- solar-first fail-safe readiness;
- neutral hidden-score route ordering;
- retry-safe visit creation;
- team/rep/campaign scope enforcement;
- MindVault connector auth and browser-selector rejection;
- MindVault authorized campaign-selection test: 1 passed;
- MindVault UI `npx tsc --noEmit`;
- MindVault UI `NODE_ENV=production npm run build`: 32 static pages exported;
- focused MindVault Go tests;
- focused MindVault `go vet`;
- `go build ./cmd/server`.

Headless Chrome acceptance at a 390px viewport passed with a synthetic manager:

- manager authentication;
- draft campaign list visibility;
- Toledo editor load;
- America/New_York and planned dates;
- ZIP 43551;
- Solar and HVAC roles;
- both manager fixture identities;
- exact `territory-not-loaded` readiness;
- scores-hidden messaging;
- disabled activation;
- no horizontal document overflow.

The broader Route Blitzer API glob is not green for unrelated pre-existing reasons: missing `callback-cron`, old coaching tests with incompatible schema/auth assumptions, and a legacy invite expectation. S33-focused suites pass.

`go test ./...` at the MindVault server root is also blocked by two pre-existing root utility files that both declare `main` (`clear_tasks.go` and `reset_pass.go`). All relevant package tests pass.

## Remaining launch blockers

The campaign is not ready for field activation:

1. ZIP 43551 has no verified or explicitly approved disposable territory rows.
2. Solar has no approved score model; the next slice must define an explicit owner-approved unscored/manual targeting mode rather than weakening readiness implicitly.
3. Pilot mode has no owner-approved release transition yet.
4. No representative has been invited or assigned.
5. Offline-event, GPS-denial/manual-address, and media-failure behavior should receive a repeatable browser acceptance harness; S33 verified the implementation seams and campaign mobile flow, but did not fabricate a rep/territory flow without territory.
6. The MindVault campaign seam is typed and server-scoped but the connector remains disabled; no live Erica choice is shown.

## Safety confirmation

S33 did not perform production or canonical writes, deployment, connector activation, representative invitation, real homeowner processing, production credential creation, commit, push, reset, rebase, stash, or history rewrite. Route Blitzer remains the operational system of record; MindVault remains read-only.