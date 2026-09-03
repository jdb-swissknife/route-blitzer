# Attic — orphaned test suites (moved 2026-09-04, S69)

These three suites were failing since they landed because the API surface
they test was never merged into main (unmerged coaching-KB / agent-feed
slices; plan docs live in docs/plans/2026-06-26-coaching-kb-*). They also
predate the local-auth migration and authenticate via a Clerk-era
`x-test-user-id` header that no longer exists, and import tables
(coaching_profiles, coaching_knowledge_docs, agent_events) that were never
created in the database.

- coaching-admin.test.ts        — /api/coaching/profiles + /api/coaching/docs CRUD (13 tests)
- agent-coaching-context.test.ts — src/lib/coaching-context resolution + compilation (9 tests)
- agent-events-repid.test.ts    — GET /api/agent/events repId scoping (6 tests)

They were polluting the suite baseline (28 of the 38 "pre-existing
failures") and masking real regressions — which is exactly how the two real
schema-drift bugs (appointments handoff_*, route_plans.updated_at) hid for
weeks: their failures were indistinguishable from this noise.

Kept here (not deleted) because they encode real product intent: when the
coaching KB / agent feed slices get built for real, port these tests to
local auth + the actual table schemas and they become the acceptance bar.
To re-activate: move back to tests/, replace the x-test-user-id header with
disposable-user login (see tests/rep-zone-tint.test.ts), and create/point
at the real tables.
