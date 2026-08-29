# New Session Prompt — Field Sales OS Template Foundation and June Bug Build

Read and follow this prompt first. This session continues the controlled Field Sales OS build using the June Bug test workspace. Do not involve Erica’s account, Route Blitzer production data, or any real client workspace.

## Mission

Create the first real reusable `field-sales-os` template foundation inside MindVault, using the June Bug / Twin Cities Solaris workspace as the isolated test account.

The current generic MindVault Sales OS is only a shell and temporary approximation. Do not continue adding guessed solar copy to the generic B2B dashboard. Build the base Field Sales OS model and workflow so Erica’s incoming training content can be loaded later without redesigning the product.

The desired operating loop is:

`Plan / Assign -> Visit -> Capture evidence -> Log outcome -> Transcribe / structure -> Coach -> Train / practice -> Follow up -> Measure improvement`

## Authoritative product boundary

Route Blitzer is the field-execution system and source of verified field activity:

- Territory, neighborhoods, zones, campaigns, routes, and assignments
- Rep and manager access
- Home records and visit history
- Door outcomes, callbacks, appointments, tasks, and closer handoff
- Notes and structured qualification fields
- Photos and conversation recordings
- Transcripts and structured AI review attached to media/visits
- Per-visit coaching cards and debrief suggestions
- Return-visit context and prior conversation evidence
- Field performance metrics

MindVault Field Sales OS is the reusable operating/training layer:

- Sales-motion/template configuration
- Rep onboarding and role-specific training paths
- Field playbook and approved answer cards
- Knowledge-backed training assets
- Practice scenarios and review rubrics
- Coaching profile / team coaching method
- Manager coaching queue and review workflow
- Rep daily priorities and next actions
- Performance/training-gap views
- Owner/leader brief and content governance

Do not duplicate Route Blitzer’s full territory or visit database inside MindVault. Define a read-only integration seam and evidence references. If a first vertical slice needs local test data, label it synthetic or imported and do not imply it is a live connector.

## Test workspace

Use only this controlled workforce workspace:

- User: June Bug
- Workspace: Twin Cities Solaris
- Company ID: `c3a03d15-f9f7-4bd0-b7e0-afe6cf083f85`
- Tier: `workforce`
- Industry: `solar`
- Slug: `twin-cities-solaris`

Do not create or modify Erica’s account. Do not invite users, create campaigns, deploy production changes, or alter unrelated workspaces during the isolated build.

## Read these before editing

MindVault:

- `/root/business/mindvault-platform/README.md`
- `/root/business/mindvault-platform/server/migrations/039_sales_os_mvp1.sql`
- `/root/business/mindvault-platform/server/migrations/041_test_field_sales_os.sql`
- `/root/business/mindvault-platform/server/internal/handler/sales_os.go`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/playbook/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/training/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/practice/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/activity/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/coaching/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/performance/page.tsx`
- `/root/business/mindvault-platform/ui/lib/api.ts`
- `/root/business/mindvault-platform/ui/app/dashboard/layout.tsx`

Recovered field-sales reference product:

- `/root/projects/sales-team-training/README.md`
- `/root/projects/sales-team-training/src/Layout.jsx`
- `/root/projects/sales-team-training/src/pages/Dashboard.jsx`
- `/root/projects/sales-team-training/src/pages/VisitDebrief.jsx`
- `/root/projects/sales-team-training/src/pages/TrainingModules.jsx`
- `/root/projects/sales-team-training/src/pages/PracticeLab.jsx`
- `/root/projects/sales-team-training/src/pages/ObjectionLibrary.jsx`
- `/root/projects/sales-team-training/src/content/seedData.js`

Field-sales product and coaching definition:

- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/playbooks/2026-06-26-erica-sales-leader-ai-coaching-tool-playbook.md`
- `/root/projects/route-blitzer/docs/playbooks/2026-06-26-erica-ai-coaching-tool-one-pager.md`
- `/root/projects/route-blitzer/docs/playbooks/2026-06-26-erica-meeting-question-sheet.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s20-field-sales-os-test-workspace-verification-and-erica-prep.md`

Knowledge/content architecture:

- `/root/business/planning/sales-os-knowledge-base-research-plan.md`
- `/root/business/planning/home-service-business-knowledge-base-building-plan.md`
- `/root/business/planning/home-service-kb/hvac/chance-digital-twin/ERICA-COACH-HANDOFF.md`
- `/root/business/planning/home-service-kb/hvac/chance-digital-twin/knowledge-base-v2.md`
- `/root/business/planning/home-service-kb/hvac/chance-digital-twin/training-assets/CHANCE-TRN-002-hvac-field-training.md`
- `/root/business/planning/home-service-kb/hvac/chance-digital-twin/training-assets/prototype-answer-cards-v2.md`

Route Blitzer field-execution implementation:

- `/root/projects/route-blitzer/lib/market-config/src/index.ts`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/components/layout.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/components/visit-form.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/coaching.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/manager.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/rep-board.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/return-visit.tsx`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/home-visits.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/media.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/speko-transcription.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/coaching-runner.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/llm-coaching.ts`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/lib/api.ts`

## Verified Route Blitzer capabilities to preserve

The Route Blitzer MVP currently exposes these important contracts:

1. The shell links to the external Coach/training application using `buildCoachHref()` with:
   - `source=route-blitzer`
   - the Route Blitzer API base
   - the authenticated rep name when available
2. The current market configuration points to the Coach app at:
   - `https://jdb-swissknife.github.io/sales-team-training/`
3. Visit logging captures:
   - outcome: not home, callback, book, not interested
   - address and contact information
   - product context and explicit product interests
   - homeowner/decision-maker status
   - roof/shade/HOA/financing qualification fields
   - HVAC evidence when discussed
   - notes and next action date
4. Conversation recording is explicit. It can be buffered before the visit exists, then uploaded to `/api/visits/:visitId/media/upload` after the visit is saved.
5. Uploaded audio is stored immediately and analyzed asynchronously. The visit must remain saved if transcription or AI analysis fails.
6. Media status is represented as `none`, `processing`, `done`, or `error`.
7. Completed media can include:
   - transcript
   - summary
   - score
   - strengths
   - improvements
   - objections
   - next step
   - key insight
   - closer handoff
   - escalation / leader judgment needed
8. Logging a visit with sufficient notes triggers per-visit coaching automatically in a fire-and-forget path. Coaching cards are deduplicated by visit and can be shown to reps and managers.
9. Booked visits can create closer-handoff cards and appointment context.
10. Return-visit context can show prior visit history, prior media/transcript evidence, last coaching insight, and open tasks before the next visit.
11. The Route Blitzer manager surface already has field metrics, rep performance, neighborhood performance, appointments, open tasks, overdue tasks, and team management.
12. Daily Route is currently intentionally in development. Do not treat route generation as complete or rebuild it in this Field Sales OS foundation session.

Important honesty rules:

- The current external Coach app is a separate training/practice surface, not yet the canonical MindVault Field Sales OS.
- Do not claim that Route Blitzer and MindVault are already deeply integrated unless a specific authenticated request or adapter has been verified.
- Do not infer AI coaching quality from the presence of a database row.
- Never invent facts absent from a visit, transcript, approved knowledge record, or current company workflow.

## Product model to build now

Create a reusable `field-sales-os` template concept with configurable content and motion metadata. Use the existing Sales OS tables where they are adequate, but do not force field activity into generic outbound fields without a clear migration path.

The base template should define these concepts:

### 1. Field sales motion

Minimum configuration:

- stable template key: `field_sales_os`
- display name: `Field Sales OS`
- vertical/product modes: solar, HVAC, roofing, battery, other home services
- door motion / selling motion
- field activity schema
- qualification schema
- outcome/status mapping
- required evidence rules
- coaching profile key
- training path key
- integration references

The template must be vertical-neutral. June Bug may use Solar as the first configured mode, but solar must not be hardcoded into the reusable schema.

### 2. Rep workspace

The first useful rep flow should make these actions obvious:

- Today’s priorities / next actions
- Open assigned tasks and callbacks
- Training modules due
- Practice or coaching work due
- Recent field visits or imported visit evidence
- Latest coaching card
- Link to the source field-execution app when live integration is unavailable

Do not recreate the Route Blitzer map as a placeholder. Link to the authoritative field surface instead.

### 3. Manager workspace

The first manager flow should consolidate:

- Team activity and rep status
- Visits/appointments/tasks when available through verified integration
- Coaching queue
- Training progress and gaps
- Recent AI review outputs
- Rep comparison without unsupported scoring claims
- Top objections / recurring failure points
- Content review items
- Suggested manager actions

The manager view should make clear which data is:

- verified field evidence
- AI-generated analysis
- manager-reviewed coaching
- training/content configuration
- unavailable or not connected

### 4. Training and playbook foundation

Build the content model so Erica’s future material can be loaded incrementally.

Required asset categories:

- opener / door approach
- discovery question
- qualification checklist
- objection card
- talk track
- product/offer explanation
- field evidence rule
- safety/compliance boundary
- appointment and handoff rule
- follow-up rule
- manager coaching principle
- practice scenario
- training module

Every future approved asset should be able to carry:

- vertical/product mode
- buyer stage
- source IDs or source references
- review status
- last reviewed date
- review-after date
- territory/jurisdiction applicability
- rep-safe language
- prohibited language
- manager notes
- version

Do not require the full Erica corpus before building the base. Seed only a small clearly-labeled starter pack for June Bug and make content replacement/import straightforward.

### 5. Coaching context and evidence references

MindVault should be able to represent a coaching card without owning the full underlying media:

- source system: Route Blitzer or MindVault
- external visit/media reference
- rep reference
- visit date
- outcome
- evidence availability
- transcript availability
- AI review status
- AI review fields
- manager review status
- coaching profile/method tags
- recommended next action
- escalation flag

Do not copy credentials, audio binaries, transcripts, or sensitive customer data into planning docs or source control.

