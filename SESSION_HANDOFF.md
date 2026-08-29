# Route Blitzer — Toledo Solar Blitz Session Handoff

You are continuing work in a fresh Hermes session with no prior conversation context. Treat this file as the authoritative handoff for the current task.

## Immediate instruction to the next session

Work in:

```text
/root/projects/route-blitzer
```

Do not reset, discard, or overwrite the existing working-tree changes. Do not delete unrelated untracked files. First inspect the current git status and read this handoff.

The next objective is to preflight and then create the Toledo Solar Blitz for ZIP 43551. Do not activate it or alter production data until the canonical database/deployment target, Erica's email, and the first rep roster are confirmed.

## User and project context

Route Blitzer is a door-to-door field-sales application for small teams of approximately 3–15 reps. It supports:

- Manager-created per-user invites.
- Individual rep authentication and attribution.
- Neighborhood and zone assignments.
- GPS/manual door logging.
- Shared home status and map pins.
- Visit history, notes, recordings, photos, appointments, and product context.

The current field test is for Erica Torres's Toledo, Ohio solar team. The first territory is ZIP 43551. The test window is August 17–24, 2026.

Confirmed initial managers:

- Erica Torres — Manager — `ericat.solar@gmail.com`.
- John Bird — Manager — `jb@trustmvs.com`.

MindVault onboarding context:

- Confirmed company name: `Next Phase`.
- `Next Phase` is intended to represent Erica's nationwide field-sales team and use the MindVault Field Sales OS, Route Blitzer, training/coaching, knowledge, and Daily Dispatch modules.
- The MindVault company has not yet been created in the canonical workspace.
- Use `Next Phase` as the display name; keep the underlying workspace identity stable if the platform supports later naming changes.

Important: Do not use any older alternate John email from historical context. The current user explicitly provided `jb@trustmvs.com` for this setup.

### Current canonical setup preflight

- Canonical public Field OS target: `https://app.trustmvs.com`.
- The canonical MindVault service is running and its API requires authenticated Clerk/JWT access.
- Read-only inspection found no existing `Next Phase` company/workspace.
- Read-only inspection found an existing MindVault user for `jb@trustmvs.com` with manager role; do not create a duplicate.
- In the canonical MindVault database, `jb@trustmvs.com` is already the owner of `MindVault Studio` (`johns-remodeling`) and a member of `SyncPop` (`syncpop`). Do not use John's existing account to create `Next Phase`; the Clerk exchange will attach it to his existing primary company instead of creating a new company.
- No user currently exists for `ericat.solar@gmail.com` in the inspected MindVault database.
- No production/company/user records were changed during this preflight.
- Workspace creation and Erica's authenticated identity must proceed through the app's Clerk onboarding flow, not direct database writes.
- Erica's workforce signup entry point is `https://app.trustmvs.com/sign-up/?tier=workforce`; no password needs to be provisioned in advance.
- Clerk should verify Erica's email and may ask her to choose a password during signup, depending on the active Clerk sign-up factors.
- The current MindVault source reads a `company-input` value during Clerk exchange but does not render that input on the login page. If the deployed app creates a default company name, rename it to `Next Phase` through authenticated Company Settings rather than creating a second workspace.
- The current MindVault platform exposes company join-by-slug as a `member` path but does not expose a verified UI/API path here for promoting an existing user to manager. Route Blitzer's own manager invite flow remains the intended manager-onboarding path once its canonical workspace/team is available.
- Current live onboarding blocker: the Clerk environment's configured sign-in/sign-up URLs use `accounts.trustmvs.com`; that hostname currently returns a Cloudflare challenge, while `clerk.trustmvs.com` is API-only. Do not send Erica to alternate emails or ask her to create duplicate accounts. Repair/verify the Clerk account domain before onboarding her.
- The supported temporary signup path is the embedded Clerk form at `https://app.trustmvs.com/login/`; the `/sign-up/` route launches the broken hosted account portal and should not be used for Erica's pilot signup.
- The pending Clerk JWT verification/backend exchange fix was deployed to `/opt/mindvault/mindvault-server` on 2026-08-17 after a backup at `/opt/mindvault/mindvault-server.bak-20260817T165332Z`; health returned 200 and the server connected to PostgreSQL.
- The embedded signup page now accepts the direct workforce URL `https://app.trustmvs.com/login/?tier=workforce`; the targeted UI build was deployed on 2026-08-17 after backing up `/opt/mindvault/ui` to `/opt/mindvault/ui.bak-20260817T165553Z`.
- Live verification confirmed `/login/?tier=workforce` returns 200, the new login bundle stores the workforce tier, and the API health endpoint remains 200. A real Clerk signup/exchange still requires Erica's browser session for end-to-end proof.
- Pilot gate: do not ask Erica to retry until an internal controlled-mailbox signup has completed the real Clerk verification, password creation, `/api/auth/clerk/exchange`, workspace creation, and dashboard redirect flow.
- Controlled test Jay Snover (`jbird2@protonmail.com`) reached Clerk email verification successfully, but the first MindVault exchange failed at user provisioning with PostgreSQL `SQLSTATE 23502` because legacy required `users.username` (and related required identity fields) were omitted.
- The Clerk provisioning insert now populates `username` with a collision-proof `mv_<UUID>` value, first/last name, `role='manager'`, and `must_reset=false`. The corrected binary was deployed on 2026-08-17 with rollback backup `/opt/mindvault/mindvault-server.bak-20260817T171500Z`; health returned 200 after restart.
- Controlled onboarding test passed with Jay Snover: Clerk verification, password/session exchange, MindVault user provisioning, workspace creation, and dashboard access all succeeded. Read-only verification found Jay as a Clerk-linked `manager` and `owner` of the test workspace `jay-snovers-workspace`; no Erica or Next Phase production workspace was created by this test.

