# Route Blitzer Field Sales Connector Contract v1 — frozen S50 contract

Status: frozen for producer/consumer acceptance on 2026-08-24
Contract version: `route_blitzer_field_sales.v1`
Source system: `route_blitzer`

Machine-enforced definitions:

- producer schema: `artifacts/api-server/src/lib/mindvault-connector-contract.ts`;
- shared producer fixture consumed directly by MindVault tests: `docs/field-sales-os/route-blitzer-field-sales-v1.golden.json`;
- Route Blitzer golden test: `artifacts/api-server/tests/mindvault-integration-golden.test.ts`;
- MindVault decoder test: `server/internal/routeblitzeradapter/client_test.go`.

## Canonical top-level fields

The exact campaign collection field is `campaign_facts`. `campaigns` is not accepted.

The snapshot fields are:

- `contract_version`;
- `source_system`;
- `source_environment`;
- `source_version`;
- `workspace_ref`;
- `team_ref`;
- `generated_at`;
- `data_as_of`;
- `requested_window`;
- `completeness`;
- `next_cursor`;
- `continuation`;
- `members`;
- `campaign_facts`;
- `routes_summary`;
- `visit_facts`;
- `appointment_facts`;
- `attribution_facts`;
- `deal_facts`;
- `job_stage_facts`;
- `authoritative_report`;
- `excluded_fields`.

Unknown fields fail the MindVault decoder.

## Identity rules

All operational identities are typed, prefixed strings:

- `workspace:<integer>`;
- `team:<integer>`;
- `membership:<integer>`;
- `user:<integer>`;
- `campaign:<integer>`;
- `route:<integer>`;
- `visit:<integer>`;
- `appointment:<integer>`;
- `deal:<integer>`;
- `job-stage:<integer>`;
- `neighborhood:<integer>`;
- `report:<server-owned-scope>`.

The canonical member identity used by campaign, route, visit, appointment, attribution, and job-stage facts is the Route Blitzer team-membership reference. A user reference may appear only as explicit member metadata; it is never accepted as the authorization or aggregation identity.

For every fact, its typed fact reference must exactly equal `authoritative_source.source_record_id`. A bare numeric source record ID is invalid. Display names and email addresses are never identity or authorization keys.

## Nullability

Nullable lifecycle values are serialized explicitly as JSON `null`, including:

- member `effective_to`;
- route campaign/member/territory references where unavailable;
- visit callback and appointment references;
- appointment originating visit, closer, scheduled, completed, closed-won value, and deal references;
- deal `closed_at`;
- job-stage scheduled/completed/outcome;
- campaign target, planned work, and capacity values where the source does not establish them.

Unavailable does not become zero. A zero is valid only for a supported complete count or a source-authoritative numeric value.

## Source and handoff states

Wire source states are:

- `source_observed`;
- `pending`;
- `stale`;
- `rejected`;
- `unmapped`.

MindVault promotion to `verified` is governed by `route_blitzer_fact_verification.s50.v1`; authenticated transport alone is insufficient. Wire `pending`, `stale`, `rejected`, and `unmapped` states are preserved as non-ready/rejected states and are never promoted merely because the snapshot transport is authenticated and complete.

Handoff acceptance states are:

- `unassigned`;
- `assigned_unconfirmed`;
- `pending`;
- `accepted`;
- `declined`.

Handoff preparation states are:

- `unavailable`;
- `pending`;
- `incomplete`;
- `complete`.

Route Blitzer stores explicit handoff states in nullable appointment fields. For legacy rows, the connector may report `unassigned` when no closer exists, `assigned_unconfirmed` when a closer exists without an explicit acceptance record, and `unavailable` for preparation. It must not infer `accepted` or `complete` from assignment or authentication.

## Correction and replay semantics

Every fact carries:

```json
{
  "correction": {
    "identity": "<typed-fact-ref>:revision:<positive-revision>",
    "revision": 1,
    "status": "original",
    "observed_at": "RFC3339 timestamp"
  }
}
```

Revision is a positive integer; revision zero is invalid. Visit revision count is derived from append-only `visit_revisions`. Mutable current-row facts use a monotonic revision derived from the source update watermark, with appointment/attribution revisions also including assignment-event lineage. `original` and `corrected` describe source lineage and are not inferred merely from whether the positive revision happens to equal one. The exact identity is always `<fact-ref>:revision:<revision>`.

For a stable `source_system + source_record_id + metric_key`:

- exact same-revision replay is an idempotent duplicate;
- a higher revision replaces the accepted current observation and preserves correction disclosure;
- a lower revision, or a conflicting same revision, is rejected as stale;
- no replay is double-counted.

## Completeness and pagination

Completeness is exactly `complete` or `partial`.

The v1 endpoint has no cursor/changes implementation. Therefore:

- `next_cursor` is `null`;
- `continuation.supported` is `false`;
- a non-truncated response has `completeness=complete` and an empty `truncated_collections` array;
- if any bounded collection exceeds the requested limit, the response has `completeness=partial` and names every detected collection in `truncated_collections`;
- MindVault rejects partial or cursor-incomplete snapshots and produces no ready recommendation;
- the server never calls a first bounded page complete.

The accepted request window is bounded to 31 days and limit to 500. MindVault requests one current window plus an equal-length comparison window, each at most 15 days. The current analysis window is inclusive at both ends. The adjacent comparison window includes its lower bound and excludes the current window's lower bound, preventing overlap. Appointment, deal, and job-stage facts are selected by their own authoritative lifecycle/update timestamps rather than by whether the originating visit is also inside the wire window.

Campaign capacity includes only campaign-selected memberships whose underlying team membership is currently active. Paused or deactivated selected rows do not contribute capacity and are disclosed in `excluded_capacity_member_refs`.

## Freshness and analytical watermark

`generated_at` is transport generation time.

`data_as_of` is the latest analytical source event/update represented by the scoped source facts. It is not database connectivity-check time. Health derives its watermark from scoped campaign, visit, appointment, deal, and job-stage updates. A missing watermark is degraded. MindVault rejects a snapshot whose watermark predates the current observation window or is impossible relative to generation time.

`last_successful_read` is recorded independently by MindVault after contract, scope, freshness, reference, and correction validation succeeds.

## Verification promotion policy

`route_blitzer_fact_verification.s50.v1` requires all of:

1. exact valid contract and source version;
2. authenticated server-owned workspace/team/member scope;
3. canonical mapped team-membership identity;
4. complete snapshot;
5. acceptable current-window freshness;
6. valid allowlisted source reference;
7. valid positive correction revision and identity;
8. no cross-tenant response;
9. no unresolved conflict.

Failure leaves the fact source-observed, pending, stale, partial, conflicted, or rejected. Rejected and stale facts are excluded from current analysis.

## Authoritative links

All links are built from the integration's server-owned approved base URL plus relative paths. Absolute/client-supplied URLs, protocol-relative URLs, path traversal, embedded credentials, or alternate hosts are rejected. Links never contain connector credentials.

## Explicit exclusions

The payload excludes:

- addresses and homeowner contact details;
- credentials and credential hashes;
- home records and home lists;
- maps, geometry, and route geometry;
- media, recordings, and transcripts;
- notes and appointment outcome notes;
- operational write methods.

The connector namespace exposes only GET capabilities, health, and snapshot endpoints. Route Blitzer remains authoritative for every operational action.
