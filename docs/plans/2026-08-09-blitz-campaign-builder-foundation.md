# Blitz Campaign Builder Foundation — Detailed Goal/Loop Plan

Date: 2026-08-09
Status: proposed next objective
Repository: `/root/projects/route-blitzer`
Base requirement: include commit `934b7e7` (`feat/market-route-os-template`) or merge that foundation to `main` before starting. Do not deploy automatically.

## 1. Objective

Turn the current Route Erica / Atlanta 10-day prototype into a reusable campaign workflow.

A manager must be able to create a time-bound **Blitz Campaign** by choosing:

- campaign name and objective;
- start and end dates, defaulting to a 10-day window;
- one or more ZIP codes;
- one or more products, initially HVAC, solar, and battery;
- which products drive territory targeting versus which are offer-only/cross-sell products;
- the canonical sales team and the active hired reps participating in the blitz;
- basic capacity assumptions such as doors per rep per day.

The system must preview the eligible territory and data readiness before activation, then scope manager territory, zones, route generation, visits, and results to the active campaign.

The implementation must preserve the existing Atlanta data and workflows and must not invent production scoring inputs for solar or battery.

### North-star CoS objective

The Sales Leader CoS agent is a primary operating interface, not a decorative chat feature. The product objective is for the authenticated leader to complete at least 95% of defined routine team, campaign, territory, route, reporting, and follow-up administration by giving the CoS natural-language text or voice instructions instead of navigating forms.

Define 95% against a versioned admin-task benchmark, not against all leadership work:

- denominator: routine administrative scenarios explicitly supported in the CoS action catalog;
- numerator: scenarios completed from instruction through action receipt without manual UI navigation;
- a required one-step approval for consequential actions still counts as CoS-handled;
- strategic judgment, human coaching conversations, legal/compliance decisions, pricing exceptions, destructive actions, and unsupported external-system work are outside the routine-admin denominator.

Version 1 proof target: at least 19 of 20 representative campaign/team admin scenarios complete end-to-end through both text and voice pathways, with the same authorization, validation, approval, idempotency, and audit behavior as the normal UI/API.

The CoS must use an explicit action registry and the same domain services as the UI/API. The language model may interpret intent and parameters, but it must not issue direct SQL writes or bypass business rules.

## 2. Naming and domain boundaries

Use these terms consistently:

- **Market**: a durable geographic/data configuration, such as Atlanta HVAC.
- **Team**: the sales leader's durable roster of hired reps, independent of any campaign.
- **Blitz Campaign**: a time-bound field-sales initiative, such as “Atlanta HVAC + Solar — August 10-Day Blitz.”
- **Zone**: a rep planning bucket inside a campaign.
- **Route Plan**: one rep’s ordered daily work inside a campaign.
- **Customer Project**: an individual sold job that later moves from sold through installation.

Do not name a blitz campaign `project` in code. Reserve `projects` for sold customer jobs and the installer lifecycle.

Canonical flow:

```text
Market data pool
  + Canonical Team (leader + hired rep roster)
  -> Blitz Campaign (dates + ZIPs + products + selected active team members)
    -> Campaign territory targets and scores
      -> Zones
        -> Daily routes
          -> Home visits
            -> Appointments
              -> Closed-won Customer Project
                -> Installer lifecycle
```

## 3. Product decisions for Version 1

### 3.1 Campaign duration

- Default to 10 calendar days.
- Allow the manager to change the end date.
- Store timezone explicitly.
- Do not assume every campaign is exactly 10 days.

### 3.2 Region selection

- Version 1 supports US ZIP codes.
- Schema/API should use a generic region model so counties and polygons can be added later.
- Validate ZIP format and show how many seeded neighborhoods and estimated doors match each ZIP.
- A ZIP with no verified territory data is allowed in a draft but must display “data required.”

### 3.3 Product selection

Seed an initial product catalog:

- `hvac`
- `solar`
- `battery`

Each selected campaign product has a role:

- `targeting`: affects territory prioritization;
- `offer_only`: offered during the blitz but does not affect targeting.

Version 1 rules:

- At least one product is required.
- At least one product must be `targeting` before activation.
- Multiple targeting products are allowed.
- Each targeting product gets a weight; weights must total 100.
- Offer-only products have no scoring weight.

Example:

```text
HVAC       targeting   70%
Solar      targeting   30%
Battery    offer_only   0%
```

### 3.4 Data honesty

- HVAC can use the existing parcel/tract/door-confirmed model.
- Solar must show partial/unavailable factors until verified solar sources are connected.
- Battery must show partial/unavailable factors until an approved targeting model exists.
- Missing factors remain null and do not silently receive points.
- Every score factor retains a source-veracity label.
- A manager can save a draft when data is incomplete.
- Activation is blocked only when there is no approved targeting model at all; partial models may activate with a visible warning and explicit manager acknowledgement.

