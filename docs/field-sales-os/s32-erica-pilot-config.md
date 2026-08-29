# S32 Erica pilot configuration boundary

Status: not enabled

This document defines the owner-controlled configuration shape for the first individual pilot. It does not contain a credential, production workspace ID, team ID, member ID, email address, cookie, JWT, or database URL.

## Stable mapping rule

Erica must be mapped by stable server-side identity records, never by display name or email alone:

- MindVault `company_id` / member UUID: owner-supplied in MindVault's server environment mapping;
- Route Blitzer `workspace_id` / `team_id`: owner-supplied in the Route Blitzer integration record;
- Route Blitzer member or team-membership reference: owner-supplied in the server-owned integration record;
- mapping status: active only after one-workspace/one-team isolation review;
- pilot label: `erica-field-sales-pilot`.

The Route Blitzer integration record must use the `ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON` shape implemented in `src/lib/mindvault-connector.ts` and must contain only a SHA-256 credential hash. The credential itself must be generated and installed by the authorized owner outside this code change.

The MindVault server-side client must use:

```text
MINDVAULT_ROUTE_BLITZER_CONNECTOR_ENABLED=false
MINDVAULT_ROUTE_BLITZER_CONNECTOR_URL=<owner-supplied isolated or approved endpoint>
MINDVAULT_ROUTE_BLITZER_CONNECTOR_TOKEN=<owner-installed secret; never committed>
MINDVAULT_ROUTE_BLITZER_EXPECTED_WORKSPACE_ID=<owner-supplied stable reference>
MINDVAULT_ROUTE_BLITZER_EXPECTED_TEAM_ID=<owner-supplied stable reference>
MINDVAULT_ROUTE_BLITZER_EXPECTED_MEMBER_IDS=<owner-supplied comma-separated stable references>
```

## Pilot boundary

- One approved workspace/team only.
- Erica's authenticated MindVault session remains the identity source for rep-specific views.
- No browser query parameter can select another member, team, workspace, source URL, or source version.
- No Route Blitzer write scope exists in v1.
- Route Blitzer remains the operational system of record.
- The feature flag remains `false` until the technical, privacy, security, isolated database, and QA gates are recorded as passing.
- After an Erica-only pilot, stop for owner feedback. Do not add representatives or broaden scope automatically.
