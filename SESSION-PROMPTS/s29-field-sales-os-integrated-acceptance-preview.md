# Session 29 Prompt — Integrated Field Sales OS Acceptance Preview

Use this prompt after the verified S28 deterministic Field Sales Chief of Staff decision-intelligence contract and read-only owner brief seam.

---

You are continuing the Field Sales OS rebuild after S28.

## Mission

Build and verify the next bounded stage: an integrated, professional Field Sales OS acceptance preview that lets JB evaluate the complete S23–S28 product direction across manager, owner, and controlled representative experiences.

S29 should make the owner-facing value unmistakable:

1. where revenue is leaking now;
2. where verified evidence suggests meaningful revenue growth may be constrained by the wrong or insufficient resource;
3. which product/geographic combinations deserve a bounded test;
4. what assumptions, missing data, and risks could invalidate the opportunity;
5. what requires explicit owner approval;
6. what MindVault will not execute automatically.

S29 is integrated preview and acceptance work. It is not:

- S30 production readiness or production replacement;
- activation of the inactive Route Blitzer source client;
- a production disposition write path;
- a recurring Chief of Staff job, scheduler, worker, or notification service;
- an autonomous territory, campaign, staffing, coaching, content, or advancement actor;
- a claim that representative preview values are June Bug or production facts.

## Authoritative documents

