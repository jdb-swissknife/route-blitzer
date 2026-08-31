# Blitz Campaign Builder Foundation — Preflight Gate

Date: 2026-08-09
Branch: `feat/blitz-campaign-builder-foundation`
Base commit: `934b7e7fb8072bae31e97f21f4a887b4be2bf8b1` (`feat: add Market Route OS template foundation`)
Status: passed; isolated test database verified

## Completed checks

- The branch was created directly from the required foundation commit.
- `pnpm run typecheck` passed on this branch.
- Existing untracked Georgia research, the authoritative campaign plan, and the session prompt were preserved.
- The workspace packages were inspected: API server, React frontend, database, market config, and scripts.

## Isolated database gate

The repository bootstrap identifies a distinct test database as `sales_visit_log_test` and requires `DATABASE_URL` to point to a test database before DB-backed tests run.

The default exported URL still refers to a localhost database named `mindvault`; it was not modified. A dedicated localhost database named `route_blitzer_blitz_test` was created and verified as the isolated target for this objective. Schema pushes, backfill tests, integration tests, and runtime verification in Slice 1 used only that database.

Future slices must continue to derive a sanitized test URL that targets `route_blitzer_blitz_test` (or an explicitly provisioned equivalent), refuse non-local targets, and never run schema push, migrations, backfills, or integration tests against the `mindvault` URL.

## Migration and backfill strategy

The existing repository has Drizzle schema declarations, `drizzle-kit push`, and idempotent TypeScript migration/backfill scripts using `CREATE/ALTER ... IF NOT EXISTS` and guarded DML. It has no checked-in versioned migration journal.

For this objective:

1. Drizzle schema files remain the schema source of truth.
2. `pnpm --filter @workspace/db run push` is permitted only with the dedicated isolated test `DATABASE_URL`; it must never run against production during this goal.
3. No startup-time DDL and no custom production DDL migration script may be introduced, consistent with `docs/claude-cowork/CLAUDE.md`.
4. The Route Erica backfill will be implemented as a shared, pure-DML, transactional domain/backfill function—not an unrestricted script and not agent SQL. It must be safe to invoke repeatedly.
5. Idempotency must be guaranteed by database uniqueness constraints, stable natural keys/slugs, `ON CONFLICT`/upsert semantics where appropriate, and transaction boundaries. It must preserve existing operational history and never delete/recreate neighborhoods, homes, visits, routes, appointments, jobs, coaching, or users.
6. Slice 1 must add an isolated-DB integration test that invokes the backfill twice and proves no duplicate workspace, team, membership, campaign, region, product, zone, route, or defensibly-attributable visit rows are created.
7. Production release/backfill execution remains out of scope for this preflight and requires an explicit later release procedure. No deployment is authorized.

Slice 1 verification: the startup backfill completed against `route_blitzer_blitz_test` with `membershipsCreated: 0` and `statusEventsCreated: 0` after its integration test setup, proving the rerun path does not duplicate records.

## CoS voice-provider decision

The existing `.env.example` documents `OPENAI_API_KEY` for legacy voice-note transcription, but the repository has no `/api/cos/voice/transcribe` endpoint, no CoS command tables, and no CoS voice pipeline. In this shell, `OPENAI_API_KEY` and `COACHING_LLM_MODEL` are not exported.

The Slice 6 implementation may use OpenAI transcription only after a real credential is configured through the deployment environment and the implementation defines privacy/retention behavior. Automated tests must use an injectable deterministic transcription adapter. Real browser voice proof is blocked until a real provider credential and runtime configuration are available; no simulated recording/transcript may be reported as real voice proof.

## Frozen CoS benchmark

The Version 1 benchmark fixture is:

`docs/benchmarks/blitz-campaign-cos-v1-scenarios.json`

It contains exactly 20 named scenarios, equivalent text and voice transcripts, expected typed action keys, canonical parameter templates, risk classes, confirmation requirements, and required observable results. The future CoS test harness must execute every scenario through the normal command pipeline and report independently:

- text: at least 19 of 20 passing;
- voice: at least 19 of 20 passing.

The denominator may not be reduced or silently replaced without an explicit, versioned benchmark change.

## Preconditions for Slice 1

- [x] Required foundation commit confirmed.
- [x] Child branch created.
- [x] Typecheck baseline passed.
- [x] Unrelated untracked files preserved.
- [x] Migration/backfill policy documented.
- [x] CoS benchmark fixture frozen.
- [x] Voice-provider limitation documented.
- [x] Dedicated isolated database URL provisioned and verified without using production.

The isolated database gate is satisfied. Production remains out of scope and no production deployment, schema push, migration, or backfill was performed.
