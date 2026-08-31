# New Session Prompt — Blitz Campaign Builder Foundation

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Build the first production-quality Blitz Campaign Builder foundation in:

/root/projects/route-blitzer

Follow the authoritative implementation plan:

/root/projects/route-blitzer/docs/plans/2026-08-09-blitz-campaign-builder-foundation.md

Do not stop at planning or scaffolding. Work task-by-task until the Definition of Done in that plan is satisfied with real migrations, tests, builds, and browser verification, or until a genuine external blocker is documented with evidence. Do not deploy to production automatically.

PRODUCT CONTEXT

Route Blitzer began as a 10-day Atlanta prototype for Erica’s field sales team. It now contains territory scoring, zones, daily routes, door/home state, callbacks, appointments, closer workflows, closed-won jobs, site surveys, installation stages, and coaching agents.

We are turning that one-off prototype into a reusable Market Route OS and MVS Field Sales Leadership platform.

Use these domain terms consistently:

- Market: durable geography and verified data configuration.
- Canonical Team: the sales leader’s durable roster of hired reps, independent of campaigns.
- Blitz Campaign: a time-bound field-sales initiative configured by dates, ZIP codes, products, and selected active team members.
- Zone: a rep planning bucket inside a campaign.
- Route Plan: one rep’s ordered daily work inside a campaign.
- Customer Project: one individual closed-won customer job progressing from sold through installation.

Do not call a Blitz Campaign a project in code. Reserve `projects` for sold customer jobs and the later installer lifecycle.

Canonical flow:

Market data pool
  + Canonical Team
  -> Blitz Campaign
    -> Campaign territory targets and product scores
      -> Zones
        -> Daily routes
          -> Home visits
            -> Appointments
              -> Closed-won Customer Project
                -> Installer lifecycle

LOCKED SALES LEADER CoS NORTH STAR

The Sales Leader CoS agent is a primary operating interface, not a decorative chat feature. A key product objective is that the sales leader can complete at least 95% of defined routine administration by sending natural-language text or voice instructions to the CoS instead of manually navigating forms.

Measure the 95% target against a versioned routine-admin benchmark:

- denominator: supported routine team, campaign, territory, route, reporting, callback, and appointment admin scenarios in the CoS action catalog;
- numerator: scenarios completed from instruction through action receipt without manual UI navigation;
- one-step confirmation for a consequential action still counts as handled by the CoS;
- strategic judgment, human coaching, pricing exceptions, legal/compliance decisions, destructive history changes, and unsupported external systems are outside the routine-admin denominator.

Version 1 must prove at least 19 of 20 representative scenarios end-to-end through text and independently at least 19 of 20 through voice.

Voice and text are two input modes to one command pipeline:

voice -> transcription -> interpreted typed action -> validation -> risk policy -> confirmation if required -> shared domain service -> receipt/audit

The CoS must:

- use an explicit typed action registry;
- call the same domain services as the UI/API;
- validate interpreted parameters;
- enforce team/workspace permissions;
- classify action risk;
- request explicit confirmation for consequential actions;
- support idempotency so duplicate voice/text submissions do not duplicate work;
- produce completion/failure receipts and an audit trail;
- never receive direct SQL, shell, permission-bypass, or unrestricted mutation authority.

Initial action catalog must cover team roster/status summaries, campaign draft creation/editing, ZIP/product/weight configuration, active-rep selection, readiness/capacity previews, target builds, campaign activation/pause/completion, campaign summaries/risks, zone/route assignment and generation, and overdue callback/appointment/reassignment summaries.

LOCKED CANONICAL TEAM MODEL

A sales leader has one canonical team in Version 1. Hired reps belong to this team independently of campaigns.

Separate these concepts:

1. `users` stores account/login identity.
2. `team_memberships` stores durable roster role and employment status.
3. `blitz_campaign_members` stores temporary campaign participation and references `team_membership_id`.

Canonical team-member statuses:

- `active`
- `paused`
- `deactivated`

Required behavior:

ACTIVE
- Hired and available.
- Can log in.
- Can be selected for campaigns.
- Can receive zones and routes.
- Can perform field work and operational mutations.

