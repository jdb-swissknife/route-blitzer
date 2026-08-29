# Field Sales OS reusable template and Twin Cities Solaris build

Date: 2026-08-17
Workspace: Twin Cities Solaris (`c3a03d15-f9f7-4bd0-b7e0-afe6cf083f85`)
Test identity: June Bug
Status: implemented in the isolated MindVault workspace; production Route Blitzer connector not connected

## What was built

MindVault now has a reusable Field Sales OS foundation above Route Blitzer rather than another CRM or visit tracker.

The first tenant configuration includes:

- dedicated motion key: `field_sales_setter_to_closer`;
- versioned advancement track: `setter_to_closer` v1.0;
- exact gates: 30 verified appointments, 8 setter-attributed closed sales, Levels 1–3 passed, final closer-readiness assessment passed, and Erica’s official approval;
- separate states for rep submission, source verification, human review, measurable readiness, and official promotion;
- self-directed training evidence submissions;
- leader pass/revision workflow;
- final assessment and leader review;
- a personal Digital Coach grounded in approved policy, governed source material, and the authenticated rep’s permitted readiness context;
- unanswered-question escalation, answer-to-draft conversion, and explicit knowledge approval;
- leader team-readiness and promotion-decision tools;
- an external source-reference model for future Route Blitzer metrics.

## Truth and provenance rules

- Route Blitzer remains authoritative for visits, outcomes, media, recordings, campaign work, and setter attribution.
- MindVault currently has no authenticated Route Blitzer connector for this workspace.
- Missing appointments and sales remain `unverified`; no demo totals are invented.
- Erica’s exact advancement policy is labeled separately from sourced starter field-skill guidance.
- Chance’s authored HVAC material is used only for reusable permission, evidence, handoff, and escalation patterns. HVAC product guidance is not loaded into the solar tenant.
- Skill cards derived from those materials are labeled `MindVault sourced starter (Chance materials)`, not Erica-specific methodology.
- AI or deterministic coach feedback is preliminary. It cannot pass a test or promote a rep.
- Only an authorized leader can pass reviewed training, approve the final assessment, publish draft knowledge, or record promotion.

## June Bug starter configuration

The solar starter experience is deliberately bounded. It provides:

- a permission-first solar opener pattern with placeholders for company-approved offer wording;
- discovery focused on homeowner goals and property context without invented qualification, savings, incentives, or urgency;
- approved-observation and safe-access boundaries;
- a site-survey objection pattern;
- evidence capture and setter-to-closer handoff standards;
- escalation for current financial, technical, regulated, safety, timing, and workflow claims;
- six reviewed training modules across Levels 1–3;
- five practice scenarios, including the final closer-readiness assessment.

It is not represented as Erica’s final solar corpus. Erica’s future content can replace or extend the governed records without redesigning the advancement model.

## Route Blitzer integration status

See:

`docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`

The database and leader-only interim metric endpoint exist. Automated synchronization, connector authentication, mapping validation, health reporting, and production deployment remain future work.

## Verification performed

- migration 042 applied to the canonical MindVault database and committed;
- scope correction migration 043 applied;
- both migrations rerun successfully to verify idempotency;
- active generic June Bug Sales OS content disabled, not deleted;
- new field-sales motion, playbook, training path, practice scenarios, seven requirements, and governed knowledge records verified in the isolated tenant;
- targeted Go handler tests pass;
- all server internal-package tests and server command tests pass;
- database-backed readiness/isolation verification passes against the controlled tenant;
- TypeScript project check passes;
- Next.js production build and static export pass for all 30 routes.

The earlier prerender failure was caused by a nonstandard `NODE_ENV`; `NODE_ENV=production npm run build` now completes successfully and exports all 30 routes. Two unrelated hook warnings remain in Voices and auth-context.

For safe API verification against shared data, start the server with `DISABLE_BACKGROUND_WORKERS=true`. This mode has been unit-tested and runtime-verified to skip cron, escalation, and review-poller startup.

Knowledge drafts created from escalated questions cannot be published until a leader replaces the placeholder with at least one reviewed source reference.

## Remaining before live client rollout

- authenticated Route Blitzer service connector and source mapping;
- authenticated browser walkthrough using the normal June Bug Clerk session;
- Erica review of thresholds, rubrics, exception policy, exact solar language, and sourced starter replacements;
- data retention, recording consent, and privacy sign-off;
- mobile and desktop UX walkthrough with real rep and leader roles;
- deployment and rollback plan outside the isolated workspace.
