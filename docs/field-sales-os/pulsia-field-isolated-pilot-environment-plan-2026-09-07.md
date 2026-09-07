# Pulsia Field isolated pilot environment plan

Date: 2026-09-07
Status: plan only — nothing provisioned, deployed, restarted, migrated, or imported

## Purpose

Provide a future environment in which Skylar, Thomas, and John can test Pulsia Field without touching the existing Route Blitzer deployment, database, users, sessions, media, campaigns, or hostname.

This document does not authorize deployment. Provisioning requires a reviewed capability PR, explicit owner approval, approved source rights, and a release commit.

## Proposed isolation contract

| Surface | Existing Route Blitzer | Proposed Pulsia Field pilot | Isolation rule |
|---|---|---|---|
| Hostname | Existing live hostname remains unchanged | `pulsia-field-pilot.trustmvs.com` (proposed; not created) | Separate host routing and TLS; no alias to the existing app. |
| Process | Existing supervisor/process remains unchanged | Dedicated service `pulsia-field-pilot` on an owner-approved unused loopback port | Never restart or replace the existing service during pilot setup. |
| Runtime user | Existing runtime ownership unchanged | Dedicated least-privilege Linux service identity | No read permission to the existing app’s env, uploads, or backups. |
| Code | Existing release path unchanged | Immutable checkout/artifact at an approved release commit | No deployment from a dirty worktree; record commit SHA in the release manifest. |
| Environment | Existing env unchanged | Proposed `/etc/pulsia-field-pilot.env`, mode `0600`, owned by the dedicated service identity | Generate new secrets; do not copy session, webhook, provider, or database credentials from existing apps unless separately approved and scoped. |
| Database | Existing databases unchanged | Proposed database `route_blitzer_pulsia_field_pilot` with a dedicated DB role | No cross-database views, foreign data wrappers, shared schemas, or copied customer/test rows. |
| Uploads/media | Existing upload path unchanged | Proposed `/var/lib/pulsia-field-pilot/uploads` | Separate filesystem path and ownership; no symlinks to existing media. |
| Logs | Existing logs unchanged | Dedicated journal/service log namespace with redaction | Never log passwords, invite tokens, session cookies, raw source payloads, or full address exports. |
| Backups | Existing backup schedule unchanged | Dedicated encrypted pilot backup path and retention policy after rights approval | Do not add public data to backups unless the source agreement permits backup/archival copies. |
| External access | Existing access policy unchanged | Three named pilot identities only; no anonymous signup | Skylar, Thomas, and John each receive a separate account and session. No shared account. |
| Public data | Existing records unchanged | Only a reviewed, nonzero, approved manifest may populate the pilot DB | Default state is zero imported property/address records. |

## Provisioning sequence after authorization

1. Freeze a reviewed release commit containing the three-manager correction and tenant-isolation tests.
2. Confirm the proposed hostname, service port, DB name, Linux identity, retention period, and rollback owner.
3. Create the dedicated DB role/database without cloning any existing application database.
4. Apply schema migrations to the empty pilot database only.
5. Start the app on loopback and verify health before adding external ingress.
6. Create an isolated workspace/team with exactly three intended pilot users: Skylar, Thomas, and John.
7. Assign each global application role `manager` and a same-team membership role of `leader` or `manager`; verify all three receive manager permissions.
8. Verify that no existing user, campaign, home, visit, appointment, alert, media record, source record, or attribution row is present.
9. Run the complete acceptance suite against the isolated DB.
10. Add a narrowly scoped hostname/ingress only after local health and authentication pass.
11. Exercise login, logout, session clearing, manager, setter, closer, paused/read-only, deactivated/revoked, media, and foreign-team denial flows with synthetic data.
12. Obtain explicit activation approval.
13. Only then execute an approved nonzero public-data manifest, transactionally and under a unique import batch ID.

## User and role acceptance

