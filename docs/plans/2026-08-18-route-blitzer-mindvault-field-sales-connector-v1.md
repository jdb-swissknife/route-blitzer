# Route Blitzer → MindVault Field Sales Connector v1

Date: 2026-08-18
Status: recommended architecture; implementation not started
Owners: Route Blitzer platform + MindVault platform

## Decision

Build a dedicated, server-to-server, read-only Field Sales Connector API in Route Blitzer.

MindVault should never log into Route Blitzer as a representative, reuse a browser session cookie, query the Route Blitzer database directly, or reuse the existing `/api/agent/*` API as the production connector.

Route Blitzer remains the operational system of record for:

- workspaces, teams, memberships, and rep eligibility;
- campaigns, territories, zones, neighborhoods, routes, and homes;
- visits, visit outcomes, callbacks, appointments, and handoffs;
- setter/closer attribution, deals, and job stages;
- recordings, media, transcripts, appointment notes, and operational execution.

MindVault consumes only normalized, source-linked facts and produces reporting, coaching, governed knowledge, and decision explanations. It does not recreate Route Blitzer’s route planner, map, home database, visit editor, campaign editor, or appointment workflow.

## Why the existing routes are not the connector

Route Blitzer currently has three relevant access patterns:

1. Browser session auth through the signed `rb_session` HttpOnly cookie.
2. Normal authenticated app routes under `/api`, scoped by the current workspace/team/membership.
3. An agent API under `/api/agent/*` protected by `AGENT_API_KEY`.

The agent API is intentionally not the production Field Sales Connector because:

- it uses one global API key rather than a tenant/team-scoped integration identity;
- some reads accept a `repName` query parameter, which is not an acceptable authorization boundary for MindVault;
- it contains write endpoints for suggestions, agent runs, and rep insights;
- it was designed for advisory coaching automation, not a versioned system-to-system data contract;
- it does not provide the full campaign, route, appointment, attribution, and freshness contract needed by Field Sales OS.

The connector must use server-owned identity mapping and endpoint authorization instead.

## Architecture

```text
MindVault Field Sales OS
        |
        | HTTPS, server-to-server, scoped integration credential
        v
Route Blitzer Field Sales Connector API
        |
        | Route Blitzer-owned queries, scoped by integration identity
        v
Route Blitzer canonical workspace/team/membership/data
```

The first production-capable version should use pull-based reads. MindVault requests a bounded snapshot or incremental page when a manager or rep needs current information, and a later separately reviewed sync worker may refresh normalized facts for reports.

Do not add a recurring worker as part of this design document or S31. The initial implementation can be tested with explicit, manager-triggered pulls and deterministic fixtures.

## Authentication and authorization

### Recommended first transport

Use a dedicated integration credential, separate from:

- rep or manager passwords;
- `rb_session` browser cookies;
- Clerk/session credentials;
- the existing `AGENT_API_KEY`;
- any Route Blitzer database credential.

The credential should identify one MindVault environment and one approved Route Blitzer workspace/team mapping. The Route Blitzer server must resolve the integration identity to its allowed workspace and team. The caller must not choose those values through query parameters or request JSON.

Minimum transport requirements:

- HTTPS only, with the approved production hostname and local isolated-test hostname allowlisted separately;
- `Authorization: Bearer <opaque integration credential>` or an equivalent signed request scheme;
- credential stored in an approved secret store and never in browser storage or MindVault database rows;
- constant-time credential verification;
- key rotation with overlapping old/new key support and a revocation path;
- request ID and timestamp headers for correlation and replay detection;
- secret redaction in Express/Pino logs, proxy logs, error responses, and test output;
- dedicated read-only scopes such as `field_sales.snapshot:read` and `field_sales.health:read`;
- no write scope in v1.

A later hardened deployment can move from scoped API keys to mTLS or HMAC-signed requests without changing the normalized response contract.

### Route Blitzer authorization rule

