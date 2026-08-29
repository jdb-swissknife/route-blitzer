# Program Goal — MindVault Field Sales OS Rebuild

Date opened: 2026-08-18
Owner: JB
Status: Approved for staged preview development; production replacement remains separately gated

## Program outcome

Replace the current generic-dashboard Field Sales OS presentation with a professional, dedicated, role-adaptive operating system that combines:

- the manager command-center quality and interaction model of the Erica Field Sales Leadership OS demo;
- the engaging rep training and Route Blitzer-connected field workflow of `jdb-swissknife/sales-team-training`;
- the tenant isolation, evidence review, provenance, escalation, and official advancement controls already implemented in MindVault;
- authenticated, source-linked Route Blitzer reporting rather than invented or generic outbound-sales metrics.

The product must be reusable across field-service/field-sales tenants while allowing Twin Cities Solaris terminology, advancement rules, targets, and governed knowledge to be tenant-configured.

## Owner-approved product decisions

1. Build the manager/owner Command center first, then the representative experience.
2. Use a dedicated full-screen Field Sales OS shell with a clear return to MindVault.
3. Center Command on the Route Blitzer field funnel and commercial outcomes: doors, conversations, booked appointments, appointment outcomes, closed-won systems, and revenue.
4. Build reports in this order:
   1. field funnel and revenue;
   2. representative performance;
   3. territory and neighborhood;
   4. campaign pace;
   5. setter-to-closer;
   6. coaching and objections;
   7. training and advancement.
5. Keep maps, routes, homes, visits, and campaign editing in Route Blitzer with deep links. MindVault owns reporting, coaching, training, playbook, governed knowledge, and advancement.
6. Do not use XP, streaks, levels-as-points, or badges. Show progress only through Erica's approved advancement levels and their reviewed requirements.
7. Use `https://github.com/jdb-swissknife/sales-team-training` as the training UX reference. The older `mindvault-training` repository was a placeholder and is out of scope.
8. Preserve all major Erica-demo concepts and its professional standard: command-center density, leader action queue, team pulse, Route Blitzer coaching feed, private playbook, and evidence-backed insights.
9. Build and review on a separate preview URL before changing `app.trustmvs.com`.
10. Build dynamic, engaging training modules from governed customer knowledge sources with explicit provenance and draft/review/approved states.
11. After the representative experience, extend Field Sales OS toward the Virtualitics-inspired MindVault business-readiness strategy: a Chief of Staff agent job that continuously informs and helps the field-sales-team owner strategize from normalized, source-linked outcome data. The LLM reasons over the evidence; it is not the system of record.

## Virtualitics-inspired owner decision strategy

The Field Sales OS is not complete when it merely displays reports. Its post-S25 strategic objective is to become the field-sales specialization of the MindVault business-readiness harness captured in Open Brain on 2026-08-16.

The target operating model is:

1. connect Route Blitzer and later approved business systems without replacing their operational ownership;
2. resolve canonical team, representative, campaign, territory, visit, appointment, handoff, outcome, customer/opportunity, and downstream project identities;
3. normalize events, lifecycle state, outcome definitions, targets, corrections, and observation windows;
4. calculate transparent operational signals, exceptions, trends, comparisons, and forward projections;
5. orchestrate specialized analysis through a Field Sales intelligence job under the Chief of Staff;
6. produce evidence-backed owner decision briefs containing source provenance, assumptions, conflicts, confidence, recommended options, expected impact, and explicit human approval gates;
7. place those briefs into the owner’s Daily Dispatch/Command decision queue, with drill-through to the supporting report and Route Blitzer source;
8. record owner disposition and later outcomes so the system can evaluate recommendation quality and improve strategy without silently rewriting history.

The owner-facing questions should progress beyond “what happened?” to:

- what changed and where;
- why the system believes it changed;
- what is likely to happen next if no action is taken;
- which controllable intervention has the best evidence;
- what uncertainty, conflict, or missing data could change that recommendation;
- what requires owner approval;
- whether the approved intervention produced the expected outcome.

Initial field-sales decision families should include funnel leakage, territory allocation, campaign capacity/pace, representative coaching priorities, callback and handoff risk, source/assignment quality, and later sold-to-install readiness where Field Sales OS joins the broader installer-connected lifecycle.

This must not become autonomous consequential decision-making, opaque scoring, or LLM-authored “facts.” MindVault data contracts, deterministic rules/analytics, provenance, correction history, confidence policy, and approval workflow are authoritative. The LLM is the explanation, reasoning, and orchestration layer.

## Authoritative project references

Read these at the beginning of every phase:

- `/root/business/mindvault-platform/docs/plans/2026-08-18-field-sales-os-redesign-brief.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s22-field-sales-os-authenticated-verification-hardening-and-erica-content-intake.md`

Reference implementations:

- Erica demo source: `/tmp/mindvault-hermes-member-slice`
- Erica demo host configuration: `/root/.cloudflared/field-sales-erica-demo.yml`
- Route Blitzer repository: `/root/projects/route-blitzer`
- Training repository: `https://github.com/jdb-swissknife/sales-team-training`
- MindVault repository: `/root/business/mindvault-platform`

