# Session 25 Prompt — Field Sales OS Rep My Field Day + Advancement Preview

Use this prompt in the next implementation session after S24.

---

You are continuing the Field Sales OS rebuild after the verified S24 manager Reports phase.

Your goal in this session is to build a decision-useful, mobile-first representative My Field Day and advancement preview inside the existing isolated `/field-sales-preview/` shell, preserve every verified S23/S24 manager experience, verify the representative experience on mobile and desktop, update the durable program handoff, generate the next verified S26 prompt, and stop before beginning S26.

This is a frontend design-state session. It is not the authenticated Route Blitzer adapter session, governed content-intake implementation session, or production replacement session.

It is also not the Field Sales Chief of Staff decision-intelligence session. JB added a post-S25 objective on 2026-08-18: Field Sales OS must eventually follow the Virtualitics-inspired MindVault business-readiness strategy. Preserve that objective and shape S25 data/truth-state contracts so it remains possible, but do not begin the Chief of Staff job in S25.

## Authoritative sources — read before editing

Read all of these before making any change:

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/business/mindvault-platform/docs/plans/2026-08-18-field-sales-os-redesign-brief.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s24-field-sales-os-manager-reports.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s23-field-sales-os-dedicated-preview-shell-and-manager-command.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s22-field-sales-os-authenticated-verification-hardening-and-erica-content-intake.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`

Inspect the current implementation before editing:

- `/root/business/mindvault-platform/ui/app/field-sales-preview/page.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/reports-view.tsx`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/preview.css`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/layout.tsx`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/fixtures.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/command-model.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/command-model.test.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/report-models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/report-fixtures.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/report-model.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/report-model.test.ts`
- `/root/business/mindvault-platform/ui/app/providers.tsx`
- `/root/business/mindvault-platform/ui/next.config.ts`
- `/root/business/mindvault-platform/ui/package.json`

Ground Route Blitzer-owned operational affordances in the actual contracts/routes. At minimum inspect:

- `/root/projects/route-blitzer/artifacts/sales-outreach/src/lib/api.ts`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/rep.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/coaching.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/practice.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/training.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/advancement.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/calendar.tsx`
- relevant appointment, campaign, assignment, participant, handoff, performance, and advancement contracts under `/root/projects/route-blitzer/artifacts/api-server/src`

Some listed page filenames may differ in the dirty working tree. Discover the relevant existing files/contracts rather than inventing replacements. Do not edit Route Blitzer implementation sources in this session.

Use the approved training interaction reference:

- GitHub repository: `jdb-swissknife/sales-team-training`

Do not use the old `mindvault-training` placeholder as the source of truth. Inspect the current repository/reference using the approved GitHub search/scrape path before coding. Use the reference for interaction principles, not for blindly importing visual identity or unsupported data claims.

Review the verified S24 artifacts before changing the design:

- `/tmp/s24-field-sales-qa/browser-qa-report.json`
- `/tmp/s24-field-sales-qa/desktop-report-01-funnel.png`
- `/tmp/s24-field-sales-qa/desktop-report-02-reps.png`
- `/tmp/s24-field-sales-qa/desktop-report-03-territory.png`
- `/tmp/s24-field-sales-qa/desktop-report-04-campaign.png`
- `/tmp/s24-field-sales-qa/desktop-report-05-attribution.png`
- `/tmp/s24-field-sales-qa/mobile-report-01-funnel.png`
- `/tmp/s24-field-sales-qa/mobile-report-02-reps.png`
- `/tmp/s24-field-sales-qa/mobile-report-03-territory.png`
- `/tmp/s24-field-sales-qa/mobile-report-04-campaign.png`
- `/tmp/s24-field-sales-qa/mobile-report-05-attribution.png`

If these temporary files no longer exist, use the durable handoff and reproduce the final S24 browser baseline before editing.

## Current verified S24 state

Dedicated source route:

- `/root/business/mindvault-platform/ui/app/field-sales-preview/`

Typed preview/model layer:

- `/root/business/mindvault-platform/ui/lib/field-sales-preview/`

Local preview:

- `http://127.0.0.1:3013/field-sales-preview/`

Current public isolated preview:

- `https://kong-steal-finally-sports.trycloudflare.com/field-sales-preview/`

The quick-tunnel hostname is ephemeral. Verify the actual running process and URL at the start; do not assume it survived. If it did not, restore the preview only through the same isolated static-export/localhost-bound approach unless explicitly authorized otherwise.

Verified S24 behavior:

- dedicated Field Sales OS shell;
- no shared `/dashboard` shell leakage;
- no isolated-route auth dependency;
- polished manager Command center;
- five implemented manager reports;
- two explicit governed deferred report states;
- responsive desktop/mobile behavior with no page-level horizontal overflow;
- static `representative_preview` fixtures and source-state boundaries;
- no live API/database dependency;
- no production deployment;
- no XP, streaks, or badges.