### 3.5 Campaign state

Use:

- `draft`
- `data_review`
- `ready`
- `active`
- `paused`
- `completed`
- `archived`

Only one campaign may be `active` per workspace in Version 1. Historical campaigns remain queryable.

### 3.6 Canonical team and rep roster

- A sales leader owns or manages one canonical team in Version 1.
- Hired reps belong to that team independently of campaigns.
- The canonical roster is not recreated for each blitz.
- A campaign belongs to one team and selects participating reps from its roster.
- Team membership status is `active`, `paused`, or `deactivated`.
- Only active team members may be newly added to a campaign or assigned new zones/routes.
- Paused reps remain hired on the canonical roster, retain read-only login access and all historical attribution, but cannot receive new campaign work or perform field mutations until reactivated. Treat this as a sabbatical state.
- Deactivated reps cannot sign in, be added to campaigns, or receive assignments. Their historical visits, appointments, sales, projects, coaching, and campaign results remain intact.
- Changing a rep from active to paused during a live campaign must pause their campaign participation, block new route generation, and create a manager reassignment warning; it must not delete campaign membership or history.
- Changing a rep to deactivated must revoke authentication and all future work eligibility while preserving immutable history.
- User/account identity and team employment status are related but distinct: `users` stores identity/login, while `team_memberships` stores role and roster status.

### 3.7 Existing Atlanta data

Backfill current Route Erica data into:

- one default workspace;
- one canonical Route Erica sales team with Erica as leader/manager;
- all existing hired reps as team memberships with an appropriate backfilled status;
- one default market;
- one historical/active campaign named clearly as the original Atlanta prototype;
- HVAC as targeting product;
- existing ZIP codes as campaign regions.

Do not delete or recreate current neighborhoods, zones, routes, visits, appointments, or jobs.

## 4. Scope boundary for this objective

### Included

- workspace and canonical-team seams for campaign ownership;
- durable team roster with active, paused, and deactivated rep states;
- product catalog;
- campaign schema and lifecycle;
- ZIP and product selection;
- campaign data-readiness preview;
- campaign target membership and campaign-specific scores;
- campaign selector in the manager UI;
- campaign-scoped territory and zone views;
- campaign-scoped route generation;
- automatic campaign attribution on new visits;
- campaign-level performance summary;
- CoS-ready domain services and action registry for team/campaign administration;
- leader CoS text and voice instruction surface for the Version 1 admin-action catalog;
- action preview, risk-based approval, idempotency, receipts, and audit history;
- migration/backfill of existing Route Erica records;
- API and integration tests;
- updated product documentation.

### Explicitly excluded

- installer partner API;
- sold-customer `projects` table;
- organizations and many-to-many installer relationships;
- CRM connectors;
- cross-workspace billing;
- manager-drawn polygons;
- automatic acquisition of new county parcel data;
- a finished solar or battery score model without verified data;
- ad/flyer campaign management;
- full weighted route optimization rewrite;
- autonomous execution of consequential actions without leader confirmation;
- unrestricted general-purpose agent access to the database or shell;
- production deployment without explicit approval.

## 5. Proposed data model

### 5.1 `workspaces`

Small tenant seam now; organization hierarchy follows before installer integration.

```text
id
name
slug
vertical_label
country_code
state_code nullable
timezone
active_blitz_campaign_id nullable
created_at
updated_at
```

Version 1 has one backfilled Route Erica workspace, but every new campaign belongs to a workspace.

### 5.2 `teams`

The team is canonical and exists outside campaigns.

```text
id
workspace_id
name
slug
leader_user_id
status                          active | paused | archived
created_at
updated_at
```

Version 1 requires one team per campaign. The schema should not prevent a workspace from having multiple teams later.

### 5.3 `team_memberships`

```text
id
team_id
user_id
role                            leader | manager | rep
status                          active | paused | deactivated
hired_at
status_changed_at
paused_at nullable
deactivated_at nullable
status_reason nullable
created_at
updated_at
```

Constraints and behavior:

- unique team + user;
- no hard delete for a member with operational history;
- the leader is an active team member;
- only active members are eligible for new campaign selection, zones, and routes;
- pause/deactivate transitions run through one service that applies roster, campaign-participation, assignment, and authentication consequences.

Add an append-only `team_member_status_events` table in this slice:

```text
id
team_membership_id
from_status nullable
to_status
reason nullable
changed_by_user_id
changed_at
```

This distinguishes durable roster state from temporary campaign participation and gives the leader an auditable hiring/roster history.