## Current campaign requirements

Campaign name:

```text
Toledo Solar Blitz
```

Configuration:

- Region: ZIP 43551.
- Dates: August 17–24, 2026.
- Timezone: America/New_York / Eastern Time.
- Primary product: Solar.
- Secondary product: HVAC.
- Scores hidden.
- No placeholder Solar neighborhood scores.
- Individual neighborhoods are the preferred assignment unit.
- Zones may be assigned when a zone contains multiple neighborhoods or spans multiple days.
- Multiple reps may be approved to work the same neighborhood.
- Initial route ordering should be manager-defined or neutral, not score-driven.
- Property qualification: detached residential.

Detached residential is a qualification requirement, not a neighborhood score. The rep must confirm the observed property type at the door. Supported observed values are:

- Detached residential.
- Attached / multifamily.
- Commercial.
- Other.
- Unknown.

Do not infer detached residential merely from ZIP 43551.

## Work completed in the codebase

### Door-card outcome workflow

In `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`:

- Home cards have a top-row Door outcome control.
- Available outcomes are Not Home, Callback, Book, and Not Interested.
- Selecting an outcome opens the visit form with the address and outcome prefilled.
- The existing home status is refreshed after a visit is saved.
- The map pin uses the shared home status.
- A visible status legend was added below the map.

### Shared map status model

The canonical operational home statuses are:

- `to_knock` — To Knock — blue.
- `retry_not_home` — Retry / Not Home — gray.
- `callback_due` — Callback Due — amber.
- `booked` — Booked — green.
- `not_interested` — Not Interested — red.

A visit changes the shared status. The detailed visit remains attributed to the authenticated rep. This prevents each device from having a conflicting local status.

### Separate homeowner name fields

In `artifacts/sales-outreach/src/components/visit-form.tsx`:

- The former single Contact Name field was replaced with Homeowner First Name and Homeowner Last Name.
- The backend continues to store a combined display name for compatibility.
- Rep identity comes from the authenticated account and is not manually typed into each visit.

### Solar-first visit form

The visit form now includes:

- Product focus: Solar primary, Solar + HVAC, HVAC secondary, Other.
- Solar disposition:
  - Ignored by occupants.
  - Did not qualify.
  - Pitched.
  - Pitched — roof appears good.
  - Callback.
  - Booked.
  - Not interested.
- Homeowner / decision-maker status.
- Roof condition.
- HOA approval status.
- Financing readiness.
- Tree / shade concern.
- Property type, including Detached residential.
- Existing HVAC fields in a visibly secondary section.
- Existing product interest fields.
- Text notes.
- Optional conversation recording.
- Explicit recording-consent workflow remains required.

Do not collect an actual credit score. Store only the conversation-level readiness result.

### Product disposition vs. door status

The previous app screenshot had labels such as Ignored by Occupants, Did Not Qualify, Pitched, and Pitched — Not Bad Roof. These are Solar product dispositions, not additional top-level map statuses.

The accepted mapping is:

- `Ignored by occupants` remains a Solar disposition and maps operationally to `Retry / Not Home` on the map.
- Solar product disposition and shared door status are stored separately.
- HVAC data is not erased when Solar is primary.

### Photo attachments

The existing photo uploader now lets the rep choose a category:

- Deal context.
- Roof.
- Tree / shade.
- Electrical panel / meter.
- Last app used.
- Other.

This supports the requested photo of the prior door-knocking app as well as roof, tree, electrical, and deal evidence.

### Manager home-status override

A manager can correct a team-visible home pin without rewriting visit history.

API:

```text
PATCH /api/manager/homes/:id/status-override
```

Behavior:

- Manager-only authorization is enforced server-side.
- Valid override states are `to_knock`, `retry_not_home`, `callback_due`, `booked`, and `not_interested`.
- Applying an override requires a reason.
- Clearing an override returns the effective status to the latest visit-derived state.
- A rep cannot silently overwrite a manager override.
- The original visits remain immutable history.

Schema:

- `homes.status_override`.
- `homes.status_override_at`.
- `homes.status_override_by_user_id`.
- `homes.status_override_reason`.
- New immutable audit table: `home_status_overrides` in:
  `lib/db/src/schema/home-status-overrides.ts`.

### Campaign score hiding

Solar-targeting campaigns automatically get:

```json
{
  "hideScores": true
}
```

The neighborhood UI hides Knock Score, Score Tier, Score Breakdown, and score-colored prioritization when the active campaign setting has `hideScores: true`.

Campaign creation also now derives a campaign-specific `marketSlug` from the campaign name instead of reusing the old hardcoded Atlanta HVAC slug.

### Detached residential campaign qualification

The campaign API and builder now support:

```text
qualificationProfile: "all_residential" | "detached_residential"
```

The Campaign Builder exposes:

- All residential.
- Detached residential only.

For Toledo, choose Detached residential only. This is explicitly a qualification filter, not a scoring model.

### Manager invite email support

The manager invite flow now accepts:

- First name.
- Last name.
- Email.
- Role: Rep or Manager.

The invite email is stored and displayed with the invite result. The secure redeem URL and short code are still generated.

Current behavior does **not** automatically send email through a provider. The manager must copy/send the secure URL or short code manually. Automatic email delivery is a future enhancement.

The invite database column is nullable for compatibility with legacy invites, but new invite creation validates a proper email address.

### Existing route/assignment capabilities

Already present before this handoff:

- Manager invite/redeem flow.
- Individual rep accounts.
- Seven-day invite expiration.
- Rep-created password with minimum length.
- Neighborhood assignment.
- Primary rep assignment.
- Shared/helper rep approval.
- Pending access requests.
- Zone ownership and zone-to-neighborhood grouping.
- Server-side neighborhood access checks.
- GPS logging and manual address fallback.
- MapLibre street maps.
- Home status pins.
- Neighborhood hulls and zone-colored overlays.
- Parcel matching when parcel data is available.

## Important files

Primary project:

```text
/root/projects/route-blitzer
```