## Carry-forward objective — do not implement in S25

The Open Brain Virtualitics conclusion captured on 2026-08-16 is now an explicit Field Sales OS requirement. The finished system should not stop at descriptive dashboards. After governed provenance and the normalized authenticated read model exist, a specialized Field Sales intelligence job under the Chief of Staff should:

- analyze canonical, normalized, source-linked outcomes;
- detect changes, leakage, exceptions, risks, and opportunities;
- produce transparent operational signals and forward projections;
- generate evidence-backed owner decision briefs;
- show provenance, assumptions, conflicts, missing data, and confidence;
- recommend bounded strategic options and expected impact;
- require explicit owner approval for consequential action;
- connect every claim to a supporting report/source;
- record owner disposition and eventual outcome to evaluate recommendation quality.

LLMs are the reasoning/explanation/orchestration layer. MindVault data contracts, deterministic analytics, provenance, correction history, confidence policy, and approval workflows remain authoritative.

S25 should make no agent job, scheduled analysis, forecast, or recommendation engine. It should only avoid data/UI choices that would block the later strategy—for example, preserve source identity, observation windows, outcome semantics, missing/conflicting states, target authority, and correction-aware evidence in the representative model.

Planned dependency order after S25:

- S26: governed content intake and source provenance;
- S27: authenticated normalized Route Blitzer adapter;
- S28: Field Sales Chief of Staff decision intelligence;
- S29: integrated preview and acceptance verification;
- S30: production-readiness gate.

Do not restart the visual design. Extend this exact warm-white/deep-green Field Sales OS system.

## Working-tree and safety constraints

Both repositories contain substantial pre-existing dirty work.

Before editing:

1. Record branch, upstream divergence, `git status --short`, targeted diff statistics, and `git diff --check` for:
   - `/root/business/mindvault-platform`
   - `/root/projects/route-blitzer`
2. Record the current preview response hash/title and active local/tunnel processes.
3. Record production `/opt/mindvault/ui` mtime/hash/process and confirm S25 content is absent from `https://app.trustmvs.com/`.
4. Read every authoritative source listed above.

Do not:

- pull, reset, rebase, stash, or overwrite unrelated work;
- modify Route Blitzer implementation files;
- run migrations;
- mutate any API or database;
- request or expose credentials, cookies, sessions, tokens, or secrets;
- modify `/opt/mindvault`, production services, production files, shared Cloudflare routing, DNS, named tunnel ingress, or `field-sales-erica-demo.trustmvs.com`;
- deploy to `app.trustmvs.com`;
- create commits or push;
- begin S26 governed content intake;
- begin S27 authenticated adapter work;
- begin S28 Field Sales Chief of Staff decision-intelligence work;
- replace production.

Keep any preview hosting local-only plus isolated ephemeral tunnel. Use no shared production hostname.

## S25 product goal

Create a representative experience that answers three field questions immediately:

1. What do I need to do today?
2. What evidence or coaching should I use before the next field action?
3. What is verified, pending, or missing in my advancement path?

The experience should feel like the representative side of the same operating system—not a second generic dashboard, not a manager table squeezed onto mobile, and not a game.

## Hard product boundary

Field Sales OS / MindVault owns:

- role-adaptive representative guidance;
- pre-field preparation;
- coaching focus;
- script/playbook/knowledge guidance;
- training/practice evidence;
- representative advancement readiness explanations;
- governed knowledge provenance and review-state presentation;
- role-appropriate longitudinal progress interpretation.

Route Blitzer owns:

- maps and routing;
- homes and visit history;
- field status updates;
- visit evidence/media;
- campaign membership and operational assignment;
- calendar/appointment operational records;
- setter-to-closer handoff operations;
- campaign and assignment editing.

Deep-link to Route Blitzer for operational detail. Do not reproduce its map, route, home, visit, media, transcript, appointment-editing, campaign-editing, or assignment-editing interfaces.

## Required role-adaptive shell behavior

Add a clear, reversible preview-only role mode between manager and representative experiences without pretending to implement authentication or tenant-role resolution.

Requirements:

- the existing manager Command and Reports destinations remain intact;
- the representative mode has a concise role-appropriate navigation hierarchy;
- the manager and representative modes must not expose each other’s private/sensitive views accidentally;
- role selection is explicitly a preview control, not a production identity claim;
- mobile representative navigation prioritizes Today/My Field Day;
- desktop remains useful for pre-field and post-field review;
- `Back to MindVault` remains available;
- the `PREVIEW DATA` ribbon and fixture identity remain unmistakable;
- all later/unimplemented destinations retain polished, truthful states.

