# New Session Prompt — Slice 10: Team Management and Legacy Compatibility

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Continue work in:

/root/projects/route-blitzer

The next development objective is to finish the Route Blitzer team-management foundation and make the manager/team surfaces work against the supervised legacy database without breaking the field-sales workflow already proven live.

This session should address team-management behavior now, not add another isolated compatibility patch without clarifying the durable product contract.

CURRENT VERIFIED PRODUCT FLOW — PRESERVE AS A REGRESSION CONTRACT

The following live workflow has been exercised successfully and must remain working:

1. John Smith logs a booked homeowner visit with notes and voice recording.
2. The recording is stored and transcribed.
3. AI coaching and closer handoff data are generated.
4. An appointment is created.
5. A manager assigns John Bird as closer.
6. The closer can read the handoff before starting the return visit.
7. John Bird completes a return visit with a full recording.
8. The appointment is marked closed_won.
9. Setter/closer attribution is preserved.
10. A deal and setter/closer participants are created.
11. A site-survey job stage is created.

Known live records from the current test flow:

- John Smith: user id 84, rep/setter.
- John Bird: user id 2, manager/closer.
- Jane Stork booking: original visit id 67.
- Jane Stork return visit: visit id 68.
- Jane Stork appointment: appointment id 16.
- The closed-won deal and site-survey stage exist for appointment 16.

Do not delete, rewrite, or invalidate this history. Do not turn this session into a commission-calculation project.

CURRENT LIVE/LEGACY DATABASE FACTS

The supervisor-managed API runs against the local Unix-socket database:

    DATABASE_URL=postgres:///route_blitzer?host=/var/run/postgresql

The supervised database currently has legacy operational tables and data, including:

- users
- neighborhoods
- homes
- home_visits
- neighborhood_assignments
- zones
- zone_neighborhoods
- appointments
- media
- notes
- home_tasks
- deal attribution tables added during the previous verification

The supervised database does not yet contain the newer canonical team-management tables, including at minimum:

- workspaces
- teams
- team_memberships
- team_member_status_events

The supervised database also has an older zone_neighborhoods shape without the newer revoked_at column.

Current compatibility behavior already added:

- getCurrentTeamMembership() catches a missing canonical team table and falls back to legacy user-role behavior.
- /api/my-zones has a legacy-compatible reader and successfully returns John Smith's Zone 1.
- John Smith retains exactly 6 active neighborhood assignments.
- The manager zones endpoint still calls the newer zone reader and currently returns HTTP 500 against the supervised legacy database because it references zone_neighborhoods.revoked_at.

Do not assume the live database has every repository schema migration applied. Inspect first.

PRIMARY TASK 1 — DEFINE THE TEAM-MANAGEMENT CONTRACT

Inspect the existing implementation and authoritative plans before editing:

- lib/db/src/schema/users.ts
- lib/db/src/schema/workspaces.ts, if present
- lib/db/src/schema/teams.ts, if present
- lib/db/src/schema/team-memberships.ts, if present
- lib/db/src/schema/team-member-status-events.ts, if present
- artifacts/api-server/src/lib/team-memberships.ts
- artifacts/api-server/src/middlewares/local-auth.ts
- artifacts/api-server/src/routes/auth-local.ts
- artifacts/api-server/src/routes/teams.ts
- artifacts/api-server/src/routes/manager.ts
- artifacts/api-server/src/routes/neighborhoods.ts
- artifacts/sales-outreach/src/pages/team-roster.tsx
- artifacts/sales-outreach/src/pages/calendar.tsx
- artifacts/sales-outreach/src/lib/api.ts
- artifacts/api-server/tests/team-foundation.test.ts
- artifacts/api-server/tests/blitz-campaign-routes.test.ts
- artifacts/api-server/tests/blitz-campaigns.test.ts
- docs/plans/2026-08-09-blitz-campaign-builder-foundation.md
- SESSION-PROMPTS/s9-blitz-campaign-builder-foundation.md
- SESSION-PROMPTS/s10-blitz-campaign-and-product-foundation.md
- SESSION-PROMPTS/s17-deal-attribution-tracking-verification.md

Determine and document the intended semantic contract:

- users = account/login identity and legacy role compatibility;
- workspaces = tenant/business boundary;
- teams = durable sales team;
- team_memberships = durable roster employment/operational membership;
- team_member_status_events = append-only status history;
- campaign membership = temporary participation, not employment;
- neighborhood assignments = existing operational territory ownership;
- zones = planning buckets, preserving legacy zones and assignments.

Preserve the distinction between:

- leader: canonical team owner or team lead, if that is the intended role;
- manager: operational manager permission;
- rep: setter/closer/field representative.

Do not collapse leader and manager merely to make a test pass. Trace requireManager(), requireTeamManager(), sessionContext(), roster responses, and all role checks before deciding whether the current role contract is correct.

PRIMARY TASK 2 — FINISH TEAM-MANAGEMENT API BEHAVIOR

Make the team-management API coherent and testable for the intended contract. Inspect the actual routes rather than assuming names.

The expected capabilities include, as appropriate to the existing code:

- read current team and current authenticated membership;
- read roster with role and status;
- invite/create a team member;
- redeem an invite;
- change a member's role with authorization;
- pause/reactivate a member;
- deactivate a member;
- preserve append-only status history;
- prevent paused members from operational mutations while retaining read-only access;
- revoke deactivated sessions and future work eligibility;
- preserve historical visits, appointments, deals, assignments, campaigns, and coaching.

Verify authorization for manager/leader versus rep. Ensure all routes use authenticated session workspace/team context rather than trusting client-supplied team IDs, workspace IDs, user IDs, or rep names.

