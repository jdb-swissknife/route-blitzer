# S32 Route Blitzer field-sales connector implementation report

Date: 2026-08-18
Status: implemented behind a disabled feature flag; not production-ready and not deployed

## Delivered

Route Blitzer now exposes a dedicated server-to-server connector surface at:

- `GET /api/integrations/mindvault/v1/capabilities`
- `GET /api/integrations/mindvault/v1/health`
- `GET /api/integrations/mindvault/v1/field-sales/snapshot`

The routes use a separate bearer credential configuration and the fixed scopes:

- `field_sales.snapshot:read`
- `field_sales.health:read`

They do not reuse Route Blitzer browser sessions, rep/manager sessions, or the existing agent API key. Workspace, team, and member scope comes only from the server-owned integration record. Browser query selectors for tenant, team, member, source, URL, and version are rejected.

The snapshot is read-only and emits versioned, source-linked normalized facts for members, campaigns, routes, visits, appointments, setter/closer attribution, deals, and job stages. It explicitly excludes media, recordings, transcripts, maps, homes, homeowner contact data, appointment notes, credentials, and writes. All source links are built from the server-owned HTTPS source base URL and relative paths.

MindVault now has a real HTTP `RouteBlitzerFieldSalesClient` behind:

`MINDVAULT_ROUTE_BLITZER_CONNECTOR_ENABLED`

When the flag is false (the default), configuration is incomplete, or scope is missing, the adapter is `UnavailableSourceClient`. The client bounds response size and timeout, verifies contract/source version/workspace/team/member scope, preserves setter/closer attribution, and fails closed for non-2xx, malformed, incomplete, stale mapping, or cross-tenant responses.

## Files

Route Blitzer:

- `artifacts/api-server/src/lib/mindvault-connector.ts`
- `artifacts/api-server/src/middlewares/mindvault-integration-auth.ts`
- `artifacts/api-server/src/routes/mindvault-integration.ts`
- `artifacts/api-server/src/routes/index.ts`
- `artifacts/api-server/tests/mindvault-integration-auth.test.ts`
- `artifacts/api-server/tests/mindvault-integration-contract.test.ts`
- `.env.example`
- `docs/field-sales-os/s32-connector-contract-allowlist.json`
- `docs/field-sales-os/s32-erica-pilot-config.md`

MindVault:

- `server/internal/routeblitzeradapter/adapter.go`
- `server/internal/routeblitzeradapter/client_test.go`
- `server/internal/handler/sales_route_blitzer_adapter.go`
- `server/.env.example`

## Verification

Passed:

- Route Blitzer `pnpm run typecheck`
- Route Blitzer `pnpm run build`
- Route Blitzer focused auth/contract tests: 10 passed, 0 failed
- MindVault focused Go tests for adapter, handler, middleware, and decision packages
- MindVault focused `go vet`
- MindVault `go build ./cmd/server`
- MindVault UI `npx tsc --noEmit`
- MindVault UI `NODE_ENV=production npm run build` — 32 static pages exported
- `git diff --check` for both repositories

The first MindVault UI `npm run build` inherited the shell's development environment and failed during static prerendering with the pre-existing root-provider `useContext` issue. The canonical production invocation with `NODE_ENV=production` passed. Existing hook-dependency and static-export rewrite warnings remain.

The broad Route Blitzer API package test command was not a valid isolated connector result: its glob also ran the pre-existing database-backed suites. The new connector auth suite passed, while unrelated suites failed/cancelled because the local database has no `workspaces`/Field Sales tables and an existing callback-cron module is absent. No database was modified.

## Explicit non-results / stop conditions

- No production deployment occurred.
- The connector flag remains disabled.
- No connector credential was generated, requested, printed, or committed.
- No production token, cookie, password, JWT, or database URL was read or stored.
- No migration was generated or applied.
- No non-disposable database was used for writes.
- No authenticated live Route Blitzer ↔ MindVault request was made.
- No rep was added and no Erica pilot was activated.
- No write scope or browser-mediated path was added.

## Recommendation

Keep the feature flag off. The next bounded step is to provision a disposable schema-complete synthetic database, apply the existing Route Blitzer schema only there, run database-backed endpoint tests for capabilities/health/snapshot, and exercise the full authenticated HTTP path with synthetic workspace/team/member IDs. Only after those tests, a privacy review, and the Erica-specific one-workspace/one-team mapping review pass should the owner enable the flag for an Erica-only pilot. Stop after the pilot for owner feedback; do not broaden to reps or production rollout automatically.