Read before editing:

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/business/mindvault-platform/docs/plans/2026-08-18-field-sales-os-redesign-brief.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s28-field-sales-os-chief-of-staff-field-sales-decision-intelligence.md`

Inspect the verified S28 implementation:

- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/models.go`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/engine.go`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/growth.go`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/adapter_input.go`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/disposition.go`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/decision_test.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_field_decision.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_field_decision_test.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_route_blitzer_adapter.go`
- `/root/business/mindvault-platform/server/cmd/server/main.go`

Inspect the complete isolated preview before any UI change:

- `/root/business/mindvault-platform/ui/app/field-sales-preview/page.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/preview.css`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/reports-view.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/my-field-day-view.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/advancement-view.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/rep-learning-views.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/content-governance-view.tsx`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/`

## Verified S28 state to preserve

S28 provides:

- deterministic decision models, evidence claims, source-linked signals, owner briefs, confidence policy, intervention options, owner dispositions, and outcome lineage;
- funnel leakage, campaign pace/capacity, callback/handoff risk, and conditional revenue-growth opportunity families;
- explicit ready, unavailable-source, insufficient-data, conflicted, stale, and deferred states;
- a finite beta-binomial posterior predictive growth calculation over an explicit product/geography cohort and bounded resource scenario;
- minimum sample, outcome-maturity, source-state, attribution, unit, and conflict gates;
- full owner-selected Route Blitzer source identity in every brief;
- `causal_claim: false` for growth probabilities;
- owner approval and `executes_automatically: false` for every consequential option;
- a pure local disposition/outcome model that does not write production data or rewrite source history;
- an authenticated GET seam at `/api/sales/chief-of-staff/decision-briefs` restricted to owner/admin/manager;
- HTTP 403 with no briefs for representatives or rejected/cross-tenant mappings;
- explicit unavailable-source briefs with no recommendation while `UnavailableSourceClient` remains active.

Do not weaken, rename away, or visually hide these boundaries.

## Product boundary

Route Blitzer remains authoritative for:

- campaigns, territories, neighborhoods, homes, routes, visits, and field evidence/media;
- appointments and setter/closer operational handoffs;
- operational team participation;
- closed-won attribution and job-stage outcomes;
- the operational action used to change routes, campaigns, assignments, or appointment ownership.

MindVault remains authoritative for:

- normalized read-model consumption and source-state presentation;
- deterministic signals and transparent decision transformations;
- governed content, coaching/training context, evidence review, and advancement governance;
- owner decision briefs, human approval gates, local preview disposition, and recommendation follow-through;
- the dedicated Field Sales OS shell.

MindVault preview controls must never imply they directly changed Route Blitzer.

## S29 integrated preview goals

### 1. Add an owner Chief of Staff destination

Add a professional owner/manager destination to the dedicated Field Sales OS shell. It should feel like a concise decision desk, not another generic dashboard and not an AI chat transcript.

Recommended hierarchy:

- **Revenue decisions now** — the few highest-impact leakage or growth decisions requiring judgment;
- **What changed** — direct, source-shaped observations;
- **Where resources may pay** — product × geography opportunities under explicit resource scenarios;
- **What could make this wrong** — assumptions, missing data, maturity, conflicts, and downstream constraints;
- **Owner decision** — bounded options with approval/no-execution language;
- **Follow-through** — expected outcome window and later feedback without rewriting the original evidence.

The hook should be plain business language: what is making money, what is losing money, and where a measured resource test may unlock growth right now.

### 2. Present all four S28 families coherently

The preview should demonstrate representative, clearly labeled examples of:

1. funnel leakage;
2. campaign pace/capacity;
3. callback/handoff risk with setter attribution preserved;
4. revenue growth opportunity segmented by product and geography.

Do not copy June Bug values or treat Erica prototype claims as production facts. All ready-state examples must carry `PREVIEW DATA`, literal `representative_preview`, a fixture ID/version, and unmistakable representative-scenario language.

### 3. Make growth opportunity useful without overpromising

For every growth cohort card/detail, visibly show:

- product label and explicit attribution basis;
- region/neighborhood/ZIP basis;
- optional campaign/team/rep dimensions;
- historical periods and sample size;
- exposure, wins, observed win rate, gross revenue, and outcome maturity;
- measured resource constraint;
- proposed additional comparable units;
- owner-defined strong-growth threshold;
- conditional probability of reaching that threshold;
- expected gross-revenue impact and the predictive lower/upper range;
- confidence and why;
- every scenario assumption;
- `causal claim: no` in clear owner language;
- risks: selection effects, seasonality, saturation, competition, average-value instability, and downstream closer/fulfillment/installation constraints;
- full source identity and source links;
- multiple bounded options and explicit owner approval.

Do not call this an “AI score.” Do not imply that a high probability proves that adding headcount causes revenue. Do not present gross revenue as margin, cash collected, or installed revenue.

If an interactive resource-scenario control is added, it must:

- be preview-local and resettable;
- operate only on representative fixture cohorts;
- use the exact S28 formula version;
- preserve whole comparable units and all evidence gates;
- carry Go-to-TypeScript parity vectors for the beta-binomial prediction;
- never mutate a server, campaign, assignment, or production record;
- never turn unsupported product interest into a value.

### 4. Separate fixture-ready and authenticated-unavailable truth

The static preview must not quietly call the S28 endpoint.

Provide a clear source-mode explanation:

- **Representative preview scenario:** deterministic fixture values solely for evaluating the experience;
- **Authenticated normalized source:** currently unavailable because the reviewed S27 source client is inactive; no recommendation is returned.

A preview source-state control may demonstrate ready, unavailable, pending/insufficient, stale, correction-replayed, conflicted, deferred, and empty states, but it must be local and clearly labeled. A fixture state must never masquerade as the authenticated response.

### 5. Owner disposition is local preview only

The preview may exercise:

- approve a bounded option;
- reject;
- defer;
- request more data;
- select an expected outcome window;
- show later representative outcome feedback and supersession lineage.

Every interaction must state:

- preview-local only;
- no database write;
- no Route Blitzer mutation;
- no staffing/campaign/territory/assignment action executed;
- reset restores the original fixture;
- the original brief and evidence remain unchanged.

Do not add a POST endpoint or migration in S29.

### 6. Preserve the full S23–S27 experience

Manager/owner mode must preserve:

- Command and its seven sections;
- all seven Reports destinations and their implemented/deferred truth states;
- Content governance and manager-private notes;
- source links and Route Blitzer operational boundary;
- dedicated shell and return to MindVault.

Representative mode must preserve:

- My Field Day;
- Training path;
- Practice;
- Advancement;
- representative privacy from manager-only decisions, private notes, governance, and cross-rep data.

No XP, streaks, points, badges, confetti, or competitive ranking.

## Required implementation shape

Preferred isolated preview additions:

- typed decision-preview models separate from rendering;
- representative decision fixtures with `representative_preview`;
- pure deterministic transformations and source-state propagation;
- focused tests including statistical parity vectors if scenario math is interactive;
- an owner Chief of Staff view integrated into the existing shell;
- local-only disposition state with explicit reset;
- no API, database, auth provider, secret, or production dependency for the static fixture preview.

Do not duplicate the Go contract casually. If TypeScript types mirror S28, document the version mapping and test the important invariants. Keep the Go decision model authoritative for an eventual authenticated response.

## Required visual and interaction quality

Desktop and mobile must be acceptance-ready:

- professional command-center density without looking like a card wall;
- owner-readable hierarchy, concise business language, and progressive disclosure;
- probability, confidence, and impact range accessible without statistical jargon hiding the assumptions;
- source identity and evidence drill-through available but not visually dominant;
- clear leakage-first, growth-second narrative;
- no page-level horizontal overflow;
- intentional scroll containers only where needed;
- keyboard-operable controls and visible focus;
- no browser console errors or page exceptions;
- mobile bottom navigation/drawer remains coherent;
- representative cannot navigate to the Chief of Staff destination.

## Required acceptance test matrix

### Contract/model tests

Cover:

- fixture contract and literal preview marker;
- deterministic family order, cohort sort, stable IDs, and nonmutation;
- full selected source identity preserved;
- ready, unavailable, pending/insufficient, stale, correction-replayed, conflicted, deferred, and empty states;
- no probability when source, sample, maturity, attribution, unit, or conflict gates fail;
- unsupported product interest remains unavailable—not zero;
- product campaign offering is labeled and never presented as homeowner interest;
- probability event, formula version, assumptions, `causal_claim: false`, impact range, and confidence reason are present;
- two or more bounded options require owner approval and never auto-execute;
- local approve/reject/defer/needs-more-data behavior;
- reset and supersession lineage preserve the original brief/evidence;
- non-Route-Blitzer governed drafts are not operational facts;
- TypeScript/Go parity vectors if interactive scenario calculations exist.

### Authorization/server regressions

Re-run:

- S28 decision-model tests;
- S27 adapter tests;
- handler and middleware tests;
- missing/malformed/expired JWT rejection;
- representative 403;
- cross-tenant 403 with no briefs;
- browser source-version/tenant/workspace query values ignored;
- same-tenant configured context returning explicit unavailable-source/no recommendation while the source client remains inactive.

Do not start the full server against the shared/canonical database.

### Browser acceptance

At desktop and mobile sizes, exercise:

- owner Command → Reports → Chief of Staff navigation;
- all four decision families;
- product/geography cohort selection and stable order;
- growth detail, assumptions, maturity, source identity, range, confidence, and no-causal-claim disclosure;
- every local disposition and reset;
- all truth states;
- all seven Reports destinations;
- Content governance privacy;
- representative shell and inability to access Chief of Staff/governance/private manager state;
- mobile drawer and bottom navigation;
- no page-level horizontal overflow;
- zero browser console/page errors.

Capture machine-readable QA output and final full-page screenshots for the key owner decision queue/detail and representative privacy states.

## Preview hosting boundary

Use only the isolated static preview workflow. A local static export on the established isolated port is acceptable. A public preview URL may be created only through an isolated, reversible preview route that does not alter production, shared ingress, `app.trustmvs.com`, `/opt/mindvault/ui`, or `field-sales-erica-demo.trustmvs.com`.

If a new stable hostname, named tunnel, DNS record, or shared service change would be required, stop and request explicit authorization. An ephemeral quick tunnel is not a production deployment and must be labeled as such.

## Hard stop boundaries

Do not:

- activate or implement a production Route Blitzer source client;
- request or use representative browser cookies, JWTs, bearer tokens, passwords, or service credentials;
- accept client-supplied tenant IDs, source versions, workspace IDs, team IDs, or URLs as authorization;
- call production Route Blitzer or MindVault APIs from fixture preview mode;
- copy maps, homes, visits, media, transcripts, or operational tables into MindVault;
- add a recurring job, worker, scheduler, notification, or unattended Chief of Staff agent;
- add a production disposition/outcome mutation, schema migration, or automatic action;
- reassign territory, edit campaigns, alter staffing, resolve appointments, approve content, or promote a representative;
- deploy or replace production;
- modify shared/production tunnel infrastructure without explicit authorization;
- commit, push, pull, reset, rebase, or stash;
- begin S30 production-readiness work.

## Verification and deliverables

Before editing:

- inspect `git status --short` in both repositories and preserve unrelated dirty work;
- re-run the final S28/S27 focused backend suite;
- re-run the existing 26-test S23–S26 preview model suite;
- inspect the current static preview architecture and navigation;
- confirm no safe live source is active and do not request one.

After implementation:

- run all focused S23–S29 model tests;
- run `npx tsc --noEmit`;
- run the production static build/export;
- run S28/S27 backend tests, `go vet`, and `go build ./cmd/server`;
- acknowledge the pre-existing duplicate-root-`main` blocker if `go test ./...` still reaches it; do not misreport that command as passing;
- run targeted tracked and new-file whitespace checks;
- complete desktop/mobile automated browser QA and screenshot validation;
- verify no secret-bearing output, source credential use, API mutation, database write, source activation, production request, or fixture fallback into the authenticated path;
- produce an owner acceptance summary listing what JB should approve, reject, or revise;
- update `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md` from actual results;
- generate the next S30 production-readiness-gate prompt without beginning S30.

## Stop condition

Stop after the integrated isolated preview is professionally acceptance-ready, the owner Chief of Staff experience faithfully presents leakage and conditional growth decisions, all manager/representative/privacy/source-state paths are exercised on desktop and mobile, S23–S28 regressions remain green, the acceptance summary/handoff/S30 prompt are written, and no source activation, production mutation, recurring job, production deployment, or S30 work has begun.
