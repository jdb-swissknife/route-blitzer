# New Session Prompt — S33 Toledo Solar Blitz Pilot Build and Erica Field Sales Selection

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Continue work in:

/root/projects/route-blitzer

Build the bounded Route Blitzer Toledo pilot that was planned for Erica Torres, and prepare the server-owned campaign identity that Erica can select from her MindVault Field Sales OS.

This session is an implementation and isolated-verification session only. Do not deploy, activate production, enable the live MindVault connector, invite representatives, or write to a non-disposable database.

The correct product boundary is:

- Route Blitzer owns campaign editing, territory, routes, homes, visits, appointments, media, and operational field workflow.
- MindVault Field Sales OS may display and select an authorized Route Blitzer campaign as a read-only intelligence/view context.
- MindVault must not edit Route Blitzer campaigns, assign territory, log visits, or mutate operational records.
- A browser may select only among server-returned campaigns already authorized for Erica's authenticated workspace/team. It may not submit a tenant ID, team ID, member ID, source URL, source version, or arbitrary campaign ID as an authorization override.

CURRENT DECISION

Proceed with the pilot build, but keep it in draft/pilot state:

- Campaign: Toledo Solar Blitz
- Market: Toledo, Ohio
- Initial planned ZIP: 43551
- Timezone: America/New_York
- Planned window: August 17–24, 2026, subject to Erica/owner confirmation before activation
- Primary product: Solar
- Secondary product: HVAC, lower weight / offer-only unless the existing campaign model requires another explicit mode
- Qualification: detached residential
- Scores: hidden
- Route ordering: neutral or manager-defined, never score-driven
- Initial operating mode: Erica and John manager-only
- Representative invitations: deferred until Erica validates the workflow beside SalesRabbit

If ZIP 43551 or its neighborhoods/addresses cannot be verified from an approved source in the isolated test setup, do not invent territory data. Create and test the campaign as a draft with an explicit territory-not-loaded/readiness state. Synthetic territory is allowed only in the disposable database and must be visibly labeled synthetic.

READ FIRST