Project instructions:

```text
/root/projects/route-blitzer/docs/claude-cowork/CLAUDE.md
```

Toledo readiness plan:

```text
/root/projects/route-blitzer/docs/plans/2026-08-16-toledo-solar-blitz-readiness.md
```

Product override and map roadmap:

```text
/root/projects/route-blitzer/docs/plans/2026-08-16-toledo-solar-product-override-and-map-roadmap.md
```

Important implementation files:

```text
artifacts/api-server/src/lib/blitz-campaigns.ts
artifacts/api-server/src/lib/home-state.ts
artifacts/api-server/src/routes/blitz-campaigns.ts
artifacts/api-server/src/routes/home-visits.ts
artifacts/api-server/src/routes/homes.ts
artifacts/api-server/src/routes/manager.ts
artifacts/sales-outreach/src/components/visit-form.tsx
artifacts/sales-outreach/src/lib/api.ts
artifacts/sales-outreach/src/pages/campaigns.tsx
artifacts/sales-outreach/src/pages/manager.tsx
artifacts/sales-outreach/src/pages/neighborhood-detail.tsx
artifacts/sales-outreach/src/pages/rep-board.tsx
lib/db/src/schema/home-visits.ts
lib/db/src/schema/homes.ts
lib/db/src/schema/home-status-overrides.ts
lib/db/src/schema/index.ts
lib/db/src/schema/invites.ts
```

## Git/worktree state at handoff

Branch:

```text
feat/blitz-campaign-builder-foundation
```

HEAD at handoff:

```text
a834d3a release: route blitzer MVP boundary and compatibility
```

The current work is not committed. Preserve the existing modifications.

Tracked files modified by this work include:

```text
artifacts/api-server/src/lib/blitz-campaigns.ts
artifacts/api-server/src/lib/home-state.ts
artifacts/api-server/src/routes/blitz-campaigns.ts
artifacts/api-server/src/routes/home-visits.ts
artifacts/api-server/src/routes/homes.ts
artifacts/api-server/src/routes/manager.ts
artifacts/sales-outreach/src/components/visit-form.tsx
artifacts/sales-outreach/src/lib/api.ts
artifacts/sales-outreach/src/pages/campaigns.tsx
artifacts/sales-outreach/src/pages/manager.tsx
artifacts/sales-outreach/src/pages/neighborhood-detail.tsx
artifacts/sales-outreach/src/pages/rep-board.tsx
lib/db/src/schema/home-visits.ts
lib/db/src/schema/homes.ts
lib/db/src/schema/index.ts
lib/db/src/schema/invites.ts
```

There is also a new untracked file:

```text
lib/db/src/schema/home-status-overrides.ts
```

The repository already contained other unrelated untracked session prompts, uploads, research, benchmark files, and planning documents. Do not delete them as part of this task.

## Verification completed

Passed:

```text
pnpm run typecheck
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/sales-outreach run build
pnpm --filter @workspace/api-server exec tsx --test tests/home-state.test.ts
```

The isolated home-state test result was 7/7 passing.

`git diff --check` passed.

The frontend build completes successfully with pre-existing non-blocking sourcemap and bundle-size warnings.

The full DB-backed API suite was attempted but could not run to completion against the currently available local database. The local database is an older/incompatible schema and lacks canonical tables including `workspaces`, `neighborhoods`, and `products`; some tests also require `SESSION_SECRET`. Do not treat those failures as regressions from Slice A. Do not force-push schema changes into the stale local DB without confirming the intended development database.

No production database was modified and no production deployment was performed during this handoff.

## Exact recommended next sequence

Follow these steps in order:

1. Erica’s email is confirmed as `ericat.solar@gmail.com`, and the official company name is confirmed as `Next Phase`.
2. Apply the updated schema through the canonical deployment process.
3. Create the MindVault company/workspace as `Next Phase` only after the canonical MindVault workspace/deployment target is confirmed.
4. Create the Toledo Solar Blitz draft:
   - ZIP 43551.
   - August 17–24, 2026.
   - Solar primary.
   - HVAC secondary.
   - Detached residential qualification.
   - Hidden scores.