Do not add an auth dependency to the isolated route.

## Required representative fixture and data truth

Use an unmistakably representative fixture such as `twin-cities-solaris-rep-field-day-s25` with the literal `representative_preview` marker.

All names, assignments, appointments, goals, advancement evidence, coaching items, content excerpts, times, and metrics must be labeled representative—not June Bug or production facts.

Distinguish at least:

- fixture-backed;
- derived;
- pending verification;
- unavailable source;
- governed content draft;
- governed content approved/reviewed;
- empty;
- deferred.

Never coerce missing values to zero. Never imply that an unsupported backend field, content taxonomy, review workflow, or metric is live.

Create typed fixtures plus pure derivation/model functions. Keep UI rendering separate from source/model logic. Add focused tests for the critical truth-state, ordering, and readiness behavior.

## Required My Field Day composition

Build a mobile-first representative home that is ordered around field execution rather than analytics density.

At minimum include:

### 1. Today header and assignment context

Show representative preview identity, local date/shift context, assigned campaign/team/territory, and a clear operational deep link to Route Blitzer.

- use non-sensitive representative identity only;
- make assignment source and freshness visible;
- if an assignment source is unavailable, show a truthful degraded state;
- do not copy the operational map or route.

### 2. Next-best field sequence

Create a short ordered sequence for the day, not an infinite task feed. It should combine representative examples of:

- prepare before field start;
- open assigned territory/route in Route Blitzer;
- follow up callbacks or appointments;
- address a coaching focus before a relevant action;
- complete a brief post-field debrief/evidence step.

Each item needs:

- why it matters now;
- source/provenance state;
- due/sequence context;
- appropriate action or deep link;
- a truthful completion/deferred state.

Do not invent production task mutation. Preview-only completion may alter local component state if clearly labeled local preview behavior and fully resettable.

### 3. Field pulse

Show a concise, role-appropriate period pulse from representative fixture facts, such as:

- doors/visits;
- conversations;
- callbacks;
- booked appointments;
- appointment outcomes when represented;
- closed won/attributed value only where the representative fixture/source contract supports it;
- trend against a clear representative target or prior matched period.

Do not expose team-wide peer ranking by default. Do not use a composite vanity score. Do not present manager-only commercial details if the role boundary says they are inappropriate.

### 4. Coaching focus

Provide one prioritized coaching focus with evidence and a direct preparation action.

Include:

- the behavior or objection to prepare for;
- supporting representative evidence;
- governed knowledge/playbook source title;
- source status and last-reviewed information;
- a clear distinction between approved guidance, draft guidance, and missing guidance;
- no private manager notes or sensitive peer data.

Because S26 content intake is not yet implemented, use approved/representative fixture content with explicit provenance. Do not claim that the knowledge source is live.

### 5. Appointments and handoffs

Show the representative’s next relevant appointment/handoff states without rebuilding the full calendar.

Include representative examples of:

- pending/accepted/unassigned handoff state;
- appointment time/status;
- preparation completeness;
- follow-up needed;
- deep link to Route Blitzer operational detail;
- source state.

Do not copy customer PII into the preview fixture. Use generic household/account labels if needed.

### 6. Post-field debrief

Provide a concise post-field evidence/debrief affordance based on the approved training interaction reference.

- keep the interaction brief and field-usable;
- separate a preview-local draft from submitted/reviewed evidence;
- do not create or mutate a backend record;
- show where the future governed evidence would flow;
- do not include unsupported transcription or media capture claims.

## Required advancement experience

Implement a representative advancement destination of the same quality as My Field Day. It must explain progress and evidence without gamification.

Use the owner-reviewed advancement requirements from earlier sessions only as governed design inputs:

- 30 verified appointments;
- 8 sales;
- Level 1–3 module completion;
- final assessment;
- Erica approval/official review.

These are preview requirements, not proof of the current representative’s production status.

The advancement experience must:

- separate official advancement from readiness guidance;
- show measurable gates and their authorities;
- distinguish verified, pending verification, unavailable, incomplete, and ready-for-review states;
- show evidence count/requirement without XP, streaks, badges, confetti, or competitive ranking;
- include training/module and practice evidence;
- include Route Blitzer metric evidence only where the fixture explicitly represents a verified source;
- preserve missing source values as unavailable rather than zero;
- show final assessment and official review as distinct gates;
- state that official promotion/advancement decisions remain governed and are not performed by this preview;
- provide an evidence-detail affordance so the user can understand what supports each gate;
- provide a clear next action for incomplete/pending gates;
- avoid promising automatic advancement when measurable gates are met.

A compact readiness summary may be derived only if its method and limits are explicit. Do not collapse advancement into a single unexplained number.

## Training/practice interaction requirements