PAUSED
- Still hired and visible on the canonical roster.
- Treat as a sabbatical state.
- Retains read-only login access.
- Must see a clear paused/sabbatical notice.
- Retains all historical campaigns, routes, visits, appointments, sales, projects, coaching, and performance attribution.
- Cannot be newly selected for campaign work.
- Cannot receive new zones or routes.
- Cannot generate routes, log/edit visits, change appointments, or perform other field/operational mutations.
- If paused during an active campaign, preserve campaign membership/history but set participation to paused, block new work, and create a manager reassignment warning.
- Reactivation is an explicit leader/manager action.

DEACTIVATED
- Cannot log in.
- Cannot be selected for campaigns or receive assignments.
- Must never be hard-deleted when operational history exists.
- Historical attribution remains intact.
- Reactivation, if supported, must be explicit and audited.

Campaign removal is not employment status. Removing a rep from one campaign must not pause/deactivate the rep or remove them from the canonical team.

All team status transitions must create append-only `team_member_status_events` with actor, old status, new status, reason, and timestamp.

BLITZ CAMPAIGN VERSION 1

A leader/manager must be able to create and activate a campaign from the UI using:

- canonical team;
- campaign name and objective;
- start/end dates, defaulting to a 10-day window;
- timezone;
- one or more US ZIP codes;
- one or more products, initially HVAC, solar, and battery;
- product role: `targeting` or `offer_only`;
- targeting-product weights totaling 100;
- selected active canonical team members;
- doors-per-rep-per-day capacity.

Example product mix:

HVAC       targeting    70%
Solar      targeting    30%
Battery    offer_only    0%

The campaign builder must preview:

- matching ZIPs;
- missing ZIP data;
- matched and eligible neighborhoods;
- estimated doors;
- estimated rep-days;
- selected active team capacity;
- per-product data readiness;
- source-veracity labels;
- score distribution;
- blockers and acknowledged warnings.

DATA HONESTY

Never invent production targeting data.

Retain and expose source-veracity labels:

- parcel_verified
- public_record_verified
- tract_estimate
- proxy
- door_confirmed
- unavailable
- dev_only

Rules:

- HVAC may use the existing parcel/tract/door-confirmed model.
- Solar must show partial/unavailable factors until verified solar sources are connected.
- Battery must show partial/unavailable factors until an approved targeting model exists.
- Missing factors stay null and never silently earn points.
- A campaign can be saved as draft with incomplete data.
- Activation requires at least one approved targeting product.
- Partial targeting models require a visible warning and explicit manager acknowledgement.
- Offer-only products do not affect targeting score.

Campaign-specific product scores must not overwrite the legacy/global `neighborhoods.knock_score`.

CAMPAIGN STATUS

Use:

- draft
- data_review
- ready
- active
- paused
- completed
- archived

Allow only one active campaign per workspace in Version 1. Preserve historical campaigns.

REQUIRED IMPLEMENTATION AREAS

1. Canonical workspace/team foundation
- `workspaces`
- `teams`
- `team_memberships`
- `team_member_status_events`
- team-aware invites and invite redemption
- request/session team-membership context
- read-only enforcement for paused reps
- authentication revocation for deactivated reps

2. Product and campaign schema
- `products`
- `blitz_campaigns`
- `blitz_campaign_regions`
- `blitz_campaign_products`
- `blitz_campaign_members`
- `blitz_campaign_targets`
- `blitz_campaign_target_product_scores`
- `home_visit_products`

3. Existing table attribution
- campaign ID on zones and zone memberships
- campaign ID and rep user ID on route plans
- campaign ID on new visits
- appointment attribution where defensible
- migration/backfill for existing Route Erica data

4. Product targeting adapters
- shared adapter interface
- HVAC adapter using current verified facts
- solar readiness/partial-score adapter
- battery readiness adapter
- deterministic weighted combined score
- explicit readiness and model version

5. Team and campaign APIs
- canonical team roster/status endpoints
- product catalog
- campaign CRUD
- preview/readiness
- target build
- activation/pause/completion
- active campaign
- campaign-scoped territory, zones, routes, and summary

6. Manager and rep UI
- canonical Team/Roster view independent of campaigns
- active/paused/deactivated status controls and badges
- paused rep read-only state
- campaign list/detail
- campaign builder wizard
- active campaign selector
- campaign-scoped territory and zones
- rep campaign context
- product-interest capture on field visits
- campaign summary