5. Confirm Erica and John as managers.
6. Load and verify the 43551 neighborhood data.
7. Add zones only after seeing the actual neighborhood size.
8. Let Erica run the initial 2–3 day Route Blitzer/SalesRabbit comparison pilot before inviting reps.
9. Assign individual neighborhoods.
10. Run the two-device shared-pin test.
11. Begin the small field pilot.

Do not activate before the territory data and manager onboarding are verified.

## Detailed execution guidance for the next session

### Step 1 — collect missing inputs

Ask only for what is still needed:

- Initial rep names and emails.
- Whether John Bird should be created/reconfirmed using `jb@trustmvs.com` in the canonical workspace.
- The approved canonical deployment/database target.
- Whether the first 43551 territory should be loaded from existing verified neighborhood data or a new verified source.

Do not invent neighborhood names, door counts, parcel data, or scores.

### Step 2 — schema/deployment preflight

Before touching a database:

- Inspect the canonical deployment docs/workflows.
- Confirm whether schema auto-apply is enabled for publish.
- Do not use the stale local test database as the production target.
- Do not run destructive `push-force` commands without explicit authorization.
- Confirm that these schema additions are included:
  - Invite email.
  - Home product/qualification fields.
  - Home status override fields.
  - `home_status_overrides` audit table.

### Step 3 — create the campaign draft

Use the Campaign Builder or its API with:

```text
name: Toledo Solar Blitz
region: 43551
startDate: 2026-08-17
endDate: 2026-08-24
timezone: America/New_York
products:
  solar: targeting / primary
  hvac: secondary or offer-only according to the campaign design
qualificationProfile: detached_residential
hideScores: true (automatically set for Solar targeting)
```

Be careful with product roles: the app’s campaign model uses `targeting` and `offer_only`. If HVAC is intended to remain visible as a secondary offer but not drive targeting, use `offer_only` with weight 0. If the campaign model requires HVAC as a secondary targeting product, verify its weight and avoid fabricated Solar scoring.

### Step 4 — managers and invitations

Confirm the canonical workspace/team first. Then:

- Confirm or invite Erica Torres as Manager using her actual email.
- Confirm or invite John Bird as Manager using `jb@trustmvs.com`.
- Do not create duplicate manager accounts.
- The existing local database records are not reliable evidence for the canonical production workspace.
- Use the Manager → Invite member flow for reps.
- Enter rep first name, last name, email, and Rep role.
- Copy the redeem URL or short code manually.

### Step 5 — territory verification

For ZIP 43551:

- Verify matched neighborhood records.
- Verify city/state and coordinates.
- Confirm there is no accidental Atlanta territory mixing.
- Keep scores hidden.
- Use neutral/manual ordering.
- Review the actual neighborhood size before creating zones.
- A zone may contain multiple neighborhoods and can be assigned to a rep for a multi-day effort.
- Individual neighborhoods remain the underlying assignment and authorization units.

### Step 6 — onboarding test

For every initial rep:

1. Manager creates invite by name and email.
2. Rep opens redeem URL.
3. Rep sets their password.
4. Rep signs in.
5. Rep saves the URL to the Safari/Chrome home screen.
6. Rep allows location access.
7. Manager confirms active status.
8. Manager assigns an individual neighborhood.
9. Rep verifies only assigned work is available.

### Step 7 — shared-pin test

Use two rep devices or a rep plus manager session:

1. Rep A selects a home-card outcome.
2. Rep A saves a Not Home visit.
3. Confirm the home becomes Retry / Not Home.
4. Rep B refreshes and sees the same gray pin.
5. Manager applies a Callback Due override with a reason.
6. Confirm both devices see the amber pin after refresh/polling.
7. Rep A logs a later visit.
8. Confirm the manager override remains effective.
9. Manager clears the override.
10. Confirm the pin returns to the latest visit-derived state.
11. Confirm the audit record exists.

