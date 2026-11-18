# Session 70 Prompt — Territory Visibility Modes Foundation (Slice 1)

Date: 2026-09-06
Status: implementation prompt
Owner: John Bird
Project: `/root/projects/route-blitzer`

## Mission

Build Slice 1 of the campaign territory operating-mode system.

Route Blitzer must support two legitimate ways for different teams to handle zone assignment:

1. `Shared Pool Mode`
2. `Exclusive Zones Mode`

This session creates the durable campaign-level setting, manager UI, API contract, validation, backward-compatible defaults, and regression coverage.

This slice is the configuration foundation. It must not silently claim that rep visibility has changed until the visibility-enforcement work in Slice 2 is implemented and tested.

## Owner-approved product decision

Use these canonical names throughout the product:

### Shared Pool Mode

User-facing description:

> Reps see homes in their assigned zones plus homes that have not yet been placed into a zone.

Operational meaning:

- A rep sees homes in zones they own.
- Homes actively sliced into another rep's zone are hidden from that rep.
- Homes not actively sliced into any zone remain available to reps with neighborhood access.
- This is the backward-compatible behavior for existing campaigns.

### Exclusive Zones Mode

User-facing description:

> Reps see only homes inside zones assigned to them.

Operational meaning planned for Slice 2:

- A rep sees only active sliced homes in zones they own.
- Homes in another rep's zone are hidden.
- Unzoned homes are manager/unassigned work until placed into a zone.
- A manager warning is required when an Exclusive Zones campaign has unzoned homes or ownerless zones.

Do not rename these modes to internal terms such as `legacy`, `strict`, or `locked` in the user interface. Internal enum values remain:

- `shared_pool`
- `exclusive_zones`

## Scope of Slice 1

### Build now

1. Add a canonical `territoryVisibilityMode` setting to campaign settings.
2. Normalize missing/legacy values to `shared_pool`.
3. Add a manager-authorized API to read and update the campaign mode.
4. Add manager UI showing the current mode and its description.
5. Allow a manager to save either mode for a campaign.
6. Preserve every unrelated existing campaign setting when changing the mode.
7. Add focused API/database/UI-contract tests.
8. Keep the current rep visibility behavior unchanged in this slice unless a test proves an accidental regression.

### Explicitly defer to Slice 2

Do not implement the following in Slice 1:

- changing the `/api/homes` rep visibility predicate;
- hiding unsliced homes for Exclusive Zones campaigns;
- changing `my-zone-homes` payload semantics;
- changing map tint behavior;
- automatic full-market partitioning;
- rep notifications;
- route generation changes;
- team-default inheritance;
- mode-switch impact confirmation;
- mode-change audit history;
- automatic reassignment of existing zones or neighborhood assignments.

If the UI exposes Exclusive Zones before Slice 2 enforcement exists, it must be honest and visible that the setting is saved as configuration and that operational enforcement is the next slice. Do not present an unenforced mode as if it already restricts reps.

## Authoritative current architecture to inspect first

Before editing, inspect the actual current source and tests:

- `lib/db/src/schema/blitz-campaigns.ts`
- `artifacts/api-server/src/lib/blitz-campaigns.ts`
- `artifacts/api-server/src/routes/blitz-campaigns.ts`
- `artifacts/api-server/src/lib/blitz-campaign-territory.ts`
- `artifacts/api-server/src/routes/homes.ts`
- `artifacts/sales-outreach/src/lib/api.ts`
- `artifacts/sales-outreach/src/pages/campaigns.tsx`
- `artifacts/sales-outreach/src/pages/territory.tsx`
- `artifacts/api-server/tests/blitz-campaigns.test.ts`
- `artifacts/api-server/tests/campaign-zone-slicing.test.ts`
- existing campaign/territory browser checks and test helpers

The campaign table already has a JSONB `settings` object. Prefer a validated additive key inside that object rather than a new table or migration unless source inspection proves that JSON settings cannot safely support this contract.

Inspect the live schema and current settings shape read-only. Do not copy or print credentials, cookies, session values, passwords, bearer values, or database URLs.

## Configuration contract

Canonical stored shape:

```ts
{
  territoryVisibilityMode: "shared_pool" | "exclusive_zones"
}
```

The existing campaign settings object contains other product and territory fields. The implementation must merge this key without deleting or rewriting unrelated keys.

Normalization rules:

- missing key → `shared_pool`;
- `null` or `undefined` → `shared_pool`;
- exact `shared_pool` → valid;
- exact `exclusive_zones` → valid;
- any other value → reject writes with a clear validation error and normalize reads safely to `shared_pool` only where the existing API contract requires backward compatibility;
- never infer a mode from `planningScopeKey`, zone count, owner assignment, or campaign status.

Existing campaigns must behave as Shared Pool campaigns when the key is absent.

## API requirements

Use the existing team/workspace authorization model. Do not authorize by display name, email, or campaign slug.

Choose the smallest source-consistent API shape after inspection. A dedicated route is preferred if the existing campaign draft update rejects active campaigns, for example:

```text
GET   /api/blitz-campaigns/:id/territory-mode
PATCH /api/blitz-campaigns/:id/territory-mode
body: { "mode": "shared_pool" | "exclusive_zones" }
```

The final route may use the repository's established naming convention, but it must satisfy these rules:

- manager-only write;
- campaign must belong to the authenticated manager's workspace and team;
- active campaigns may be configured if the existing product policy permits operational settings on active campaigns;
- completed/archived campaign behavior must follow the existing campaign write policy;
- invalid mode returns 400 with a stable validation code;
- foreign team/workspace access does not reveal the campaign;
- response returns the canonical stored mode and enough campaign identity for cache invalidation;
- update is atomic from the API caller's perspective;
- unrelated settings remain byte-for-byte equivalent where practical.

If the existing campaign GET/detail response already exposes settings, include a normalized `territoryVisibilityMode` in the appropriate typed response rather than forcing the UI to duplicate defaulting logic.

Add the frontend API helper and generated/manual types using the repository's current conventions.

## Manager UI requirements

Add the setting to the manager's campaign territory context, preferably near the campaign selector on the campaign zone planner.

The manager must see:

- label: `Territory mode`;
- current value: `Shared Pool` or `Exclusive Zones`;
- the matching plain-language description;
- a clear save/pending/error state;
- a success confirmation after server acknowledgment;
- the current mode again after a full reload.

Do not place this control on the rep-facing map.

The mode selector must be campaign-specific. The selected campaign must be explicit; never combine city, ZIP, or mode data from a different active campaign.

If Exclusive Zones is selectable before Slice 2 enforcement is complete, show a non-alarming but explicit note such as:

> Configuration saved. Exclusive rep visibility enforcement is part of the next territory slice.

Do not use a fake local-only toggle. The UI must read the server value and write through the authenticated API.

## Backward compatibility and safety

- Existing legacy zones remain unchanged.
- Existing campaign zone boundaries and `zone_homes` rows remain unchanged.
- Existing neighborhood assignments remain unchanged.
- Existing rep home lists and maps remain unchanged by this slice.
- Missing mode defaults to Shared Pool.
- No production data cleanup or manual row surgery.
- No changing the Tampa test zone or owner assignment as part of this session.
- Do not alter unrelated teams, campaigns, DNS, Cloudflare tunnels, credentials, or supervised service configuration.
- Do not add a global setting that can leak across workspaces or teams.

## Required tests

Add focused regression coverage using disposable synthetic users/campaigns where possible.

At minimum test:

1. New campaign defaults to `shared_pool` when no mode is supplied.
2. Existing campaign with no settings key reads as `shared_pool`.
3. Manager can read the normalized mode.
4. Authorized manager can set `shared_pool`.
5. Authorized manager can set `exclusive_zones`.
6. Invalid mode is rejected with a stable 400 validation response.
7. Rep cannot write the mode.
8. Foreign-team manager cannot read or write the campaign mode.
9. Updating the mode preserves unrelated settings such as `hideScores`, `targetingMode`, market identity, source readiness, and product configuration.
10. Repeated writes are idempotent.
11. Existing rep home visibility behavior remains unchanged in Slice 1.
12. Campaign zone and zone-home rows are unchanged by a mode update.

If the test suite has a standard route-level test helper, use it. Do not weaken existing assertions or skip tests merely to make the new work pass.

## Acceptance criteria

Slice 1 is complete only when all of the following are true:

- `shared_pool` and `exclusive_zones` are canonical, validated values.
- Existing campaigns safely default to Shared Pool.
- A manager can select and save either mode for the selected campaign.
- The saved mode survives logout/reload/API re-read.
- A rep cannot change campaign territory policy.
- Cross-team/cross-workspace access is rejected without data leakage.
- Changing the mode does not mutate zones, zone boundaries, zone-home memberships, neighborhoods, homes, or assignments.
- The UI does not claim Exclusive Zones behavior is already enforced if Slice 2 has not shipped.
- Focused tests pass.
- Root typecheck passes.
- Relevant frontend build passes.
- Existing zone planner and rep-zone shading tests do not regress.

## Verification and session flow

1. Record `git status --short --branch`, current branch, and HEAD before editing.
2. Read the campaign settings, campaign update, territory planner, and existing test paths.
3. Confirm the current repository is dirty only in known unrelated areas; preserve all unrelated work.
4. Implement the normalized mode contract and server API.
5. Add the typed frontend helper and manager selector.
6. Add focused tests for defaulting, authorization, preservation, and unchanged zone/home behavior.
7. Run focused API tests first.
8. Run `pnpm run typecheck`.
9. Run the relevant frontend build.
10. Run the existing zone planner/browser regression gate if available.
11. Verify the saved value by reading it back from the API after the write; do not rely only on a successful mutation response.
12. Do not deploy or restart the supervised live service unless separately authorized in the implementation session.
13. Report exact commands and real pass/fail output. Do not fabricate browser or production verification.

## Repository safety rules

- Do not pull, reset, clean, stash, rebase, switch branches, or overwrite unrelated files.
- Do not commit or push unless explicitly authorized.
- Do not read or print secrets.
- Do not use the live Tampa database for destructive tests.
- Use disposable synthetic data for write tests.
- Preserve existing untracked research, training, and session-prompt files.
- Do not treat a passing typecheck as proof that the manager and rep workflows are correct.

## Slice 2 handoff contract

The next session will consume this setting to enforce visibility.

Slice 2 must implement:

- Shared Pool predicate: owned sliced homes plus unsliced homes in actively assigned neighborhoods; exclude homes actively sliced into another rep's zone.
- Exclusive Zones predicate: owned sliced homes only; unzoned homes are not rep-operational homes.
- Rep map tint payload consistent with the same predicate.
- Manager impact warnings and mode-switch confirmation.
- Tests with at least two reps and disjoint/unsliced homes.

Do not change those operational predicates in Slice 1 without expanding the scope and acceptance criteria explicitly.
