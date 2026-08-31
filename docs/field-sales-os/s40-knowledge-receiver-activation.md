# S40 Erica knowledge receiver activation boundary

Status: implemented and isolated-tested; disabled by default. No live Route Blitzer ↔ MindVault connector was activated.

## Verified isolated test

- MindVault database: `mindvault_route_blitzer_knowledge_test` over the local PostgreSQL socket.
- Applied only `server/migrations/044_route_blitzer_knowledge_staging.sql` after synthetic base tables were created.
- The focused Go test wrote a synthetic staging submission, repeated the same idempotency key, verified one staging row, verified the staging table has no `search_vector`, and used authenticated human approval to create one approved `sales_knowledge_records` row.
- The test also exercises the receiver's strict contract boundary and submit-only scope.
- The Route Blitzer migration was applied only to the local disposable `route_blitzer_blitz_test` database. It was not applied to a shared or production database.

## Receiver behavior

MindVault exposes the distinct server-to-server endpoint:

`POST /api/integrations/mindvault/v1/knowledge/submissions`

It requires:

- `Authorization: Bearer <owner-installed receiver credential>`;
- `X-Integration-Scope: field_sales.knowledge:submit`;
- exact contract version `route_blitzer_knowledge_submission.v1`;
- server-configured company, workspace, team, and corpus mappings;
- maximum payload size;
- an idempotency key in the Route Blitzer revision format.

Unknown JSON fields are rejected. Raw audio and raw transcript fields are not part of the accepted Go struct and are rejected. Staging has no search vector and no coach-retrieval query path. Source-unavailable submissions are stored visibly as `source_unavailable_review`. Human approval at:

`POST /api/sales/knowledge-staging/{id}/approve`

is required before an approved `sales_knowledge_records` row is created or updated. Approval records the authenticated reviewer UUID and timestamp and retains the staging reference.

## Owner-controlled activation prerequisites

Do not enable either side until all items below are completed by the authorized owner:

1. Create a dedicated MindVault receiver credential and install only its SHA-256 hash:

```text
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_ENABLED=false
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_TOKEN_HASH=<sha256 of owner-installed credential>
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_COMPANY_ID=<approved MindVault company UUID>
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_WORKSPACE_REF=workspace:<approved Route Blitzer workspace ID>
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_TEAM_REF=team:<approved Route Blitzer team ID>
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_TARGET_CORPUS=field_sales
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_SCOPE=field_sales.knowledge:submit
MINDVAULT_ROUTE_BLITZER_KNOWLEDGE_RECEIVER_MAX_PAYLOAD_BYTES=524288
```

2. Configure the Route Blitzer side with an owner-installed transfer credential whose hash is in the disabled transfer JSON configuration. The endpoint must be the approved MindVault receiver base URL; the Route Blitzer transfer scope remains separate from the existing read-only S32 connector.
3. Verify one-workspace/one-team/company isolation and corpus mapping in both server environments.
4. Apply migration 044 to the approved isolated MindVault database only after backup, rollback, privacy, and QA sign-off. Never use a shared canonical database as the first receiver test.
5. Run the receiver integration test with a synthetic payload and verify duplicate submission, changed-payload idempotency conflict, source-unavailable visibility, and human approval before enabling the feature flag.
6. Confirm privacy review and human-review ownership for company policy, customer observation, and customer conversation sources.
7. Keep both feature flags `false` until the coordinated owner-controlled review is recorded. No browser may supply company, tenant, workspace, team, source URL, source version, or target corpus selectors.

This document contains no credential, tenant UUID, production endpoint, or live activation value.
