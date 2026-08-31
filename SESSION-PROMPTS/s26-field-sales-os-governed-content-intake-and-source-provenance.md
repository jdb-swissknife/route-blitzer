# Session 26 Prompt — Field Sales OS Governed Content Intake + Source Provenance

Use this prompt after the verified S25 representative My Field Day and advancement preview.

---

You are continuing the Field Sales OS rebuild after the verified S25 representative phase.

## Mission

Build the next bounded stage: a manager-only, isolated governed content-intake and source-provenance workspace inside the existing `/field-sales-preview/` shell.

S26 is a content-governance and design-state session. It is not:

- the authenticated Route Blitzer adapter (S27);
- the Field Sales Chief of Staff decision-intelligence job (S28);
- integrated acceptance verification (S29);
- production replacement or deployment (S30).

Use only representative fixtures in the isolated preview. Do not mutate the API, database, Route Blitzer, production files, shared tunnel routing, or user sessions.

## Authoritative program direction

Read before editing:

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/business/mindvault-platform/docs/plans/2026-08-18-field-sales-os-redesign-brief.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s25-field-sales-os-rep-my-field-day-and-advancement.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s22-field-sales-os-authenticated-verification-hardening-and-erica-content-intake.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`

Inspect the completed S25 preview:

- `/root/business/mindvault-platform/ui/app/field-sales-preview/page.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/my-field-day-view.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/advancement-view.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/rep-learning-views.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/preview.css`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/rep-models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/rep-fixtures.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/rep-model.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/rep-model.test.ts`

Inspect existing governed-content implementation without replacing it:

- `/root/business/mindvault-platform/server/migrations/042_field_sales_os_advancement.sql`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement.go`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/coaching/page.tsx`
- `/root/business/mindvault-platform/ui/types/api.ts`

## S25 baseline to preserve

- dedicated Field Sales OS shell and `Back to MindVault`;
- manager Command and all seven Reports destinations;
- representative role isolation and four representative destinations;
- `PREVIEW DATA` ribbon and literal `representative_preview` markers;
- no API/database dependency in the isolated preview;
- source states that distinguish fixture-backed, derived, pending verification, unavailable source, governed draft, governed approved/reviewed, empty, and deferred;
- no XP, streaks, badges, confetti, or competitive ranking;
- Route Blitzer operational boundary and deep links;
- no production deployment or replacement.

## S26 product goal

Give an authorized manager a transparent answer to:

1. What content is entering the governed Field Sales OS knowledge layer?
2. Where did it come from, what tenant/product/team does it apply to, and which version is it?
3. What is draft, in review, approved, conflicted, missing evidence, retired, or unavailable?
4. What must a human reviewer do before the Digital Coach or rep experience may reuse it?

This is not a generic CMS and not an automatic AI publishing workflow.

## Hard boundaries

MindVault owns:

- governed content intake and content metadata;
- source provenance, versioning, effective/review dates, and correction history;
- draft/review/approved/retired presentation;
- manager-only notes and prohibited-language controls;
- explicit human approval before coach reuse;
- escalation-to-draft conversion presentation.

Route Blitzer owns:

- maps, routes, homes, visits, field evidence/media, operational appointments;
- campaign membership and assignment editing;
- setter-to-closer operational handoff records.

S26 must not build an adapter, copy Route Blitzer operational records, or claim that Erica’s final corpus has been received.

## Required governed content model

Create typed representative fixtures and pure model functions separate from rendering. A content record must preserve:

- stable record key;
- title/question and answer/content body;
- content type: script, rubric, exception, prohibited language, manager note, playbook, or coach answer;
- category and tags;
- source authority/person/system;
- source reference IDs, document/record labels, and location anchors where available;
- source version;
- tenant, product, team/role applicability;
- effective date and review-after date;
- lifecycle state: intake, draft, in_review, approved, conflicted, retired, unavailable_source;
- correction status: original, corrected, superseded, replayed;
- reviewer/approver and review timestamp where present;
- downstream reuse status: blocked, preview_only, coach_eligible;
- explicit preview marker and fixture identity.

Never turn missing source references into approval. Never turn a draft into coach-eligible content. Never infer Erica approval from Chance/materials or AI output.

## Required manager-only content governance destination

Use the existing manager-only `Coaching`/governance navigation slot or an equivalent clearly labeled manager destination. Do not expose it in representative navigation.

Include:

### 1. Intake header and governance boundary

- content-governance title;
- tenant/product/team context;
- visible representative-preview fixture marker;
- clear “manager-only preview control” label;
- statement that no record is published or written to the backend by this preview;
- counts for intake, in review, approved, conflict, missing source, and retired.

### 2. Intake queue

- deterministic status/type/category filtering;
- clear cards or rows for each representative record;
- source state and authority badges;
- blocked reuse state when provenance or approval is incomplete;
- no fake production content claim.

### 3. Detail and provenance ledger

For a selected record show:

- content/body and content type;
- source references and location anchors;
- authority and source version;
- tenant/product/team applicability;
- effective/review dates;
- correction/supersession history;
- reviewer/approver state;
- conflicts and unresolved source gaps;
- exact next human action;
- downstream reuse eligibility.

### 4. Structured intake checklist

Represent the manager intake steps:

- identify source and authority;
- capture exact language without paraphrase loss;
- classify content type and applicability;
- record source references and version;
- record prohibited language/exception boundaries;
- assign review and effective dates;
- submit for human review;
- approve, request correction, retire, or block reuse.

Preview interactions may update local component state only and must be resettable and labeled preview-local. No API mutation is allowed.

### 5. Content truth states

Exercise and render at minimum:

- approved/reviewed sourced-starter field-process record;
- approved advancement-policy record with Erica authority;
- draft leader answer from a coach escalation;
- in-review Erica intake record;
- conflicted record with two source references disagreeing;
- missing-source record blocked from reuse;
- retired/superseded prior version;
- empty filtered queue state.

## Source/provenance policy

Use the existing database/API concepts as design inputs, but keep this isolated S26 preview fixture-only.

Required distinctions:

- `Erica policy` means supplied/approved policy only;
- `MindVault sourced starter (Chance materials)` means field-process reference only;
- `leader-reviewed draft` means not approved until explicit review;
- `AI/preliminary` is never an authority;
- `Route Blitzer` is an operational source reference, not a copied content corpus;
- missing, conflicting, or stale source data remains visible and blocks reuse.

Do not expose private manager notes in representative mode.

## S25 regression and browser requirements

Preserve and re-test:

- manager Command;
- all five implemented Reports and both deferred report states;
- representative role switching and private-view isolation;
- My Field Day, Training path, Practice, Advancement;
- mobile bottom navigation and drawer;
- no page-level horizontal overflow;
- zero browser console/page errors.

Exercise S26 at:

- desktop 1536 × 960;
- mobile 390 × 844;
- one intermediate width if practical.

Exercise:

- manager-only governance destination;
- every status/type filter;
- record selection and provenance detail;
- local checklist state and reset;
- blocked approval when source evidence is absent;
- correction/conflict display;
- empty filtered state;
- return to manager Command;
- representative mode cannot see or navigate to governance destination.

Capture full-page desktop/mobile governance screenshots and a critical blocked/conflict state screenshot.

## Safety and verification

Before editing, inspect dirty state in both repositories and do not overwrite unrelated work. Do not commit, push, reset, migrate, deploy, start the full server against the shared database, request credentials, or alter production.

Run:

- focused S23/S24/S25/S26 model tests;
- `npx tsc --noEmit`;
- `NODE_ENV=production npm run build`;
- repository and untracked-file whitespace checks;
- final browser QA against the final exported artifact;
- local preview health and artifact response verification;
- production non-impact check.

## Required S26 artifacts

Produce:

- typed content-governance models, fixtures, pure transforms, and focused tests;
- manager-only isolated governance workspace inside `/field-sales-preview/`;
- final static export;
- desktop/mobile browser QA report;
- full-page governance screenshots;
- updated `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`;
- next verified prompt:
  `/root/projects/route-blitzer/SESSION-PROMPTS/s27-field-sales-os-authenticated-normalized-route-blitzer-adapter.md`.

The S27 prompt must cover tenant-safe authenticated normalized Route Blitzer read-model integration without beginning S28 Chief of Staff decision intelligence or production replacement.

Preserve the dependency chain: S26 governed provenance → S27 authenticated normalized adapter → S28 Field Sales Chief of Staff decision intelligence → S29 integrated acceptance → S30 production-readiness.

## Stop condition

Stop after S26 governance is implemented and verified, S25/regression behavior remains green, the handoff and S27 prompt are updated, and no S27 adapter, S28 job, or production work has begun.