### 5.4 `products`

```text
id
code unique                     hvac | solar | battery
name
category
status                          active | inactive
metadata jsonb
created_at
updated_at
```

Use stable product IDs in relationships; do not store comma-separated product strings.

### 5.5 `blitz_campaigns`

```text
id
workspace_id
team_id
market_slug
name
slug
objective nullable
status
timezone
start_date
end_date
target_doors_per_rep_day nullable
settings jsonb
created_by_user_id
activated_at nullable
completed_at nullable
created_at
updated_at
```

Constraints:

- end date must be on or after start date;
- unique workspace + slug;
- partial unique index: one active campaign per workspace.

### 5.6 `blitz_campaign_regions`

```text
id
blitz_campaign_id
region_type                     zip for Version 1
region_value                    e.g. 30084
state_code
country_code default US
created_at
```

Constraint: unique campaign + region type + region value.

### 5.7 `blitz_campaign_products`

```text
id
blitz_campaign_id
product_id
role                            targeting | offer_only
weight                          integer 0..100
score_profile_key nullable
created_at
updated_at
```

Constraints:

- unique campaign + product;
- offer-only weight must be zero;
- targeting weights total 100, enforced in service validation.

### 5.8 `blitz_campaign_members`

```text
id
blitz_campaign_id
team_membership_id
campaign_role                   manager | rep
participation_status            selected | paused | removed
joined_at
removed_at nullable
```

Campaign membership is temporary participation, not employment/roster truth. The creator can default to the team leader and active reps can be preselected, but membership must be explicit. A selected campaign member is eligible only while the referenced canonical team membership remains active.

### 5.9 `blitz_campaign_targets`

Campaign membership/projection over existing neighborhoods.

```text
id
blitz_campaign_id
neighborhood_id
status                          eligible | selected | excluded | completed
combined_score nullable
score_tier nullable
score_model_version nullable
score_breakdown jsonb
source_readiness jsonb
included_at
updated_at
```

Constraints:

- unique campaign + neighborhood.

Do not overwrite `neighborhoods.knock_score` when a campaign uses a different product mix. The existing neighborhood score can remain the legacy/default market score during migration.

### 5.10 `blitz_campaign_target_product_scores`

```text
id
blitz_campaign_target_id
product_id
score nullable
score_tier nullable
weight
score_breakdown jsonb
source_readiness jsonb
model_version
calculated_at
```

This lets the system explain:

```text
Neighborhood combined score: 82
- HVAC: 88 x 70%
- Solar: 68 x 30%
- Battery: offer-only, not scored
```

### 5.11 Existing-table changes

Add nullable `blitz_campaign_id`, then backfill before making required where safe:

- `zones`
- `route_plans`
- `home_visits`

Recommended downstream analytics attribution, nullable in this objective:

- `appointments.blitz_campaign_id`
- future customer `projects.blitz_campaign_id`

Add `rep_user_id` to `route_plans` as part of this work if migration risk is acceptable; retain `rep_name` for compatibility until a later cleanup.

### 5.12 Zone membership constraint

The current `zone_neighborhoods_neighborhood_uq` allows a neighborhood in only one zone globally. Historical campaigns require campaign-scoped membership.

Recommended change:

- add `blitz_campaign_id` to `zone_neighborhoods`;
- replace global unique neighborhood constraint with unique `(blitz_campaign_id, neighborhood_id)`;
- retain unique `(zone_id, neighborhood_id)`;
- validate zone and membership campaign IDs match.

### 5.13 CoS conversations, commands, approvals, and receipts

Persist an auditable command lifecycle. Suggested tables:

```text
cos_threads
- id
- workspace_id
- team_id
- leader_user_id
- channel                         text | voice
- created_at
- updated_at

cos_messages
- id
- thread_id
- actor                           leader | cos | system
- content
- transcript_source nullable
- created_at

cos_commands
- id
- thread_id
- requested_by_user_id
- action_key
- interpreted_parameters jsonb
- risk_class                      read | low | consequential | forbidden
- status                          interpreted | awaiting_confirmation | executing | completed | failed | cancelled
- idempotency_key
- source_message_id
- created_at
- updated_at

cos_approvals
- id
- command_id
- decision                        approved | rejected
- decided_by_user_id
- decided_at

cos_action_runs
- id
- command_id
- status
- result jsonb
- error nullable
- started_at
- finished_at

cos_action_receipts
- id
- command_id
- summary
- affected_entities jsonb
- undo_action_key nullable
- created_at
```

Voice and text must converge after transcription into the same `cos_commands` pipeline. Store the transcript used for interpretation and show it to the leader before consequential execution.