## Phased session roadmap

### S23 — Dedicated shell and manager Command preview

Build the professional shell and high-fidelity manager Command experience with clearly labeled governed preview fixtures. No production replacement.

### S24 — Manager reports

Implement field funnel/revenue, rep performance, and territory/neighborhood reports first, then campaign and attribution surfaces as scope permits. Every field maps to the Route Blitzer read model.

### S25 — Rep My Field Day and advancement

Build the focused mobile-first rep experience: today's work, personal verified scoreboard, visit debrief, coaching focus, training path, practice, coach, and Erica's level advancement. No XP/badges.

### S26 — Dynamic training and governed knowledge intake

Build engaging, source-driven module rendering and author/review workflows using approved knowledge-source records. Import source material only as provenance-labeled draft until explicitly approved.

### S27 — Authenticated Route Blitzer adapter

Implement and test stable tenant/team/user mappings, service authentication, health, verification state, source links, replay/correction behavior, and tenant-safe read models. Do not copy operational tables.

### S28 — Chief of Staff field-sales decision intelligence

Implement the Virtualitics-inspired Field Sales intelligence job under the Chief of Staff after the normalized authenticated read model exists. Generate evidence-backed owner briefs, forward-looking risks/opportunities, strategic options, confidence/assumption/conflict disclosure, explicit approval gates, and recommendation-outcome feedback. Do not allow autonomous consequential actions.

### S29 — Integrated preview and verification

Deploy only to the separate preview host, perform desktop/mobile visual QA, exercise owner and controlled rep behavior plus Chief of Staff decision briefs, verify unavailable/conflict/correction states, and produce an acceptance review for JB.

### S30 — Production-readiness gate

Only after JB accepts the preview: security/authorization regression, isolated mutation tests, content approval status, connector verification, rollback plan, and a separate explicit production deployment decision.

The exact later-session prompt must be generated from the prior session's verified handoff rather than assuming stale state.

## Session and context protocol

This program must not run as one giant `/goal` session.

- Use one fresh Hermes session per bounded phase.
- Use `/goal` inside that phase only.
- Each phase must have a concrete completion contract, deterministic tests where possible, and explicit stop conditions.
- Keep a session comfortably below the owner's 225K-token ceiling. Prefer ending and handing off around 150K–180K rather than relying on late compaction.
- Use `/context` to monitor pressure when working interactively.
- At phase completion, update `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md` and create the next `SESSION-PROMPTS/sNN-...md` from actual verified state.
- A phase is not complete based on prose or mockups alone: build/run the artifact and record real verification output.
- If the goal turn budget pauses, inspect results and use `/goal resume` only when the same bounded phase still has adequate context. Otherwise write the handoff and start a new session.

Recommended TUI flow:

```text
/sessions new
/goal Execute the bounded phase in /root/projects/route-blitzer/SESSION-PROMPTS/sNN-....md. Read it first and satisfy every definition-of-done item with real verification. Do not continue into later phases.
```

## Global safety boundaries

- No production deployment to `app.trustmvs.com` without a new explicit authorization after preview acceptance.
- No commit, push, pull, reset, rebase, stash, or migration unless explicitly authorized for that phase.
- Preserve unrelated dirty-tree work in both repositories.
- Do not modify Route Blitzer production or its canonical data.
- Do not copy Route Blitzer media, map, home, or visit tables into MindVault.
- Keep `DISABLE_BACKGROUND_WORKERS=true` mandatory for any local MindVault server connected to the canonical/shared database.
- Never request, print, store, or extract passwords, codes, cookies, JWTs, bearer tokens, or browser session artifacts.
- Do not fabricate June Bug or Route Blitzer metrics. Missing data is unavailable/unverified, never silently zero.
- Do not invent Erica content. Imported material remains provenance-labeled draft until authorized approval.
- Do not treat June Bug's owner session as evidence of ordinary rep-only behavior.
- Mutation-heavy authorization tests require an isolated test database.
- No unrelated tenant changes.

## Master definition of done

The program is ready for a production deployment decision only when:

1. JB accepts the separate preview's professional visual/product quality.
2. Manager Command and all agreed reports use authenticated, source-linked Route Blitzer read models or clearly show unavailable status.
3. The rep experience is mobile-first, private, engaging, and organized around Erica's reviewed level advancement without XP/badges.
4. Dynamic training modules use governed sources, preserve provenance, and require official review where policy requires it.
5. Leader action queues, team pulse, coaching feed, playbook, insights, and advancement operate coherently in the dedicated shell.
6. Owner, leader, rep, and cross-tenant authorization boundaries are proven with controlled tests.
7. Route Blitzer operational ownership and deep-link boundaries are preserved.
8. TypeScript, production builds, backend tests, adapter tests, visual checks, and isolated authorization tests pass.
9. Production replacement and rollback are separately authorized and documented.
10. The Field Sales Chief of Staff job can convert normalized outcome data into source-linked owner decision briefs with explicit assumptions, confidence, conflicts, options, approval boundaries, and measurable recommendation follow-through.