## Recommended implementation phases

### Phase 0 — contract and current-state verification

1. Inspect the current MindVault git diff and preserve all existing changes.
2. Verify June Bug’s authenticated workspace and current Sales OS routes read-only.
3. Record actual API/network status and visible errors. Do not interpret silent empty states as success.
4. Produce a short gap matrix between:
   - current generic MindVault Sales OS
   - sales-team-training Coach prototype
   - Route Blitzer manager/rep/coaching surfaces
5. Confirm which first vertical slice belongs in MindVault and which remains a link/read-only external reference.

### Phase 1 — reusable template foundation

Implement the smallest durable base, likely through a new migration plus typed API/UI changes:

- field-sales template/motion metadata
- configurable activity schema
- configurable qualification/evidence definitions
- content provenance/review fields or a separate controlled content-pack layer
- coaching/evidence reference shape
- role-aware rep vs manager landing experience
- explicit integration status/reference card

Prefer extending the existing Sales OS model only where semantics remain correct. Do not create a second generic CRM or duplicate Route Blitzer’s visit tables.

### Phase 2 — June Bug base experience

Configure the June Bug workspace to use `field_sales_os` with a small solar starter pack:

- field-sales overview
- playbook
- training path
- practice scenarios
- activity/evidence view
- coaching queue
- performance/manager brief

The starter content is scaffolding only. Mark it as starter/internal/test content and do not present it as Erica-approved.

### Phase 3 — verified Route Blitzer integration seam

Start read-only and evidence-linked:

- define the source/reference contract
- show connection state honestly
- consume only verified data through an existing supported API or an explicit adapter
- surface visit notes, transcript status, AI review, coaching cards, and next action when available
- preserve graceful unavailable/error states
- never require Route Blitzer to be mutated for MindVault pages to load

Do not start with a broad live sync, write-back, campaign creation, or production deployment.

### Phase 4 — Erica content ingestion

When Erica’s training content arrives:

1. Preserve the original source and metadata.
2. Transcribe or extract with timestamps where applicable.
3. Separate Erica’s coaching method from company rules and time-sensitive claims.
4. Create atomic knowledge records.
5. Mark claims as draft/reviewed/approved.
6. Derive modules, playbook cards, practice scenarios, and rubrics only from approved records.
7. Keep HVAC, solar, battery, and roofing domains distinct unless a cross-product workflow is explicitly approved.

### Phase 5 — pilot verification

Use June Bug first to verify:

- rep can find the next action
- manager can review activity and coaching
- training and practice content are usable
- evidence/transcript/AI-review states are honest
- content can be updated without schema redesign
- Route Blitzer remains the source of verified field facts

## Explicit non-goals for this session

- Do not edit or deploy Route Blitzer production.
- Do not modify Erica’s account.
- Do not invite reps or create a campaign.
- Do not build a full CRM.
- Do not rebuild route generation or route optimization.
- Do not add automatic recording or make recording-consent/legal claims.
- Do not create a fake live Route Blitzer connector.
- Do not claim the external Coach app is already merged into MindVault.
- Do not hardcode Erica’s final coaching style before her material is reviewed.
- Do not delete, reset, clean, stash, or overwrite unrelated working-tree changes.

## Verification requirements

Before reporting completion:

- Run `git status --short --branch` in both repositories.
- Preserve and report pre-existing working-tree changes.
- Run focused backend tests for touched MindVault handlers.
- Run the relevant MindVault server build.
- Run the relevant UI build/typecheck available for touched pages.
- Verify June Bug-scoped data is tenant-safe.
- Verify empty/error/loading states distinguish unavailable integration from no activity.
- Verify the template key and starter content are not seeded into unrelated companies.
- If browser testing is available, use a normal authenticated June Bug session; do not use localStorage spoofing, fabricated tokens, or direct tier mutation.
- Do not print credentials, cookies, API keys, tokens, or connection strings.

## Acceptance criteria

This session is complete only when:

1. A reusable `field_sales_os` template/motion contract exists in the MindVault implementation or an explicitly documented minimal foundation exists.
2. June Bug’s test workspace can use that foundation without affecting other workspaces.
3. The base rep and manager flows are field-sales-oriented rather than generic B2B outbound screens.
4. Training/playbook/practice content can be replaced or expanded from Erica’s future source material without redesigning the core schema.
5. Coaching and field evidence are represented as linked/verified references rather than duplicated invented data.
6. Route Blitzer’s recording, transcription, AI review, coaching-card, handoff, and manager capabilities are reflected in the integration contract.
7. The current limitations of the Route Blitzer training link and current MindVault integration are labeled honestly.
8. Tests/builds/browser checks report exact results.
9. Erica’s account and production systems remain untouched.

## Final report format

Report:

1. Files changed.
2. Template/data-model decisions.
3. June Bug workspace behavior verified.
4. Route Blitzer capabilities incorporated into the contract.
5. Exact tests/builds/browser checks and results.
6. Remaining limitations.
7. Next bounded implementation step for loading Erica’s content.