Risk policy:

- `read`: summaries, lookups, previews; execute immediately.
- `low`: reversible draft/admin changes; execute immediately with a receipt.
- `consequential`: roster status changes, campaign activation/completion, live reassignment, bulk route changes; require explicit leader confirmation.
- `forbidden`: destructive history deletion, bypassing permissions, unsupported legal/pricing/compliance decisions, raw database/shell access; refuse and explain.

Every completed or failed action must produce an audit record. Repeated voice/text submissions with the same idempotency key must not duplicate the mutation.

## 6. Campaign score and data-readiness model

Create a product scoring adapter interface rather than branching on products throughout route code.

Conceptual interface:

```ts
type ProductTargetingAdapter = {
  productCode: string;
  profileKey: string;
  version: string;
  auditRegion(region: CampaignRegion): Promise<DataReadiness>;
  scoreNeighborhood(neighborhoodId: number): Promise<ProductScore>;
};
```

Initial adapters:

- `hvac`: wraps the existing parcel/tract/condition scoring model;
- `solar`: returns only verified available factors and explicit unavailable fields;
- `battery`: returns approved factors if any, otherwise no targeting model/data-required.

Combined score:

```text
sum(product score x targeting weight)
```

Rules:

- only products with an approved targeting adapter contribute;
- never treat unavailable as zero without labeling it;
- combined score response includes coverage/confidence/readiness;
- UI shows source badges and factor granularity.

## 7. API scope

All team and campaign writes require leader/manager access.

### Canonical team roster

```text
GET   /api/teams/current
GET   /api/teams/:teamId/members
PATCH /api/teams/:teamId/members/:teamMembershipId
```

The member patch supports role and roster-status transitions with an optional reason. It never deletes history.

Existing invite creation/redemption must be made team-aware:

- invite belongs to a team;
- redeeming a rep invite creates a `user` plus active `team_membership`;
- pausing a member preserves read-only login access, displays a paused/sabbatical notice, and blocks campaign, route, visit, appointment, and other operational mutations;
- deactivating a membership deactivates the account for this single-team Version 1 and revokes the session;
- reactivation is an explicit manager action and writes a status event.

### Sales Leader CoS command surface

```text
POST /api/cos/threads
GET  /api/cos/threads/:threadId
POST /api/cos/threads/:threadId/messages
POST /api/cos/voice/transcribe
POST /api/cos/commands/:commandId/confirm
POST /api/cos/commands/:commandId/cancel
GET  /api/cos/commands/:commandId/receipt
GET  /api/cos/action-catalog
```

All endpoints require an authenticated leader/manager in the command's team/workspace. Voice transcription returns text into the same message/command interpreter used by typed input.

Initial CoS action catalog must cover at least:

- summarize team roster and status;
- list active/paused/deactivated reps;
- pause or reactivate a rep, with confirmation;
- create and edit a draft campaign;
- set campaign dates, objective, ZIPs, products, roles, and weights;
- add/remove eligible campaign participants;
- preview data readiness and capacity;
- build/rebuild campaign targets;
- activate, pause, or complete a campaign, with confirmation;
- summarize campaign performance and risks;
- assign/reassign zones or routes, with confirmation when live/bulk;
- generate route plans for eligible reps/dates;
- identify overdue callbacks, appointments, and reassignment needs.

The CoS API invokes shared domain services. Do not implement a second set of business rules inside prompts or tool handlers.

### Product catalog

```text
GET /api/products
```

### Campaign CRUD

```text
GET    /api/blitz-campaigns
POST   /api/blitz-campaigns
GET    /api/blitz-campaigns/:id
PATCH  /api/blitz-campaigns/:id
```

Create body:

```json
{
  "name": "Atlanta HVAC + Solar August Blitz",
  "teamId": 1,
  "objective": "Book qualified HVAC inspections and identify solar opportunities",
  "startDate": "2026-08-17",
  "endDate": "2026-08-26",
  "timezone": "America/New_York",
  "regions": [
    { "type": "zip", "value": "30084", "stateCode": "GA" },
    { "type": "zip", "value": "30087", "stateCode": "GA" }
  ],
  "products": [
    { "code": "hvac", "role": "targeting", "weight": 70 },
    { "code": "solar", "role": "targeting", "weight": 30 },
    { "code": "battery", "role": "offer_only", "weight": 0 }
  ],
  "teamMemberIds": [4, 7, 9],
  "targetDoorsPerRepDay": 85
}
```

### Preview and readiness

```text
POST /api/blitz-campaigns/:id/preview
```

Return:

- matched ZIPs;
- missing ZIP data;
- matched neighborhoods;
- eligible neighborhoods;
- estimated doors;
- estimated rep-days;
- per-product source readiness;
- score distribution;
- warnings and blockers.