### Step 8 — field pilot

Recommended staged pilot:

### Stage 1 — manager-only comparison

- Erica uses Route Blitzer alongside SalesRabbit for 2–3 days.
- John may participate as manager/observer and test the manager workflow.
- No rep invitations yet.
- Use one 43551 territory slice.
- Compare visit speed, GPS/manual address capture, notes, photos, recordings, appointment handling, and status behavior.
- No neighborhood scoring.
- Manual neighborhood/zone assignments only.
- SalesRabbit remains available as the parallel system and fallback.

### Stage 2 — controlled rep onboarding

- After Erica reviews the comparison results, managers invite the first reps by name and email.
- Start with 1–2 reps and a limited 43551 territory slice.
- Run the two-device shared-pin test before expanding the roster.
- Continue manual reconciliation between Route Blitzer and SalesRabbit until the manager approves Route Blitzer as the primary workflow.

Track:

- Invite activation rate.
- Time to log a visit.
- GPS success rate.
- Manual address corrections.
- Duplicate records.
- Incorrect pin colors.
- Solar field completion.
- Detached-residential qualification completion.
- Photo upload success.
- Recording-consent compliance.
- SalesRabbit fallback usage.

## Open questions

1. Erica’s email is confirmed as `ericat.solar@gmail.com`.
2. What are the initial rep names and emails?
3. Which canonical database/deployment target should receive the schema and campaign?
4. Is automatic email delivery desired now, or is manual secure-link sharing sufficient for this test?
5. Which verified source will provide the 43551 neighborhood/territory records?
6. After viewing the actual 43551 neighborhoods, how should they be grouped into zones?
7. Should HVAC be `offer_only` in the Toledo Solar campaign, or a lower-weight secondary targeting product? No HVAC score should be fabricated.
8. What exact language should reps use for homeowner, roof, financing, HOA, and detached-residential qualification?
9. What recording-consent language will Erica approve?
10. Who owns SalesRabbit reconciliation when fallback records must be entered into Route Blitzer?


## Product and map conventions to preserve

- Do not mix product priority with shared door state.
- Do not add every legacy disposition as a new map status.
- Do not expose Atlanta HVAC scores as Toledo recommendations.
- Do not create placeholder Solar scores.
- Do not collect actual credit scores.
- Do not let reps self-assert identity on visit records.
- Preserve per-user authentication and rep attribution.
- Preserve immutable visit history.
- Manager overrides require reasons and audit entries.
- Map precision must be labeled honestly: parcel verified, GPS captured, geocoded estimate, or test/development.
- Aerial imagery, parcel polygons, roof-level precision, clustering, and realtime team updates are later map-quality slices, not blockers for the first field pilot.
- Keep the frontend usable as a list if the map fails.
- Do not deploy or alter production data until scope and target are confirmed.

## Useful commands

From `/root/projects/route-blitzer`:

```bash
pnpm run typecheck
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/sales-outreach run build
pnpm --filter @workspace/api-server exec tsx --test tests/home-state.test.ts
 git diff --check
```

Before any database operation, inspect the environment and deployment instructions. The project instructions explicitly prohibit startup-time DDL and custom production migration scripts; normal schema application should follow the project’s established publish path.

## End state expected from the next session

The next completed milestone is not “full Solar intelligence.” It is a safe, small, verifiable Toledo field test:

- Canonical workspace confirmed.
- Erica and John are managers.
- ZIP 43551 is loaded and verified.
- Scores are hidden.
- Detached-residential qualification is configured.
- Reps can be invited by name and email.
- Individual neighborhoods can be assigned.
- Optional zones can group neighborhoods.
- Reps can log visits quickly.
- Solar qualification and evidence are saved.
- Team members see the same color-coded home status.
- Manager overrides work and are audited.
- SalesRabbit fallback and the 2–3 day parallel comparison pilot are ready.