For each of Skylar, Thomas, and John, record without exposing credentials:

- account ID and exact username;
- workspace ID, team ID, and membership ID;
- global role `manager`;
- membership role `leader` or `manager`;
- membership status `active`;
- successful login and `/api/auth/me` result;
- access to manager, setter, and closer surfaces;
- isolated logout/cookie clearing;
- inability to read or mutate a synthetic foreign team.

The current application had a global two-manager cap. The capability branch removes that global cap, removes the matching UI block, and adds tenant-local user/role lookups. This change must merge and pass disposable-DB tests before provisioning.

## Data import gate

A nonzero public-data import is forbidden unless the release record contains:

- selected exact boundary and official geometry checksum;
- source item/layer URL and current metadata snapshot;
- written consent or data-sharing agreement reference;
- allowed fields and prohibited fields;
- record cap and deterministic ordering;
- source and extraction timestamps;
- raw payload checksum;
- normalization code version;
- import batch ID;
- retention/deletion terms;
- backup permission;
- named approver and approval time.

The Augusta and Savannah manifests committed with this plan are deliberately disabled and contain zero records.

## Import transaction and audit design

When rights are cleared, the importer should:

1. fetch only the selected polygon and allowlisted fields;
2. stop at the approved cap;
3. write the raw-response hash and source metadata without storing an unnecessary raw copy;
4. normalize in memory or in an isolated staging schema;
5. validate boundary containment, required fields, duplicates, and record count;
6. write all records in one transaction tagged with `import_batch_id`;
7. persist source label, source record ID, source version/modified time, and transform version per record or through an immutable batch relation;
8. run same-team and foreign-team read tests before activation;
9. commit only if every check passes; otherwise roll back the transaction.

## Rollback plan

### Before ingress or import

- Stop and remove only the proposed pilot service.
- Drop only the proposed pilot database and role after a reviewed target-name check.
- Remove only the proposed pilot upload/log/env paths.
- Remove only the proposed pilot hostname/ingress.
- Existing Route Blitzer state is untouched by design.

### After a public-data batch but before pilot activity

- Disable the pilot service.
- Delete records by exact `import_batch_id` inside a transaction.
- Verify zero rows for the batch across homes, neighborhoods/territories, source/provenance rows, derived route/score rows, media, and search/index tables.
- Delete any batch payload/cache permitted and required by the source agreement.
- Record the rollback batch ID and verification counts.

### After pilot activity exists

- Disable logins first.
- Export only the minimum audit summary allowed by the data agreement; do not export source address rows by default.
- Remove dependent synthetic/pilot visits, appointments, alerts, media, attribution, routes, zones, campaigns, and homes in foreign-key-safe order or by a tested tenant deletion routine.
- Delete uploaded media and derived/transcribed content.
- Remove public-source rows and provenance according to the agreement.
- Rotate/revoke pilot-only secrets and DB credentials.
- Drop the isolated DB only after the owner confirms the required audit record is sufficient.
- Verify the existing Route Blitzer service, DB, hostname, accounts, and record counts are unchanged.

## Stop conditions

Stop immediately if any of the following occurs:

- a command resolves to the existing application database or process;
- a source agreement is missing, ambiguous, expired, or inconsistent with hosted use;
- the final boundary is not exact and versioned;
- a record appears outside the selected polygon;
- record count exceeds the approved cap;
- a foreign-team request returns protected data or mutates state;
- an account is shared, a secret is logged, or logout does not clear the browser cookie;
- a backup would contain data not permitted for backup; or
- the rollback target cannot be identified unambiguously.

## Go/no-go result today

`NO-GO` for provisioning, deployment, account creation, and import.

Ready artifacts: capability correction and tests in a separate worktree; official-source matrix; bounded-geography options; two disabled zero-record manifests; this isolation and rollback plan.

Remaining gates: capability PR merge, owner boundary selection, written rights clearance, environment approval, and deployment authorization.
