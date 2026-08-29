# Session 27 Prompt — Authenticated Normalized Route Blitzer Adapter

Use this prompt after the verified S26 governed content intake and source-provenance preview.

---

You are continuing the Field Sales OS rebuild after S26.

## Mission

Build the next bounded stage: a tenant-safe, authenticated, normalized Route Blitzer read-model adapter that can replace the S23–S26 representative fixture boundary without rewriting the visual system.

S27 is adapter and contract work. It is not:

- S28 Field Sales Chief of Staff decision intelligence;
- a recurring job, daily brief generator, or Virtualitics-inspired strategy engine;
- S29 integrated acceptance;
- S30 production replacement or deployment.

Do not invent live values or silently fall back from an auth/source failure to fixture facts in an authenticated path.

## Authoritative documents

Read before editing:

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/business/mindvault-platform/docs/plans/2026-08-18-field-sales-os-redesign-brief.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s26-field-sales-os-governed-content-intake-and-source-provenance.md`

Inspect before implementation:

MindVault:

- `/root/business/mindvault-platform/ui/app/field-sales-preview/page.tsx`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/command-model.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/report-models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/rep-models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/content-models.ts`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement.go`
- `/root/business/mindvault-platform/server/migrations/042_field_sales_os_advancement.sql`

Route Blitzer:

- `/root/projects/route-blitzer/artifacts/sales-outreach/src/lib/api.ts`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/rep-board.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/calendar.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/advancement.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/team-roster.tsx`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`

Before any API call, inspect the installed DeepAPI skill only if external research is actually needed. Do not scrape or request production data by default.

## Existing product boundary

Route Blitzer remains authoritative for:

- campaigns, territories, neighborhoods, homes, routes, visits, and field media;
- appointments and setter/closer operational handoffs;
- operational rep/team participation;
- closed-won attribution and job-stage outcomes.

MindVault remains authoritative for:

- governed content intake, source provenance, content review, and coach eligibility;
- readiness derivation/presentation and human advancement decisions;
- manager decision intelligence in S28;
- the visual operating shell and normalized read-model consumer.

Do not copy Route Blitzer tables, media, maps, or operational workflows into MindVault. Pass normalized read-model facts and authoritative Route Blitzer references only.

## Adapter goals

Produce a typed, tenant-safe adapter contract with:

1. Explicit authenticated request context.
2. Explicit mapping from MindVault tenant/company and member identity to Route Blitzer workspace/team/member identity.
3. Normalized read models for:
   - field day / assigned route sequence;
   - appointment and operational handoff preparation;
   - manager command summary;
   - S24 report dimensions required by the existing visual model;
   - advancement source observations;
   - connector health and last successful sync.
4. Source states that distinguish:
   - source-observed;
   - verified;
   - pending-verification;
   - unavailable-source;
   - rejected/tenant-mismatch;
   - stale/correction-replayed.
5. Idempotent source keys using `source_system + source_record_id + metric_key` where applicable.
6. Correction/replay semantics that cannot double-count.
7. Authoritative Route Blitzer URL/reference fields rather than media copying.
8. No automatic advancement/promotion or content approval.

## Mandatory auth and tenant safety

- Never use a representative’s browser token as a service-to-service integration credential.
- Use the existing authenticated server boundary or a clearly isolated server-side adapter boundary; do not put service credentials in the browser bundle.
- Reject missing, malformed, expired, or unauthorized identity mappings.
- Reject cross-tenant company/workspace/team/member mappings.
- Do not use a tenant ID supplied only by a client query string as authorization.
- Fail closed with a visible unavailable/rejected state; never render another tenant’s facts or quietly substitute fixtures.
- Redact tokens, cookies, authorization headers, and secrets from logs, tests, diffs, screenshots, and handoff notes.
- Do not request credentials from the owner for fixture or contract work.

## Required normalized contract

Define typed models separate from rendering. At minimum include:

### Adapter context

- MindVault company/tenant ID;
- authenticated MindVault member ID and role;
- authorized Route Blitzer workspace/team/member IDs;
- requested time window and timezone;
- request/correlation ID;
- adapter version;
- source freshness and connector health.

### Source observation

- source system;
- source record ID;
- metric key or fact key;
- observed value and unit;
- observed-at timestamp;
- source version or revision;
- source URL/reference;
- verification state;
- correction/replay identity;
- tenant/workspace identity;
- attribution identity where relevant;
- rejection reason if not accepted.

### Normalized field-day/read models

- representative identity and authorized role;
- campaign/territory/route identity;
- ordered assigned homes/visits;
- appointment/contact identity appropriate to role;
- operational handoff fields;
- observable status and evidence state;
- deep links back to Route Blitzer;
- no copied media blobs and no invented closed-won/revenue values.

### Normalized manager/report models

Preserve the existing S23/S24 visual contracts while replacing fixtures:

- funnel actual/target/comparison and source states;
- rep-period dimensions and deterministic sorting;
- territory/neighborhood opportunity state;
- campaign pace and attribution;
- setter-to-closer attribution;
- unsupported product-interest dimensions remain unavailable rather than zero;
- deferred report dependencies remain deferred.

### Advancement observations

- verified/pending/unavailable/rejected state;
- metric key and period;
- source reference;
- setter attribution lineage;
- correction/replay data;
- official decision remains separate and human-controlled.

## Required implementation shape

Preferred path:

- server-side adapter/client module with explicit auth context;
- pure normalization and validation functions;
- typed source/rejection/error model;
- fixture-backed contract tests for valid, missing, stale, replay, and cross-tenant cases;
- a controlled adapter mode or server boundary that the isolated preview can consume only if its safety contract is explicit.

Do not connect the isolated fixture preview to arbitrary production endpoints without a clear environment boundary. If live credentials, deployment configuration, or a stable authenticated service URL are unavailable, implement and verify the adapter contract and fail-closed integration seam rather than guessing.

## Required test matrix

Cover:

- valid same-tenant manager context;
- valid same-tenant representative context;
- missing auth;
- expired/invalid auth;
- role not authorized for requested data;
- missing Route Blitzer mapping;
- cross-tenant workspace/member mapping;
- source unavailable;
- source stale;
- rejected source observation;
- duplicate observation/idempotent replay;
- correction replay without double-counting;
- preserved setter attribution;
- authoritative deep-link construction;
- unsupported product-interest source remains unavailable;
- advancement readiness does not become promotion;
- governed content records are not accepted as Route Blitzer operational facts.

## S25/S26 regressions to preserve

- manager Command and seven Reports;
- representative My Field Day, Training path, Practice, and Advancement;
- manager-only Content governance and private notes;
- source/provenance truth states;
- `PREVIEW DATA` and literal preview markers in fixture mode;
- no XP, streaks, badges, confetti, or competitive ranking;
- no page-level horizontal overflow;
- zero browser/page errors;
- no accidental API mutations from preview mode.

## Hard stop boundaries

Do not:

- implement S28 analysis/strategy scoring, recurring jobs, owner decision packets, or Chief of Staff output;
- copy Route Blitzer operational tables/media/maps into MindVault;
- approve governed content automatically;
- promote representatives automatically;
- deploy, commit, push, migrate, reset, rebase, or alter production/shared tunnel infrastructure without an explicit later request;
- replace `/opt/mindvault/ui` or the production server;
- request or store credentials in source/docs/tests.

## Verification

Before editing:

- inspect `git status --short` and dirty scope in both repositories;
- preserve unrelated work;
- inspect actual Route Blitzer endpoints/types and current auth boundary;
- confirm whether a safe local integration seam exists.

After implementation:

- run focused adapter/normalization tests;
- run `npx tsc --noEmit` and relevant server tests/builds;
- run the production static build if UI changes are made;
- run repository diff/whitespace checks;
- exercise fail-closed auth/tenant mismatch paths;
- exercise fixture-mode browser regression if the preview changes;
- verify no secret-bearing output or production mutation;
- update `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`;
- generate the next S28 prompt without beginning S28 work.

## Stop condition

Stop after a verified tenant-safe authenticated normalized read-model adapter and fail-closed seam are implemented, existing S23–S26 behavior remains green, the handoff and S28 prompt are updated, and no S28 decision-intelligence, S29 acceptance, or S30 production work has begun.