If the canonical team tables are not present in the supervised legacy database, choose an explicit compatibility strategy:

- Either add the required additive migration to the repository and apply it narrowly to the supervised database if this is safe and within scope;
- or provide a clearly bounded legacy fallback for read paths and legacy user-role behavior while keeping canonical writes unavailable with a clear response;
- or use another existing project-supported migration path.

Do not silently create partial team rows that imply a false canonical team. Do not destroy or rewrite existing users, assignments, or attribution.

PRIMARY TASK 3 — FIX MANAGER TERRITORY/ZONES COMPATIBILITY

The current manager page still produces HTTP 500 because buildManagerZoneRows() references zone_neighborhoods.revoked_at, which is absent from the supervised legacy database.

Fix the class of issue, not just one request:

- Trace every manager and rep zone reader.
- Identify which selected columns are common to legacy and newer schemas.
- Use a compatibility reader or capability check where required.
- Preserve zone ownership and all neighborhood assignments.
- Keep legacy null-campaign zones readable.
- Do not invent revoked history when the column is absent.
- Do not silently filter away valid legacy zone memberships.
- Ensure /api/manager/zones and /api/manager/territory return useful responses against the actual supervised legacy schema.
- Ensure /api/my-zones continues to return John Smith's Zone 1 and 6 neighborhoods.

If the manager route should use buildLegacyCompatibleZoneRows() when the newer query fails, implement that consistently and add regression coverage.

PRIMARY TASK 4 — TEAM ROSTER UI

Inspect the current team roster page and make it reflect the real API contract.

The manager should be able to understand:

- who is on the team;
- each member's role;
- active, paused, and deactivated state;
- what paused means operationally;
- what deactivated means;
- which actions are available;
- that historical work remains preserved.

Avoid showing controls that cannot work against the current database. If a canonical write is unavailable because the schema is not yet migrated, show a clear non-destructive state instead of a silent failure.

The roster must not relabel a setter as a closer or erase assignment/deal history.

PRIMARY TASK 5 — LIVE AND AUTOMATED VERIFICATION

Before editing:

1. Run git status --short --branch.
2. Run git log -5 --oneline.
3. Inspect current worktree changes and preserve unrelated modifications/untracked files.
4. Do not reset, clean, stash, discard, overwrite, commit, push, deploy, or rewrite history unless explicitly requested.
5. Do not read, print, or commit .env files or credentials.

For production/supervised runtime checks, use the known supervisor configuration and the local Unix-socket database. Do not switch to the unrelated TCP database.

For isolated automated DB tests, use only a dedicated local test database if the repository already provides one. Do not point tests at production or at the supervised live database unless a live verification is explicitly required. Before any isolated DB command, validate the host is localhost/127.0.0.1/::1 and use the dedicated database name.

Run relevant checks after implementation:

- pnpm run typecheck
- pnpm --filter @workspace/api-server run build
- pnpm --filter @workspace/sales-outreach run typecheck
- pnpm --filter @workspace/sales-outreach run build
- git diff --check
- focused team-foundation and relevant territory/zone tests

Add or update tests that prove:

- canonical role semantics are explicit;
- manager/leader authorization is consistent;
- paused members cannot perform operational writes;
- deactivated members cannot authenticate;
- historical records remain visible;
- legacy user-role auth still works when canonical team tables are absent;
- /api/manager/zones works against the legacy zone_neighborhoods shape;
- /api/manager/territory works against the legacy shape;
- /api/my-zones still returns the six John Smith assignments;
- no zone owner or neighborhood assignment is changed by compatibility reads;
- the closed-won appointment 16 attribution contract remains untouched.

LIVE BROWSER VERIFICATION

Use the existing supervisor-managed app at:

http://127.0.0.1:8099

Do not leave temporary servers or background processes running.

Verify as a manager using the known credentials already available to the human, without recording or printing them in files:

1. Login succeeds.
2. Calendar still shows appointment 16 and its closed-won history.
3. Attribution still shows John Smith as setter and John Bird as closer.
4. Team roster loads.
5. Manager territory/zones loads without HTTP 500.
6. Existing Zone 1 ownership and neighborhoods remain intact.
7. No unrelated assignments or deals are changed.

Verify as John Smith if needed:

1. Login succeeds.
2. Territory loads.
3. /api/my-zones returns Zone 1 with 6 neighborhoods.
4. Historical visit and assignment visibility remains correct.

KNOWN NON-GOALS

Do not implement in this session:

- commission percentages or payout calculations;
- payroll exports;
- installer integrations;
- CRM synchronization;
- broad territory redesign;
- route optimization rewrite;
- deleting or recreating existing visits, appointments, deals, jobs, zones, or assignments;
- automatic recording or recording-consent policy changes;
- a new campaign feature unless required to preserve team authorization;
- production deployment or commits.

DEFINITION OF DONE

The session is complete when:

- The team role contract is traced, documented in code/tests, and semantically correct.
- Team-management routes and UI present a coherent roster/status model.
- Legacy authentication remains functional when canonical team tables are absent, or the migration is safely applied and verified.
- Manager territory and manager zones no longer return HTTP 500 against the supervised legacy database.
- Rep /api/my-zones remains correct.
- John Smith's six active assignments and Zone 1 ownership remain unchanged.
- The existing setter → closer → closed-won workflow remains intact.
- Typechecks, builds, focused tests, and diff checks pass.
- Any remaining limitation is stated precisely with the affected route/schema and next safe step.
- No credentials are exposed and no unrelated worktree artifacts are removed.
```