Use `jdb-swissknife/sales-team-training` as a product-interaction reference for:

- concise pre-field practice;
- evidence and review flow;
- reflection/debrief ergonomics;
- progressive content sequencing.

Do not copy unsupported claims, backend behavior, or gamification. Adapt the interaction to the Field Sales OS design system and truth-state model.

## Responsive and accessibility quality bar

The representative experience is mobile-first, but desktop must remain decision-useful.

Exercise at minimum:

- desktop 1536 × 960;
- mobile 390 × 844.

Also inspect at least one intermediate breakpoint if available.

Requirements:

- no page-level horizontal overflow;
- no clipped text or controls;
- no overlapping controls;
- readable contrast;
- stable mobile header/bottom navigation/drawer behavior;
- intentional contained scrolling only where necessary;
- touch targets are usable;
- native semantic controls and useful aria labels;
- keyboard-focus visibility preserved;
- reduced-motion behavior preserved;
- no hydration, React, or browser console errors.

## S23/S24 regression requirements

Do not regress:

- dedicated shell isolation;
- provider/auth bypass boundary;
- `Back to MindVault`;
- preview/source truth-state system;
- manager Command composition and interactions;
- all seven Command QA sections;
- all five implemented manager reports;
- all shared report filters;
- rep report sorting;
- territory selection/deep link;
- empty state;
- unavailable state;
- both deferred report states;
- mobile manager bottom navigation and drawer;
- no-XP/streak/badge policy;
- static export/build behavior.

Re-run the existing S23 and S24 model tests in addition to the new S25 tests.

## Browser exercise requirements

Do not stop at screenshots. On desktop and mobile, exercise:

- preview-only manager/representative role switching;
- representative Today/My Field Day navigation;
- every next-best sequence action state;
- local preview completion/reset behavior if implemented;
- assignment and Route Blitzer deep links without mutating the source system;
- field pulse period/comparison behavior if exposed;
- coaching source/provenance states;
- appointments/handoffs;
- post-field debrief draft/reset behavior;
- advancement destination;
- every advancement gate/evidence detail;
- verified, pending, unavailable, empty, and deferred states;
- return to manager Command;
- manager Reports regression, including all five implemented reports and both deferred states;
- mobile bottom navigation and all-destinations drawer;
- page-level and intentional-container overflow geometry;
- browser console/page errors.

Capture full-page screenshots of the completed My Field Day and advancement destinations on both desktop and mobile. Capture any additional state necessary to demonstrate a critical unavailable/pending/evidence-detail condition.

## Verification requirements

Before declaring completion:

1. Run all existing and new focused model/logic tests.
2. Run:
   - `npx tsc --noEmit`
   - `NODE_ENV=production npm run build`
3. Run repository and per-untracked-file whitespace/diff checks.
4. Verify no unintended file outside the bounded preview/docs scope changed.
5. Run final desktop/mobile browser QA against the final exported artifact.
6. Verify local and public isolated preview HTTP status, title, size, and matching response hash.
7. Re-check production process/artifact/response and confirm S25 content is absent.
8. Confirm no backend/API/database/tunnel/DNS/production mutation occurred.
9. Update the durable handoff with exact commands, results, paths, screenshots, known limits, and the current preview URL.

A build that stopped on a new lint/type error is not a pass. Fix it and record only the final successful gate, while honestly noting meaningful intermediate failures.

## Required S25 artifacts

Produce:

- working source under `/root/business/mindvault-platform/ui/app/field-sales-preview/` and `/root/business/mindvault-platform/ui/lib/field-sales-preview/`;
- typed representative fixtures/model transformations and focused tests;
- verified static export;
- desktop/mobile browser QA report;
- desktop/mobile full-page screenshots for My Field Day and advancement;
- updated `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`;
- next verified prompt:
  `/root/projects/route-blitzer/SESSION-PROMPTS/s26-field-sales-os-governed-content-intake-and-source-provenance.md`.

The S26 prompt must be grounded in the actual completed S25 state and should cover bounded governed content intake/source provenance without beginning authenticated adapter work or production replacement.

The updated handoff and S26 prompt must preserve the Virtualitics-inspired Field Sales Chief of Staff objective and the S26 → S27 → S28 dependency chain. Do not pull the decision-intelligence job forward into S25 or S26.

## Stop condition

Stop after:

- My Field Day and advancement are implemented;
- all S23/S24 manager behavior is preserved;
- final tests/build/browser QA pass;
- preview health and production non-impact are re-verified;
- the durable handoff is updated;
- the verified S26 prompt is written.

Do not begin S26 governed content intake. Do not begin S27 authenticated adapter work. Do not deploy or replace production.

Do not begin the S28 Field Sales Chief of Staff analysis/strategy job.