After authenticating the integration credential, Route Blitzer must derive:

- workspace ID;
- team ID;
- allowed membership IDs;
- allowed roles;
- source environment/version;
- permitted date window and maximum page size.

Those values must come from server-owned integration configuration. A request containing `workspaceId`, `teamId`, `teamMembershipId`, `repName`, `sourceUrl`, or equivalent browser-supplied authorization values must not expand scope.

The integration identity should be rejected if:

- it is disabled or expired;
- its workspace/team mapping is missing or ambiguous;
- it requests a different team;
- the requested member is not in the configured team;
- the requested time window exceeds the allowed limit;
- the request is malformed or replayed outside its timestamp window.

## Proposed API surface

Mount a new versioned namespace, for example:

```text
GET /api/integrations/mindvault/v1/capabilities
GET /api/integrations/mindvault/v1/health
GET /api/integrations/mindvault/v1/field-sales/snapshot
GET /api/integrations/mindvault/v1/field-sales/changes
```

All routes require the dedicated integration credential. All routes are read-only in v1.

### Capabilities

Returns the contract version, source version, enabled scopes, supported date range, and explicit limitations. It must not include credentials or operational records.

Example shape:

```json
{
  "contract_version": "route_blitzer_field_sales.v1",
  "source_system": "route_blitzer",
  "source_environment": "production",
  "workspace_ref": "server-owned-reference",
  "team_ref": "server-owned-reference",
  "scopes": ["field_sales.snapshot:read", "field_sales.health:read"],
  "supports": {
    "campaigns": true,
    "routes": true,
    "visits": true,
    "appointments": true,
    "setter_closer_attribution": true,
    "media_transfer": false,
    "transcript_transfer": false,
    "writes": false
  }
}
```

### Health

Returns connector health without exposing sensitive data:

```json
{
  "state": "healthy",
  "checked_at": "2026-08-18T00:00:00Z",
  "source_version": "reviewed-route-blitzer-version",
  "data_as_of": "2026-08-18T00:00:00Z",
  "last_change_cursor": "opaque-cursor",
  "detail": "read model available"
}
```

Health states should include at least `healthy`, `degraded`, `stale`, `disabled`, and `unauthorized`.

### Field-sales snapshot

`GET /field-sales/snapshot` accepts only bounded reporting parameters such as:

- `from`;
- `to`;
- opaque `cursor`;
- bounded `limit`.

It does not accept tenant, workspace, team, source version, identity, or source URL values as authorization inputs.

The response should contain normalized facts and references, not a copy of Route Blitzer operational tables:

```json
{
  "contract_version": "route_blitzer_field_sales.v1",
  "source_system": "route_blitzer",
  "source_version": "reviewed-route-blitzer-version",
  "generated_at": "2026-08-18T00:00:00Z",
  "data_as_of": "2026-08-18T00:00:00Z",
  "completeness": "complete",
  "next_cursor": "opaque-cursor-or-null",
  "members": [],
  "campaigns": [],
  "routes_summary": [],
  "visit_facts": [],
  "appointment_facts": [],
  "attribution_facts": [],
  "references": []
}
```

### Normalized facts

The v1 contract should support the Field Sales OS questions directly:

#### Team/member facts

- stable Route Blitzer member reference;
- server-mapped MindVault member reference, if mapping exists;
- role: leader, manager, or rep;
- active, paused, or deactivated status;
- team membership effective dates;
- rejection state when a mapping is missing or cross-tenant.

Do not use display name as the identity key.

#### Campaign facts

- campaign reference and authoritative deep link;
- status and reporting dates;
- approved product/offering references;
- target doors per rep day;
- selected member count and capacity facts;
- source completeness and observed timestamp.

Campaign creation, editing, activation, pausing, and completion remain Route Blitzer actions.

#### Route/field-day facts

For manager analytics, expose route and field-day summaries:

- route reference and deep link;
- rep/member reference;
- campaign and territory references;
- route date and status;
- planned stop count and completion summary;
- source freshness.

Do not copy the map, route geometry, home rows, address list, or route editor into MindVault. A rep’s operational route should open in Route Blitzer through an authoritative deep link.

#### Visit facts

Expose only fields required for normalized reporting and coaching metrics:

- visit reference and deep link;
- rep/member reference;
- neighborhood/territory reference;
- observed timestamp;
- normalized outcome;
- callback/next-action timestamp where permitted;
- appointment reference where present;
- approved product disposition, preserving unknown/not-captured as unavailable;
- source state and correction revision.

Do not transfer recording files, transcripts, media, appointment notes, homeowner contact details, or full home records in v1.

#### Appointment and handoff facts

Expose:

- appointment reference and deep link;
- originating visit reference;
- setter member reference;
- closer member reference and acceptance state;
- scheduled/rescheduled/completed/no-show/lost/closed-won state;
- handoff completeness;
- closed-won value when source-authoritative;
- correction/replay lineage;
- source observation timestamp.

This is the core field-sales value: manager visibility into setter production, closer follow-through, handoff leakage, and attributed outcomes without copying the operational appointment system.

#### Deal/job-stage facts

Expose only normalized lifecycle facts needed for downstream readiness reporting:

- source deal/job-stage reference;
- appointment reference;
- owner/closer reference;
- stage and transition timestamps;
- source state;
- authoritative deep link.

Do not import job documents, customer notes, recordings, or installation workflow details in v1.

## MindVault-side adapter

MindVault should replace the current hardcoded `UnavailableSourceClient` only in a separately reviewed implementation phase with a client that:

1. obtains its credential from the server environment/secret store;
2. never accepts a browser-supplied Route Blitzer URL, workspace, team, member, or source version;
3. sends bounded `from`, `to`, cursor, and request ID values;
4. validates the response contract before normalization;
5. rejects source-system, contract-version, workspace, team, and member mismatches;
6. records only normalized source-linked facts and correction lineage;
7. stores connector health, freshness, cursor, last-successful-read, and failure state;
8. treats missing, stale, rejected, pending, and unavailable facts as distinct states;
9. never converts unavailable into zero;
10. preserves setter/closer attribution;
11. builds deep links from server-owned source configuration;
12. fails closed on any authorization or tenant mismatch.

The current `routeblitzeradapter.Adapter` and `SourceClient` interface are a reasonable seam for this client. The production implementation should be a new `RouteBlitzerFieldSalesClient`, not a browser-token adapter and not a direct database client.

## Field-sales operating workflow

### Manager Command

MindVault can show:

- funnel and revenue facts;
- rep activity and conversion;
- campaign pace and capacity;
- territory/neighborhood opportunity summaries;
- setter-to-closer handoff leakage;
- source health and freshness;
- links back to Route Blitzer for operational action.

A manager who needs to reassign a route, edit a campaign, inspect a home, open a recording, or change an appointment is sent to Route Blitzer.

### Rep experience

MindVault can show:

- personal verified scoreboard;
- field-day summary and next action;
- appointment/handoff status relevant to the rep;
- coaching and governed playbook context;
- a clear `Open route in Route Blitzer` or `Open appointment in Route Blitzer` action.

It should not become a second route editor or duplicate the map/home workflow.

### Chief of Staff

The Chief of Staff can reason over normalized facts only when:

- source health is healthy or the limitation is explicitly disclosed;
- the reporting window and data completeness are known;
- all claims carry source references and correction state;
- unsupported product interest remains unavailable;
- options remain advisory and owner approval is required;
- no option directly executes a Route Blitzer action in v1.

## Freshness and delivery model

### Phase 1: explicit pull

- manager-triggered or test-triggered pull;
- bounded snapshot/changes endpoint;
- no recurring worker;
- freshness shown in the UI;
- failed pull produces unavailable/degraded state.