1. `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
2. `/root/projects/route-blitzer/docs/field-sales-os/s32-implementation-report.md`
3. `/root/projects/route-blitzer/docs/field-sales-os/s32-erica-pilot-config.md`
4. `/root/projects/route-blitzer/docs/plans/2026-08-16-toledo-solar-blitz-readiness.md`
5. `/root/projects/route-blitzer/docs/plans/2026-08-16-toledo-solar-product-override-and-map-roadmap.md`
6. `/root/projects/route-blitzer/docs/plans/2026-08-18-route-blitzer-mindvault-field-sales-connector-v1.md`
7. `/root/projects/route-blitzer/SESSION-PROMPTS/s32-route-blitzer-field-sales-connector-implementation.md`

Then inspect the current worktree, branch, schema, migrations, campaign builder, team/membership authorization, territory, visit form, PWA/offline behavior, and existing MindVault Field Sales OS campaign/report surfaces. Trace symbols before editing; do not assume file names or APIs.

WORKTREE SAFETY

- First run `git status --short --branch` and `git log -1 --oneline` in both repositories.
- Preserve all existing modified and untracked work. Do not reset, clean, stash, discard, amend, rebase, push, or rewrite history.
- Touch only files required for this bounded pilot slice.
- Do not read, print, store, or commit `.env` credentials, API keys, bearer tokens, passwords, cookies, JWTs, or connection strings.
- Do not use production, canonical shared, or non-disposable data.
- Do not use real homeowner information in tests.

DATABASE SAFETY

Use only a disposable local PostgreSQL database for database-backed verification. Prefer the existing isolated name:

`route_blitzer_blitz_test`

Before every database command, derive and validate the isolated URL without printing credentials. The hostname must be `localhost`, `127.0.0.1`, or `::1`, and the database name must be exactly the disposable database. If the isolated database is unavailable, report the exact blocker and continue only with pure/unit tests. Do not substitute another database.

Apply the current Route Blitzer schema and migrations only to the disposable database. Do not run migrations against a shared or canonical database. If the repository has split migration locations, document which deterministic chain was used rather than guessing.

Do not enable the S32 connector flag during this session. The MindVault connector must remain `UnavailableSourceClient` for any non-synthetic environment.

BUILD SCOPE

A. Toledo campaign foundation

Implement or complete the smallest campaign-scoped behavior needed for `Toledo Solar Blitz`:

- manager can create or load the campaign without duplicate rows;
- workspace/team ownership is explicit and server-enforced;
- campaign status is draft/pilot until readiness and owner approval pass;
- campaign settings preserve timezone, dates, ZIP/territory references, primary/secondary product roles, qualification profile, and score visibility;
- the campaign does not reuse Atlanta HVAC territory or Atlanta score output;
- duplicate creation is idempotent or returns the existing same-scope campaign;
- campaign listing and detail expose readiness honestly: territory not loaded, territory synthetic, or territory verified;
- no production seed or destructive backfill is introduced.

B. Territory and routing

- Support ZIP `43551` as a campaign-scoped territory reference.
- Use only verified or explicitly synthetic isolated territory rows.
- Preserve campaign-scoped neighborhood/zone ownership and helper access rules.
- Permit manager-defined or neutral ordering.
- Do not calculate, display, sort by, or color by solar/Atlanta knock scores.
- If no verified Toledo neighborhoods are available, show an explicit empty/readiness state instead of fabricated neighborhoods.

C. Solar-first field workflow

Verify or make the smallest targeted changes needed so the Toledo campaign has:

- Solar fields first;
- HVAC in a secondary/collapsed section;
- door state separate from solar product disposition;
- homeowner/authorized decision-maker result;
- roof condition;
- financing-readiness result, not a credit score;
- HOA approval result with neutral wording;
- tree/shade concern;
- solar interest and disposition;
- notes and optional photos with categories;
- recording only after explicit consent;
- no automatic solar score or implied neighborhood ranking.

Preserve existing HVAC fields and compatibility. Do not redesign the general visit workflow for unrelated campaigns.

D. Erica manager workflow

Verify with synthetic isolated users that:

- Erica's manager account can see and manage the Toledo draft/pilot campaign;
- John’s manager account can see and manage the same authorized workspace/team campaign when the fixture maps him there;
- a representative cannot edit campaign configuration;
- a representative cannot access unassigned neighborhoods;
- no representative invitations are sent or created by this session;
- campaign and territory access is workspace/team scoped, not name/email scoped.

Do not use Erica's email, a real identity lookup, or a production member ID in fixtures. Use generated synthetic IDs and document the owner-supplied stable mapping separately.

E. Field Sales OS campaign selection seam

Inspect the existing MindVault Field Sales OS and S32 connector surface before editing it. Implement only what is necessary for a safe read-only selection seam:

- authorized campaign facts returned by the connector contain stable campaign references, name, status, reporting window, product roles, territory refs, readiness/source state, and authoritative Route Blitzer links;
- the Field Sales OS may present an authorized campaign selector/context control for Erica;
- the selected campaign is a view/filter context, not a Route Blitzer mutation;
- no browser-selected campaign can escape the authenticated workspace/team/member authorization;
- unavailable, stale, incomplete, synthetic, and not-yet-connected states remain visible;
- the preview fixture must not be presented as live Erica data;
- do not enable the live connector or deploy this seam.

If the existing MindVault Field Sales OS is still fixture-only, add a typed, visibly non-production contract/model or leave the live UI unchanged and document the exact next integration step. Do not fake a live campaign choice with representative data.

F. Mobile and intermittent-connectivity acceptance

Exercise the existing mobile/PWA behavior using synthetic data:

- campaign and territory context remain readable on a phone;
- visit form remains usable on a small viewport;
- manual address fallback works when GPS is denied/unavailable;
- saved visit state is not lost when the network is interrupted;
- retries do not create duplicate visits;
- explicit unavailable/offline states are shown;
- media/recording failure does not discard the visit;
- no automatic recording starts.

Do not build a broad offline synchronization system in this session. Fix only proven pilot-blocking defects.

VERIFICATION ORDER

1. Inspect both repositories, branch, status, latest commit, relevant manifests, schemas, and existing tests.
2. Validate the disposable PostgreSQL target or document its exact absence.
3. Apply schema/migrations only to the disposable target if available.
4. Seed only synthetic workspace/team/manager/rep/territory/campaign fixtures.
5. Run focused pure/unit tests first.
6. Run relevant database-backed campaign, territory, team, visit, and authorization tests against the disposable database only.
7. Run:

   `pnpm run typecheck`
   `pnpm run build`

8. In MindVault, run the focused server tests, `go vet`, and `go build ./cmd/server`.
9. Run UI typecheck/build with `NODE_ENV=production` if the UI package requires it.
10. Start local services only against the disposable database, then stop them after verification.
11. Exercise the browser flow on desktop and mobile-sized viewports.
12. Rerun focused tests after every fix.
13. Run `git diff --check` in both repositories.

REQUIRED BROWSER/WORKFLOW ACCEPTANCE

Manager setup:

1. Sign in as a synthetic manager.
2. Open Campaigns.
3. Create or load `Toledo Solar Blitz`.
4. Confirm Solar primary, HVAC secondary, detached residential, America/New_York, planned window, ZIP 43551, and hidden scores.
5. Confirm the campaign is visibly draft/pilot and readiness is honest.
6. Confirm no Atlanta territory or score values appear.
7. Confirm the campaign can be previewed without activation.

Territory:

1. Confirm only verified or clearly synthetic isolated territory is shown.
2. Assign one or more synthetic neighborhoods to a synthetic rep if the fixture has territory.
3. Confirm manager-defined/neutral route order.
4. Confirm unassigned reps receive server-side denial.
5. Confirm a second workspace cannot read or mutate the campaign.

Field visit:

1. Open the mobile-sized rep workflow.
2. Confirm scores and score colors are absent.
3. Confirm Solar fields appear before HVAC.
4. Log synthetic visits for Not Home, Callback, Book, and Not Interested.
5. Confirm door state and solar disposition remain separate.
6. Confirm notes and categorized synthetic photo attachment.
7. Confirm recording requires explicit consent and synthetic audio only.
8. Deny GPS and use manual address fallback.
9. Interrupt/retry the network and confirm no duplicate visit.
10. Confirm Visit History shows authenticated synthetic rep, address, timestamp, outcome, notes, and product context.

MindVault view context:

1. Keep the live connector disabled.
2. Confirm any campaign choice is visibly preview/synthetic or unavailable, never mislabeled as live.
3. Confirm the model preserves campaign reference, source version, workspace/team scope, readiness, and Route Blitzer deep link.
4. Confirm no MindVault action mutates Route Blitzer.

DO NOT IMPLEMENT

- Production deployment.
- Production or canonical database writes.
- Live connector activation.
- Real Erica or rep invitations.
- Real homeowner data.
- Real credentials or secrets.
- Solar neighborhood scoring.
- Automatic route optimization.
- Automatic recording.
- CRM rewrite.
- MindVault writes to Route Blitzer.
- Broad analytics redesign.
- Realtime connector sync.
- Autonomous field or owner actions.
- Destructive historical backfills.

STOP CONDITIONS

Stop and report without guessing if:

- the disposable database cannot be safely identified;
- a requested territory source is unavailable or unverified;
- a required credential, token, password, or production access is requested;
- the change would require production deployment or non-disposable data;
- the current schema/migration chain is ambiguous;
- the campaign would need invented neighborhoods, addresses, scores, sales, or appointments;
- the MindVault selection would bypass server-owned authorization;
- a test reveals cross-workspace or cross-team leakage;
- the requested behavior exceeds this pilot boundary.

DEFINITION OF DONE

The session is complete when:

- `Toledo Solar Blitz` exists in the disposable fixture as an idempotent campaign-scoped draft/pilot;
- ZIP 43551 is represented without invented territory;
- Solar-first/HVAC-secondary behavior and hidden scores are verified;
- campaign, territory, visit, appointment, and member authorization are proven;
- mobile/manual-address/intermittent-network behavior is exercised;
- any MindVault campaign-selection seam is typed, read-only, server-scoped, and visibly non-production unless the approved isolated connector test genuinely passes;
- focused tests, typechecks, builds, and whitespace checks pass;
- no production or canonical data was touched;
- no deployment, connector activation, rep invite, commit, or push occurred.

FINAL REPORT

Report:

- files changed;
- branch/worktree state;
- disposable database target and schema result, without credentials;
- campaign/territory fixture result;
- exact commands and real results;
- manager/rep authorization results;
- mobile/offline/manual-address results;
- MindVault selection seam result;
- defects found and fixed;
- remaining blockers and whether ZIP 43551 territory is verified;
- explicit confirmation that production, canonical data, connector activation, invitations, deployment, commit, and push were not performed.
```