7. Campaign-scoped route behavior
- candidate pool comes from campaign targets
- ZIPs come from campaign regions
- route date stays within campaign dates
- rep must be both an active canonical team member and selected campaign participant
- campaign dedup is campaign-scoped
- recent-knock suppression remains global safety truth
- existing two-day route generation may remain internally but cannot exceed campaign dates

8. Product attribution
Do not infer homeowner product interest merely because a product is selected for the campaign. Explicitly capture products discussed, primary product interest, and result/interest level through normalized visit-product records.

9. Sales Leader CoS text/voice admin vertical slice
- `cos_threads`, `cos_messages`, `cos_commands`, `cos_approvals`, `cos_action_runs`, and receipts/audit persistence
- typed action registry over shared domain services
- text command interface
- voice record/transcription interface
- visible interpretation and parameter preview
- risk classification: read, low, consequential, forbidden
- confirmation bound to exact parameters for consequential actions
- idempotent execution
- completion/failure receipts
- versioned 20-scenario routine-admin benchmark

ROUTE ERICA BACKFILL

Preserve existing production/history data.

Create and backfill:

- default Route Erica workspace;
- canonical Route Erica sales team;
- Erica as leader/manager team member;
- existing users as canonical team memberships with defensible active/paused/deactivated status;
- original Atlanta prototype campaign;
- current ZIPs;
- HVAC targeting product;
- existing active team participants;
- zones and zone memberships;
- route plans;
- visits only where attribution is defensible.

Migration/backfill must be deterministic and rerunnable without duplication. Do not delete or recreate current neighborhoods, homes, visits, routes, appointments, jobs, coaching, or user history.

CURRENT REPOSITORY STATE AND SAFETY

At handoff, the repository was:

- path: `/root/projects/route-blitzer`
- branch: `feat/market-route-os-template`
- HEAD: `934b7e7` (`feat: add Market Route OS template foundation`)
- `main`: `6dc490f`
- baseline `pnpm run typecheck`: PASS

The market-template foundation must be included. Start from commit `934b7e7`, or from `main` only after that foundation merges.

There are unrelated untracked Georgia rebate plan/research files. Preserve them and do not stage, overwrite, delete, or commit them accidentally:

- `docs/plans/2026-07-17-georgia-hvac-rebate-tablet-app-plan.md`
- `docs/research/`

The authoritative campaign plan and this prompt may also be untracked at session start. Preserve them:

- `docs/plans/2026-08-09-blitz-campaign-builder-foundation.md`
- `SESSION-PROMPTS/s9-blitz-campaign-builder-foundation.md`

Before editing:

1. Run `git status --short --branch` and inspect recent history.
2. Read the complete authoritative plan.
3. Read current schema, auth, team/user management, zones, routes, visits, appointments, jobs, coaching, and market-config code before changing them.
4. Create an appropriate feature branch without losing untracked files.
5. Record baseline checks.
6. Keep changes limited to this objective.

OUT OF SCOPE FOR THIS GOAL

Do not build these in this loop:

- installer partner API;
- canonical sold-customer `projects` and `project_events`;
- installer organizations or credentials;
- CRM connectors;
- advertising/flyer campaign manager;
- manager-drawn map polygons;
- fake solar/battery datasets;
- full production billing;
- unrestricted general-purpose CoS database/shell access;
- autonomous consequential actions without leader confirmation;
- production deployment.

Build tenant/team seams needed for later work, but do not expand this goal into the entire MVS multi-company control plane.

EXECUTION ORDER

Follow the plan’s task order:

0. Branch and baseline.
1. Schema and deterministic migration/backfill.
2. Product adapters and data-readiness service.
3. Canonical team and campaign APIs.
4. Campaign-scoped territory and zones.
5. Campaign-scoped routes.
6. Team roster and Campaign Builder UI.
7. Visit product attribution and campaign summary.
8. Sales Leader CoS text/voice admin vertical slice and benchmark.
9. Full verification and documentation.

Do not stop after writing schema or UI stubs. Exercise each slice through real API/database behavior before moving on.

MINIMUM TEST REQUIREMENTS

Run and pass:

- `pnpm run typecheck`
- `pnpm run build`
- new schema/service unit tests
- team roster/status/auth integration tests
- campaign CRUD/preview/activation integration tests
- campaign territory/zone/route tests
- visit product-attribution tests
- migration/backfill idempotency tests
- CoS action-registry schema/validation tests
- CoS permission, risk, approval, idempotency, receipt, and audit tests
- CoS text/voice command equivalence tests
- CoS benchmark: at least 19/20 text scenarios and at least 19/20 voice scenarios
- relevant existing auth, zones, assignments, routes, visits, appointments, jobs, and coaching regression tests

Test status rules explicitly:

- active rep can be selected and receive work;
- paused rep can log in and read allowed pages/data;
- paused rep cannot perform operational mutations;
- paused rep cannot be newly selected for a campaign;
- pausing an active participant preserves history and creates reassignment warning;
- deactivated rep cannot authenticate;
- removing campaign participation does not change canonical team status;
- reactivation restores eligibility and writes status history.

BROWSER PROOF

Use a real browser and prove:

1. Leader opens Team/Roster and sees all hired reps with status.
2. Leader pauses a rep.
3. Paused rep can log in read-only and sees a sabbatical notice.
4. Paused rep is blocked from route/visit/appointment mutations.
5. Leader creates an Atlanta HVAC + Solar campaign.
6. Adds ZIPs 30084 and 30087.
7. Selects HVAC 70%, solar 30%, battery offer-only.
8. Reviews readiness and veracity warnings.
9. Campaign selector includes active reps only; paused/deactivated reps are unavailable.
10. Leader selects active reps and capacity.
11. Builds targets and activates campaign.
12. Territory and zones filter to campaign.
13. Active rep generates an in-window route.
14. Rep logs a visit and explicitly records product interest.
15. Campaign summary updates.
16. Leader pauses a participating rep and sees reassignment warning without lost history.
17. Historical Route Erica data still renders.
18. Leader creates/edits the campaign through typed CoS instructions and receives action receipts.
19. Leader performs supported admin instructions by voice, verifies the transcript, and receives equivalent results.
20. CoS requests confirmation before roster status, campaign activation, or live/bulk assignment mutations.
21. Duplicate instruction does not duplicate the action.
22. Text and voice benchmark each pass at least 19 of 20 scenarios.
23. Browser console has no application errors.

DEFINITION OF DONE

Use the full Definition of Done in the authoritative plan. At minimum:

- canonical team exists independently of campaigns;
- roster states work end to end;
- paused means hired/read-only/sabbatical;
- deactivated means no access but preserved history;
- campaign membership references canonical team membership;
- manager can create a campaign by dates, ZIPs, products, active reps, and capacity;
- product targeting versus offer-only behavior works;
- data readiness is honest;
- campaign-specific scoring works;
- territory, zones, routes, and visits are campaign-aware;
- product interest is explicitly captured;
- campaign summary works;
- CoS is a primary leader interface with text and voice converging into one typed action pipeline;
- CoS uses shared domain services and never direct SQL/shell mutation;
- CoS applies authorization, risk-based approval, idempotency, receipts, and audit history;
- at least 95% of the Version 1 routine-admin benchmark passes through both text and voice;
- Route Erica data is preserved/backfilled;
- migrations, typecheck, build, tests, and browser verification pass;
- no production deployment occurs automatically.

WORKING STYLE

- Use tools and inspect actual code/data; do not guess.
- Be innovative but do not invent facts or data sources.
- Keep operational facts separate from derived coaching/AI suggestions.
- Preserve history instead of deleting rows.
- Use stable user/team membership IDs; keep rep-name compatibility only where migration requires it.
- Add idempotency and constraints where repeated actions could duplicate state.
- Diagnose and repair failures instead of reporting success from plausible output.
- Document meaningful architecture decisions and any consciously deferred debt.
- If ambiguity has an obvious safe default consistent with this prompt and plan, proceed rather than stopping.
- Ask the user only when a genuinely product-defining choice or unavailable external prerequisite blocks progress.
- Never deploy without explicit approval.

FINAL REPORT

When complete, report:

- branch and commits;
- files and migrations changed;
- canonical team/status behavior delivered;
- campaign behavior delivered;
- CoS action catalog, text/voice behavior, safeguards, and benchmark results;
- backfill results;
- exact tests/builds/browser checks run and their real results;
- known limitations/deferred work;
- confirmation that production was not deployed.
```
