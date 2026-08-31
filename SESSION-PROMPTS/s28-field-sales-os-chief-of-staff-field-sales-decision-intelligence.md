# Session 28 Prompt — Field Sales Chief of Staff Decision Intelligence

Use this prompt after the verified S27 authenticated normalized Route Blitzer adapter seam.

---

You are continuing the Field Sales OS rebuild after S27.

## Mission

Build the next bounded stage: a deterministic, evidence-backed Field Sales Chief of Staff decision-intelligence model and owner decision-brief seam over the normalized Route Blitzer read model.

S28 is decision-intelligence contract and bounded preview work. It is not:

- S29 integrated acceptance or public preview deployment;
- S30 production replacement/readiness;
- an autonomous consequential decision-maker;
- a recurring production job, scheduler, notification system, or unattended agent;
- a replacement for Route Blitzer operational ownership;
- a source connector activation if S27 remains unavailable.

Do not invent live values. If the S27 source is unavailable, the decision model must visibly return unavailable-source, missing-data, conflict, or stale states and must not fall back to S23–S26 representative fixture facts.

## Authoritative documents

Read before editing:

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/business/mindvault-platform/docs/plans/2026-08-18-field-sales-os-redesign-brief.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s27-field-sales-os-authenticated-normalized-route-blitzer-adapter.md`

Inspect the verified S27 implementation:

- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/adapter.go`
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/adapter_test.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_route_blitzer_adapter.go`
- `/root/business/mindvault-platform/server/cmd/server/main.go`
- `/root/business/mindvault-platform/server/.env.example`

Inspect the existing visual and governance contracts before any UI change:

- `/root/business/mindvault-platform/ui/app/field-sales-preview/page.tsx`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/command-model.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/report-models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/content-models.ts`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement.go`

## Product boundary

Route Blitzer remains authoritative for:

- campaigns, territories, neighborhoods, homes, routes, visits, field evidence/media;
- appointments and setter/closer operational handoffs;
- operational team participation;
- closed-won attribution and job-stage outcomes.

MindVault remains authoritative for:

- normalized read-model consumption and source-state presentation;
- deterministic signals and transparent decision-intelligence transformations;
- governed content, source provenance, coach eligibility, and human review;
- owner decision briefs, human approval gates, disposition, and recommendation follow-through;
- the Field Sales OS visual shell.

The LLM may eventually explain or orchestrate analysis, but it must never author facts, override source state, approve content, promote a representative, or execute a consequential owner action.

## Owner-selected Route Blitzer source version

S27 deliberately supports an owner-selected Route Blitzer version from a server-owned allowlist:

- `ROUTE_BLITZER_SOURCE_VERSION` selects an ID;
- `ROUTE_BLITZER_SOURCE_ARSENAL_JSON` defines the allowlisted IDs, versions, and base URLs;
- browser query strings must never select a version or URL;
- current inspected arsenal candidates include `live/route-erica-2026-07-13`, `feat/blitz-campaign-builder-foundation`, `feat/market-route-os-template`, and `main`.

Do not assume one Route Blitzer checkout or branch is canonical. A source version is only a selected source identity; it does not grant permission to use a representative browser cookie. Do not request credentials. If the S27 `UnavailableSourceClient` remains active, S28 must exercise and preserve the unavailable state.

## S28 decision-intelligence goals

Produce typed models and pure transformations for owner questions that progress beyond “what happened?” to:

1. What changed and where?
2. Why does the system believe it changed?
3. What is likely to happen next if no action is taken?
4. Which controllable intervention has the strongest evidence?
5. What uncertainty, conflict, stale observation, missing dimension, or source limitation could change the recommendation?
6. What requires explicit owner approval?
7. Did the approved intervention produce the expected outcome?

Initial decision families:

- funnel leakage;
- territory allocation;
- campaign pace/capacity;
- representative coaching priority;
- callback and closer-handoff risk;
- source/assignment quality;
- later sold-to-install readiness only if the normalized contract actually contains it; otherwise unavailable/deferred.

Do not implement opaque scoring. Every signal and recommendation must be explainable from normalized source observations and deterministic rules.

## Required typed decision contract

Define decision models separate from rendering. At minimum include:

### Decision request/context

- MindVault company/tenant ID;
- authenticated owner/manager member ID and role;
- selected Route Blitzer source version;
- requested observation and comparison windows/timezone;
- request/correlation ID;
- adapter and decision-model versions;
- source freshness and connector health;
- governing content versions used for explanation, if any;
- no browser token, cookie, bearer token, or secret.

### Evidence claim

- stable claim ID;
- question/family;
- claim text generated from known structured fields, not invented facts;
- source system and source record/metric references;
- observation window;
- actual/comparison/target values where available;
- source state;
- correction/replay identity;
- stale/conflict/missing-data flags;
- deterministic rule or calculation identifier;
- confidence with an explicit policy explanation.

### Signal

- stable signal ID;
- signal family;
- normalized inputs;
- formula/rule version;
- direction and materiality threshold;
- observed change;
- missing/unsupported inputs;
- source references;
- state: ready, unavailable_source, insufficient_data, conflicted, stale, or deferred.

### Owner decision brief

- brief ID and version;
- title and concise summary;
- what changed;
- why the system believes it changed;
- likely next outcome if unchanged, only when adequate data supports it;
- evidence claims;
- assumptions;
- conflicts and missing data;
- confidence and confidence reason;
- two or more bounded intervention options when alternatives are meaningful;
- expected impact stated as a range or qualitative direction only when supported;
- risks and reversibility;
- explicit owner approval required/not required;
- proposed next action;
- source/report/Route Blitzer deep links;
- status: draft, ready_for_owner_review, approved, rejected, deferred, unavailable_source, superseded;
- no automatic action execution.

### Owner disposition and outcome

Model a human-controlled follow-through record containing:

- owner decision: approved, rejected, deferred, or needs_more_data;
- notes;
- selected option;
- approval timestamp and actor;
- expected outcome window;
- later observed outcome references;
- outcome comparison and recommendation-quality feedback;
- correction/supersession lineage.

Do not write this to production or migrate schema unless a later explicit phase authorizes it. A local pure model or isolated preview-local state is acceptable.

## Required deterministic families

Implement at least three pure decision families, preferably:

1. Funnel leakage — identify the largest supported stage drop-off, preserve pending/unavailable states, and distinguish volume pressure from conversion pressure.
2. Campaign pace/capacity — compare elapsed time, observed doors/visits, remaining work, and selected capacity without treating absent capacity as zero.
3. Callback/handoff risk — identify pending or incomplete setter-to-closer handoffs with source-linked evidence and no invented customer details.

For each family:

- use only normalized fields;
- preserve source state;
- never aggregate rejected or stale observations as current facts;
- never convert unsupported product-interest data to zero;
- produce deterministic stable sorting;
- expose formula/rule IDs and inputs;
- return a polished insufficient-data/unavailable state when required inputs are absent.

## Required implementation shape

Preferred path:

- pure TypeScript or Go decision models with focused tests;
- an adapter-shaped input boundary, not direct fixture imports;
- source-linked claims and explicit state propagation;
- isolated owner decision-brief preview or read-only seam;
- no recurring job, scheduler, background worker, notification, or production mutation;
- no automatic advancement/promotion or governed-content approval.

If UI is changed, preserve:

- manager Command and seven Reports;
- representative My Field Day, Training, Practice, and Advancement;
- manager-only governance/private notes;
- `PREVIEW DATA` and literal `representative_preview` in fixture mode;
- no XP, streaks, badges, confetti, or competitive ranking;
- no page-level horizontal overflow;
- zero browser/page errors;
- unavailable, pending, stale, correction, conflicted, deferred, and empty truth states.

The isolated fixture preview must not quietly consume the new endpoint. If a seam is shown, it must be explicitly labeled source unavailable or authenticated normalized data and must not use production credentials.

## Required test matrix

Cover:

- valid owner/manager decision context;
- representative cannot access owner decision briefs;
- missing/invalid/expired auth remains rejected by the server boundary;
- cross-tenant normalized input is rejected;
- selected Route Blitzer source version is preserved in every brief;
- source unavailable produces no recommendation from fixture values;
- source stale, correction-replayed, rejected, and pending observations remain visibly distinct;
- funnel leakage with complete data;
- funnel leakage with pending/unavailable stage;
- campaign pace with absent capacity;
- callback/handoff risk preserving setter attribution;
- unsupported product-interest dimension remains unavailable;
- deterministic sorting and stable IDs;
- claims include source references and rule/formula IDs;
- confidence decreases or becomes insufficient when evidence is missing/conflicted;
- two bounded options do not imply automatic execution;
- owner approval is required for consequential options;
- owner rejection/defer/needs-more-data remains human-controlled;
- outcome feedback does not rewrite original observations;
- governed content drafts/AI answers are not accepted as Route Blitzer facts;
- no Route Blitzer mutation or production API call from preview mode.

## Hard stop boundaries

Do not:

- activate a source client or request credentials without a separate explicit authorization;
- use a representative browser token or Route Blitzer cookie as service authentication;
- accept client-supplied tenant IDs, source versions, workspace IDs, team IDs, or URLs as authorization;
- copy Route Blitzer operational tables, media, maps, homes, or visits into MindVault;
- implement recurring Chief of Staff jobs or unattended notifications;
- auto-promote representatives, approve governed content, reassign territory, alter campaigns, or execute consequential owner actions;
- deploy, commit, push, migrate, reset, rebase, alter production/shared tunnel infrastructure, or replace `/opt/mindvault/ui`;
- begin S29 integrated acceptance or S30 production-readiness work.

## Verification

Before editing:

- inspect `git status --short` and preserve unrelated dirty scope;
- run the S27 focused adapter tests;
- inspect the actual normalized contract and source-state behavior;
- confirm whether any safe local decision seam exists;
- do not start the full server against the shared/canonical database.

After implementation:

- run focused S27 regression and S28 decision-model tests;
- run `npx tsc --noEmit` and relevant server tests/builds;
- run the production static build if UI changes are made;
- run repository diff/whitespace checks;
- exercise owner/manager/representative and cross-tenant fail-closed paths;
- exercise unavailable/stale/correction/conflict/insufficient-data states;
- verify no secret-bearing output, source credential use, production mutation, or fixture fallback;
- update `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`;
- generate the next S29 prompt without beginning S29 work.

## Stop condition

Stop after a verified deterministic Field Sales Chief of Staff decision-intelligence contract and bounded owner-brief seam exist, all source states and approval boundaries are tested, S23–S27 behavior remains green, the handoff and S29 prompt are updated, and no recurring job, integrated acceptance, source credential activation, production deployment, or S30 work has begun.