### Phase 2: controlled incremental refresh

After the API contract and acceptance fixtures pass, add a separately reviewed refresh process:

- cursor-based incremental reads;
- idempotent source observation keys;
- retry with backoff and bounded concurrency;
- last-successful-read and stale thresholds;
- pause/kill switch;
- correction replay and stale correction rejection;
- metrics and audit events without secret values.

### Phase 3: optional signed events

Only if pull latency is insufficient, add signed Route Blitzer events for:

- visit outcome changed;
- appointment created/rescheduled/completed;
- closer handoff changed;
- closed-won attribution changed;
- membership status changed.

Events must be replayable, idempotent, ordered by source revision, and backed by periodic pull reconciliation. Webhooks must not be the only source of truth.

## Failure and safety behavior

| Condition | MindVault behavior |
|---|---|
| Credential missing/invalid | `unauthorized`; no data and no fixture fallback |
| Workspace/team mapping missing | `rejected_tenant`; no data |
| Member mapping missing | preserve source fact as rejected/unmapped; do not assign it to another person |
| Route Blitzer unavailable | `unavailable_source`; no options or impact calculation |
| Snapshot stale | show stale label; do not aggregate into current recommendations |
| Partial page/cursor failure | preserve last-known data with stale/freshness disclosure; never present as complete |
| Correction received | replace the source observation by stable key; preserve revision lineage |
| Duplicate delivery | idempotent no-op |
| Cross-tenant response | reject entire response and alert without copying rows |
| MindVault unavailable | Route Blitzer continues operating normally |
| MindVault recommendation approved | record owner disposition only; no Route Blitzer mutation in v1 |

## Acceptance criteria

Before activating the connector, test in a newly verified disposable environment with synthetic identities and records:

- scoped integration credential accepts only the configured workspace/team;
- invalid, expired, rotated, and revoked credentials fail closed;
- browser-supplied tenant/team/member/source values cannot expand access;
- owner/leader, manager, and rep mappings are correct;
- paused/deactivated membership behavior is correct;
- campaign, route summary, visit, appointment, handoff, deal, and job-stage facts normalize correctly;
- setter attribution survives through closer assignment and closed-won state;
- duplicate delivery is idempotent;
- corrections replace rather than double-count;
- stale corrections are rejected;
- missing product interest remains unavailable rather than zero;
- source links are server-built and authoritative;
- media, recordings, transcripts, maps, home rows, and appointment notes are not returned;
- timeout, malformed response, partial page, stale source, and cross-tenant response all fail closed;
- health and freshness are visible;
- no v1 endpoint performs a Route Blitzer write;
- Route Blitzer continues to pass its typecheck/build and focused API tests;
- MindVault adapter, handler, auth, tenant, and decision tests pass;
- the connector can be disabled without deploying a replacement binary.

## Implementation order

1. Approve this contract and the data/privacy boundary.
2. Add a dedicated Route Blitzer integration-auth configuration model and read-only middleware.
3. Add capabilities and health endpoints.
4. Add the bounded snapshot endpoint using server-owned workspace/team scope.
5. Add response contract tests and tenant/membership failure-injection tests in Route Blitzer.
6. Implement the MindVault `RouteBlitzerFieldSalesClient` behind an explicit feature flag, defaulting to unavailable.
7. Add synthetic disposable integration fixtures and rollback/cleanup verification.
8. Run isolated acceptance and browser QA.
9. Perform a separate security/privacy review.
10. Only then authorize connector activation for one named workspace/team.

## Explicit non-goals

- no rep browser-token forwarding;
- no direct cross-repository database access;
- no operational table/media/map/home/visit copy into MindVault;
- no MindVault route editor or campaign editor;
- no automatic campaign, territory, staffing, assignment, appointment, or content mutation;
- no production activation in the design phase;
- no reuse of the existing global agent API key as the production connector credential;
- no assumption that a fixture or test database represents live Route Blitzer data.