### Build targets

```text
POST /api/blitz-campaigns/:id/build-targets
```

Behavior:

- filter neighborhoods by campaign ZIPs;
- run selected targeting adapters;
- write campaign target/product-score rows;
- remain idempotent for the same model version;
- do not mutate visits or current field state.

### Activate/pause/complete

```text
POST /api/blitz-campaigns/:id/activate
POST /api/blitz-campaigns/:id/pause
POST /api/blitz-campaigns/:id/complete
```

Activation must validate:

- dates;
- at least one region;
- at least one targeting product;
- targeting weights total 100;
- selected canonical team members, all currently active;
- built targets;
- acknowledged readiness warnings.

### Active campaign

```text
GET /api/blitz-campaigns/active
```

Rep response contains only campaigns where the rep is an active member.

### Campaign-scoped territory and routes

Add campaign ID to existing manager/route APIs or create nested endpoints. Preferred explicit endpoints:

```text
GET  /api/blitz-campaigns/:id/territory
GET  /api/blitz-campaigns/:id/zones
POST /api/blitz-campaigns/:id/routes/generate
GET  /api/blitz-campaigns/:id/routes
GET  /api/blitz-campaigns/:id/summary
```

The existing `/routes/generate` can remain temporarily as a compatibility wrapper that resolves the active campaign.

## 8. Required route-generation changes

Current route generation has global assumptions that must move behind campaign configuration:

- score threshold `>= 70`;
- median home value `<= 300000`;
- exactly three neighborhoods per day;
- two-day generation;
- global “already assigned” dedup;
- compile-time Atlanta target ZIPs;
- route ownership by rep name.

Version 1 campaign behavior:

- candidate set comes from `blitz_campaign_targets`;
- target ZIPs come from campaign regions;
- score threshold/profile comes from campaign settings;
- assigned-route dedup is scoped to campaign;
- recent-knock suppression remains global safety truth so a home/neighborhood is not accidentally re-knocked because it appears in another campaign;
- route date must fall within campaign dates;
- rep must have both an active canonical team membership and selected campaign participation;
- existing two-day generation may remain as the internal planning cadence, but cannot generate beyond campaign end date;
- route plan stores campaign ID and rep user ID.

## 9. Frontend workflow

Create:

```text
/campaigns
/campaigns/new
/campaigns/:id
```

Add manager navigation label:

```text
Blitz Campaigns
```

### Wizard steps

1. **Basics**
   - Name
   - Objective
   - Start/end dates
   - Timezone

2. **Region**
   - State
   - ZIP multi-select/manual entry
   - Matching neighborhood and estimated-door preview
   - Missing-data warning

3. **Product mix**
   - HVAC, solar, battery
   - Targeting or offer-only
   - Targeting weights

4. **Data readiness**
   - Verified factors
   - Proxy/tract factors
   - Unavailable factors
   - Blocking issues
   - Manager acknowledgement for partial data

5. **Team and capacity**
   - Canonical team summary
   - Active hired-rep selection
   - Paused reps displayed as unavailable with their status
   - Deactivated reps excluded from new selection but retained in historical campaign views
   - Doors per rep per day
   - Estimated capacity versus available doors

6. **Review and create**
   - Summary
   - Create as draft
   - Build targets

7. **Activation review**
   - Preview territory and score distribution
   - Activate campaign

### Global campaign selector

Manager layout should show the active campaign and allow switching to historical campaigns.

Rep layout should show the campaign they are currently working and its date range/product mix.

### Leader CoS text and voice interface

Add a persistent leader-only CoS command surface accessible from every manager page:

- typed instruction input;
- push-to-talk/record voice instruction;
- visible transcription;
- interpreted action plan with parameters;
- validation errors or clarification when genuinely required;
- explicit confirmation card for consequential actions;
- progress state;
- completion/failure receipt with affected entities;
- link to audit history;
- suggested routine commands based on current context.

The leader should be able to say or type instructions such as:

```text
“Create a 10-day Atlanta blitz starting August 17 for ZIPs 30084 and 30087. Target HVAC at 70 percent and solar at 30 percent, with battery as an offer-only product. Add every active rep except Maya.”

“Pause Devon while he is on sabbatical and move his unstarted routes to Luis.”

“Give me today’s campaign risks and tell me which callbacks or appointments need action.”
```

The interface must preview what it understood before consequential execution. Voice is an input mode to the same command system, not a separate agent implementation.

### Territory page

Replace compile-time `MARKET_ZIPS` use with campaign regions.

Manager view shows:

- campaign status and dates;
- selected product mix;
- ZIPs;
- data-readiness warning badge;
- campaign-specific score/tier;
- zones and rep ownership;
- available, assigned, visited, and remaining doors.

## 10. Campaign metrics

Add `GET /api/blitz-campaigns/:id/summary` using campaign-attributed activity.

Version 1 summary:

- campaign day number and days remaining;
- participating canonical team members and their campaign participation status;
- ZIPs and products;
- selected neighborhoods;
- estimated doors;
- doors visited;
- conversations;
- callbacks;
- appointments booked;
- book rate;
- closed-won count when attributable;
- sold value when attributable;
- results by rep;
- results by ZIP;
- results by product only when a product was explicitly associated with the visit/appointment; do not infer product outcome from campaign membership alone.

This last rule implies a small visit-form addition:

- `productsDiscussed` or a normalized visit-product relationship;
- `primaryInterestProductId` nullable.

Recommended normalized table:

```text
home_visit_products
- home_visit_id
- product_id
- interest_level nullable
- result nullable
```

Do not label every campaign visit an HVAC/solar/battery lead merely because those products were available.

## 11. Migration and compatibility strategy

1. Create new tables and seed product catalog.
2. Create default Route Erica workspace.
3. Create backfill Atlanta prototype campaign.
4. Attach current ZIPs and HVAC targeting product.
5. Backfill current users into the canonical team with active/paused/deactivated membership status.
6. Attach active team memberships to the campaign; do not attach paused or deactivated memberships to new work.
7. Backfill zones and zone memberships to campaign.
8. Backfill existing route plans to campaign.
9. Backfill visits where appropriate; preserve null when attribution is not defensible.
10. Keep old endpoints functioning through active-campaign resolution.
11. Add new manager campaign UI.
12. Remove compile-time ZIP filtering only after campaign endpoints work.

Migration must be rerunnable or guard against duplicate backfill rows.

## 12. Security and authorization

- Campaign creation/update/activation: manager only.
- Rep can read only campaigns where they are a member.
- Rep route generation can target only themselves unless manager.
- Campaign ID from URL/body must be checked against session workspace.
- Do not trust `repName` from request body when authenticated user ID exists.
- Avoid introducing “workspace ID accepted from client” as authorization; derive workspace from the session/user.
- CoS instructions are authorized as the authenticated leader who issued them; the agent receives no independent superuser authority.
- CoS commands must pass the same team/workspace scope, roster status, validation, and mutation services as UI/API calls.
- Consequential CoS actions require an approval bound to the exact interpreted parameters; changing parameters invalidates approval.
- Voice transcription must be displayed to the leader, and raw audio retention must follow explicit workspace privacy settings.
- Prompt/tool handlers must not receive raw database or shell mutation capability.
- Full organization-level tenant isolation is the next foundation before external installer credentials are issued.

## 13. Implementation tasks for the goal loop

### Task 0 — Branch and baseline

- Preserve current untracked Georgia research files.
- Start a new feature branch from commit `934b7e7` or from `main` after the market-template PR merges.
- Record baseline `pnpm run typecheck` and relevant tests.
- No deployment.

Acceptance:

- baseline passes;
- no unrelated files included.

### Task 1 — Schema and migration

Create:

- `lib/db/src/schema/workspaces.ts`
- `lib/db/src/schema/teams.ts`
- `lib/db/src/schema/team-memberships.ts`
- `lib/db/src/schema/team-member-status-events.ts`
- `lib/db/src/schema/cos-threads.ts`
- `lib/db/src/schema/cos-commands.ts`
- `lib/db/src/schema/cos-action-runs.ts`
- `lib/db/src/schema/products.ts`
- `lib/db/src/schema/blitz-campaigns.ts`
- `lib/db/src/schema/blitz-campaign-regions.ts`
- `lib/db/src/schema/blitz-campaign-products.ts`
- `lib/db/src/schema/blitz-campaign-members.ts`
- `lib/db/src/schema/blitz-campaign-targets.ts`
- `lib/db/src/schema/home-visit-products.ts`

Modify:

- schema exports;
- zones/zone memberships;
- route plans;
- home visits;
- appointments if low-risk attribution is included.

Add a deterministic migration/backfill.

Acceptance:

- constraints pass;
- canonical team membership status transitions are auditable;
- paused/deactivated reps retain history but are ineligible for new campaign work;
- one active campaign per workspace;
- existing records preserved;
- backfill rerun does not duplicate records.

### Task 2 — Product adapters and readiness service

Create a campaign targeting service and product adapter interface.

Acceptance:

- HVAC adapter uses existing scoring facts;
- solar/battery report unavailable facts honestly;
- combined score is deterministic;
- no null factor silently earns points;
- unit tests cover weighting and readiness blockers.

### Task 3 — Canonical team and campaign API

Implement team roster/status endpoints plus product list, campaign CRUD, preview, target build, and lifecycle endpoints. Make the existing invite redemption flow create an active membership in the invite's canonical team.

Acceptance:

- manager can create the sample multi-product campaign;
- manager can view active, paused, and deactivated hired reps on the canonical team;
- manager can pause/reactivate/deactivate a rep without deleting history;
- invalid dates/ZIPs/weights fail clearly;
- activation blockers are explicit;
- paused/deactivated reps cannot be added to new campaign work;
- rep cannot create or activate;
- workspace/campaign scope enforced.

### Task 4 — Campaign-scoped territory and zones

Attach existing zones to campaigns and update manager territory data.

Acceptance:

- active campaign shows only selected ZIPs/targets;
- historical campaign can still be opened;
- zone owner synchronization remains transactional;
- same neighborhood can participate in historical campaigns without violating membership constraints.

### Task 5 — Campaign-scoped routes

Update route generation and route queries.

Acceptance:

- route date must be inside campaign window;
- candidate targets come from campaign targets;
- only selected campaign members whose canonical team membership is active receive routes;
- campaign route dedup is scoped correctly;
- global recent-knock suppression remains intact;
- existing Atlanta route behavior still works through backfilled campaign.

### Task 6 — Team roster and Campaign Builder UI

Adapt the current manager user surface into a canonical Team/Roster view, then build the campaign wizard, campaign list/detail, active campaign selector, and readiness preview.

Acceptance:

- manager completes the full sample workflow without database/manual config;
- team roster independently shows every hired rep and active/paused/deactivated status;
- campaign rep selector is sourced from that roster and permits only active reps;
- responsive mobile/tablet/desktop;
- incomplete product data is clearly labeled;
- draft can be saved and resumed;
- activation requires explicit review.

### Task 7 — Visit product attribution and campaign summary

Add product capture to visit flow and campaign analytics.

Acceptance:

- new visit automatically receives active campaign ID;
- rep explicitly records discussed/interest products;
- campaign summary does not infer product interest from selected campaign products;
- summary filters by campaign and rep correctly.

### Task 8 — Sales Leader CoS text/voice admin vertical slice

Build the explicit CoS action registry, shared-domain-service adapters, text and voice instruction surface, command interpretation/preview, risk classification, confirmation flow, receipts, audit history, and benchmark harness.

Acceptance:

- text and voice resolve into the same command pipeline;
- language-model output is validated into registered typed actions;
- no action performs direct SQL or bypasses existing services;
- read and low-risk actions execute with receipts;
- consequential actions require exact-parameter confirmation;
- forbidden actions are refused;
- duplicate command/idempotency submissions do not duplicate mutations;
- leader can complete the defined campaign/team admin scenarios without manual form navigation;
- Version 1 benchmark passes at least 19 of 20 representative scenarios through text and independently through voice;
- all command outcomes are auditable.

### Task 9 — Verification and documentation

Run:

```bash
pnpm run typecheck
pnpm run build
```

Run new API integration tests plus existing route, zones, assignments, visits, appointments, jobs, coaching, and auth suites that can be executed in the test environment.

Manual browser proof:

1. Leader opens the canonical Team/Roster and sees hired reps with status.
2. Leader pauses one rep and confirms that rep remains visible but unavailable for new work.
3. Manager creates “Atlanta HVAC + Solar August Blitz.”
4. Adds ZIPs 30084 and 30087.
5. Selects HVAC 70%, solar 30%, battery offer-only.
6. Sees readiness and source-veracity warnings.
7. Selects active team members and capacity; paused/deactivated members cannot be selected.
8. Builds campaign targets.
9. Activates campaign.
10. Territory view filters to campaign targets.
11. Active rep sees campaign and generates an in-window route.
12. Rep logs a visit and explicitly records product interest.
13. Manager sees campaign summary update.
14. Pausing a participating rep blocks new routes and creates a reassignment warning without deleting history.
15. Historical Route Erica data still renders.
16. Leader creates the same draft campaign through a typed CoS instruction and receives a receipt.
17. Leader repeats a supported admin instruction by voice, verifies the transcript, and receives the same result semantics.
18. CoS previews and requests confirmation before pausing a rep or activating a campaign.
19. Duplicate submission does not duplicate the mutation.
20. CoS admin benchmark passes at least 19 of 20 scenarios for text and at least 19 of 20 for voice.

No deploy without explicit approval.

## 14. Definition of done

The goal is complete only when all of these are true:

1. Leader has one canonical team with a durable hired-rep roster.
2. Team membership supports active, paused, and deactivated without deleting history.
3. Paused/sabbatical reps retain read-only access while operational mutations are blocked.
4. Manager can create a blitz campaign from dates, ZIPs, products, and active team members in the UI.
5. Campaign membership references canonical team membership rather than redefining the rep roster.
6. Paused/deactivated reps are ineligible for new campaign assignments and routes.
7. Products support targeting versus offer-only roles.
8. Multi-product score weighting is explicit and explainable.
9. Data readiness is visible by product and region.
10. Missing solar/battery data is never fabricated.
11. Campaign targets are stored independently of the legacy neighborhood score.
12. Territory and zones are campaign-scoped.
13. Routes are generated only from campaign targets, within campaign dates, and for eligible team members.
14. New visits are attributed to the active campaign.
15. Product interest is explicitly captured rather than inferred.
16. Campaign summary reports field and sales outcomes.
17. CoS action registry invokes shared typed domain services rather than direct database/shell mutations.
18. Leader can issue supported admin instructions through text and voice with equivalent validated behavior.
19. Consequential actions require exact-parameter confirmation and every action produces an audit/receipt.
20. CoS benchmark completes at least 19 of 20 defined routine-admin scenarios without manual UI navigation through text and independently through voice.
21. Existing Route Erica records and workflows remain usable through a backfilled canonical team and campaign.
22. Typecheck, build, tests, and manual browser verification pass.
23. No production deployment occurs automatically.

## 15. Follow-on objectives

### Objective 2 — Organization and multi-workspace platform foundation

- organizations;
- organization memberships;
- multiple teams per workspace and durable market records;
- workspace-scoped authentication and authorization across every table/query;
- multiple sales companies and states;
- MVS operator/admin view.

### Objective 3 — Canonical sold customer projects

- customer `projects` table;
- append-only `project_events`;
- project state projection;
- closed-won conversion from Route Blitzer;
- originating campaign/rep/closer attribution;
- replace fixed internal install assumptions with configurable lifecycle templates.

### Objective 4 — Installer Integration Hub

- installer organizations and sales-installer relationships;
- scoped partner credentials;
- idempotent project-event API;
- raw-to-canonical status mapping;
- integration health/replay;
- first sandbox installer.

### Objective 5 — MVS leadership and coaching integration

- cross-campaign dashboard;
- sold-to-installed reporting;
- installer performance;
- evidence-backed rep coaching;
- expand the CoS action catalog across customer projects and installer administration while preserving approval boundaries;
- responsibility classification for rep, installer, customer, financing, permit, equipment, and external blockers.

## 16. Copy/paste goal-loop objective

```text
OBJECTIVE: Build the first production-quality Blitz Campaign Builder foundation in /root/projects/route-blitzer.

A sales leader must have one canonical team with a durable roster of hired reps whose team-membership status is active, paused, or deactivated. Campaigns must belong to that team and select temporary participants from its active memberships; they must never redefine or delete the canonical roster. Paused and deactivated reps retain all historical attribution but cannot receive new campaign assignments or routes.

A manager must be able to create and activate a time-bound blitz campaign from the UI by selecting a name/objective, date range (default 10 days), one or more ZIP codes, one or more products (HVAC, solar, battery), targeting versus offer-only product roles, targeting weights, active canonical team members, and capacity. The app must preview matched territory and per-product data readiness, build campaign-specific neighborhood targets/scores without overwriting the legacy market score, scope zones and route generation to the campaign, attribute new visits to the active campaign, explicitly capture product interest, and show a campaign summary.

The Sales Leader CoS agent is a primary operating interface. The leader must be able to complete at least 95% of a versioned routine-admin benchmark through natural-language text or voice instructions without manual form navigation. Build an explicit typed action registry that calls the same domain services as the UI/API, converges voice and text into one validated command pipeline, classifies risk, requires confirmation for consequential actions, enforces idempotency and authorization, and produces receipts/audit history. Prove at least 19 of 20 representative scenarios through text and independently through voice. Never give the language model direct SQL, shell, or permission-bypass authority.

Preserve and backfill the existing Route Erica/Atlanta data. Use source-veracity labels and never fabricate solar or battery targeting inputs. Keep existing field, auth, appointments, jobs, and coaching behavior working. Start from commit 934b7e7 or main after that market-template foundation merges. Preserve unrelated untracked Georgia research files. Do not deploy automatically.

Follow docs/plans/2026-08-09-blitz-campaign-builder-foundation.md. Work task-by-task, run real migrations/tests/builds, repair failures, and stop only when the Definition of Done and browser proof are satisfied or a genuine blocker is documented with evidence.
```
