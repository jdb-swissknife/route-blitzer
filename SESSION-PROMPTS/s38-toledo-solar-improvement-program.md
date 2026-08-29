# S38 — Toledo Solar Blitz Improvement Program

Start a fresh Hermes session in:

`/root/projects/route-blitzer`

Read this file first. This session begins a disciplined improvement cycle after the first successful external Toledo test. Do not immediately modify code. First collect, classify, and prioritize feedback with the user.

## Purpose of this session

The Toledo Solar test has crossed the important baseline: the user successfully opened the mobile Route Blitzer app, entered the Toledo territory/map, logged the first test visit, and confirmed that comments for improvement can now be collected.

The next phase is not another emergency workaround or campaign-specific rewrite. It is a controlled product-improvement program built on the original Route Blitzer application that already worked for the Atlanta blitz test.

The next session must preserve that working baseline and improve one verified workflow at a time.

## Working directory and public URL

Work in:

`/root/projects/route-blitzer`

Public test application:

`https://route-blitzer.trustmvs.com`

Use the public URL for external verification. Do not substitute localhost, the MindVault preview application, or a new hostname.

## Current runtime and data boundary

- Existing Route Blitzer supervisor: `/usr/local/bin/route-blitzer-supervise`.
- Public runtime port: `8099`.
- Active runtime database: local disposable `route_blitzer_blitz_test`.
- The supervisor explicitly sets the active database to `route_blitzer_blitz_test`.
- Campaign and territory data are synthetic test fixtures only.
- Do not switch the runtime to the legacy `route_blitzer` database; it is schema-incomplete and is not the active Toledo target.
- Do not change Cloudflare routing, credentials, production systems, or the MindVault connector.
- Never expose passwords, session cookies, bearer tokens, database URLs, or secret values. Use `[REDACTED]` in any report.
- Do not reset, discard, clean, or overwrite the existing working-tree changes. The repository contains a large intentional development history and uncommitted changes.

## Current Toledo campaign fixture

- Campaign: `Toledo Solar D2D Workflow Test (synthetic)`.
- Campaign ID: `191`.
- Status: `active`.
- Pilot mode: `false` because this is an already-created disposable acceptance fixture.
- Territory: synthetic Toledo, Ohio.
- ZIP: `43551`.
- Neighborhood ID: `264`.
- Neighborhood: `S36 Synthetic Toledo Neighborhood`.
- Solar: primary targeting product.
- HVAC: secondary offer-only product.
- Scores: hidden.
- Route ordering: neutral.
- Qualification profile: detached residential.
- Synthetic manager and rep accounts exist; credentials are not recorded here.
- Persistent Rep 1 route plan exists with one synthetic stop.

## First successful external test

Verified on 2026-08-19:

- User opened the public mobile application.
- User entered the Toledo territory/map.
- User logged the first test visit.
- Database verification found exactly one campaign-scoped visit for campaign 191.
- Visit neighborhood: 264.
- Visit outcome: `callback`.
- Visit data is synthetic test data, not a real homeowner record.

Do not delete or alter this visit merely to make later tests look clean. Preserve it as the first acceptance-test record unless the user explicitly requests test-data reset.

## Current entry behavior

The Toledo host should enter the campaign-first territory context without requiring campaign selection:

- Preferred direct path: `https://route-blitzer.trustmvs.com/toledo-territory`.
- The ordinary `/territory` path on the Toledo host also defaults to campaign 191.
- The root/login flow is configured to enter the Toledo territory context.
- The user should not be sent through the generic campaign picker for ordinary Toledo field testing.

This direct entry behavior is a routing convenience only. It must not become a reason to fork the application or duplicate the Route Blitzer product.

## Development principles

### 1. Treat the original Route Blitzer app as the control

The Atlanta blitz test demonstrated that the original application workflow functions. Do not assume the Toledo campaign needs a new app, new shell, new map implementation, or a separate role system.

Prefer:

- existing pages;
- existing visit form and home-status model;
- existing neighborhood, appointment, closer, return-visit, and attribution workflows;
- campaign-scoped data adapters where needed;
- small, reversible changes.

Avoid:

- replacing a working page with a new campaign-only surface;
- adding map layers before the underlying workflow is proven;
- hiding errors with fallback screens instead of fixing the contract;
- changing database semantics to make a UI appear complete;
- adding a new route merely because an existing route was not diagnosed carefully.

### 2. Feedback first, code second

At the beginning of the next session:

1. Ask the user to provide all observations from the first test in their own words.
2. Record each observation without arguing with it or proposing a fix immediately.
3. Ask only targeted follow-up questions needed to reproduce an observation.
4. Classify every item before implementation.

Suggested feedback record:

- Feedback ID.
- Exact user observation.
- Role used: manager, setter/rep, or closer.
- Device/browser and viewport, if relevant.
- URL/page where it occurred.
- Expected behavior.
- Actual behavior.
- Reproduction steps.
- Severity: blocker, workflow-breaking, confusing, inconvenient, cosmetic, or feature request.
- Data/API impact: none, suspected, or confirmed.
- Proposed acceptance test.
- Status: untriaged, reproducing, planned, implemented, verified, or deferred.

Do not turn a comment such as “this felt confusing” into a code change until the exact screen, user action, and desired result are understood.

### 3. Separate bugs from improvements

Use these categories:

- **P0 blocker:** cannot sign in, cannot reach the assigned territory, cannot save a visit, or data is attributed incorrectly.
- **P1 workflow defect:** a core action works only through a confusing or unreliable path, or the user can easily create the wrong state.
- **P2 usability improvement:** the workflow works but needs clearer labels, better ordering, fewer taps, or better mobile layout.
- **P3 product enhancement:** new capability not required for the current acceptance path.
- **Data/integrity concern:** schema, authorization, campaign attribution, duplicate visit, or status-model problem.
- **Evidence gap:** the behavior is not yet sufficiently observed to implement safely.

Fix P0 and data-integrity issues before usability polish. Do not implement P3 features while P0/P1 items remain untriaged.

### 4. One vertical slice at a time

For each approved improvement:

1. Write the problem statement.
2. Define the smallest user-visible change.
3. Define acceptance criteria before coding.
4. Identify affected roles and pages.
5. Identify API/database impact.
6. Implement the smallest compatible change.
7. Run focused tests.
8. Run the relevant existing workflow end to end.
9. Verify the public deployment.
10. Record what changed and what remains unverified.

Do not combine unrelated feedback items into a broad refactor.

### 5. Preserve campaign and role boundaries

Every change must be checked against:

- manager workflow;
- setter/rep workflow;
- closer workflow;
- campaign 191 attribution;
- existing Atlanta/Route Erica behavior;
- mobile and desktop behavior;
- synthetic-only data boundary;
- no-score Solar pilot rules;
- HVAC offer-only behavior.

A Toledo improvement must not silently change Atlanta defaults or generic Route Blitzer behavior.

## Required next-session workflow

### Phase A — Observation intake

Do not edit code at first.

Ask the user to walk through the test and list:

- what worked well;
- what was confusing;
- what required too many taps;
- what labels or screens felt wrong;
- what a setter/rep would need next;
- what a manager would need next;
- what a closer would need next;
- what should be different before Erica’s team tests.

Create a concise feedback inventory in the session response or, if the user wants a persistent artifact, save it under `docs/field-sales-os/` with a date and `[REDACTED]` credentials policy.

### Phase B — Reproduction and baseline

For each item selected for work:

- reproduce it against the public URL;
- capture the exact route and role;
- inspect relevant public API responses;
- check browser/runtime logs if needed;
- compare against the original committed Route Blitzer implementation where appropriate;
- determine whether the problem is frontend, backend, data, authorization, routing, or expectation.

Do not claim a problem is fixed based on HTTP 200 alone. Verify the visible workflow.

### Phase C — Plan before implementation

Before writing code, provide a short implementation proposal containing:

- problem being solved;
- why it is a bug or improvement;
- proposed smallest change;
- files likely affected;
- data/API impact;
- regression risks;
- acceptance tests;
- explicit non-goals.

Wait for user approval when the change affects database records, role authorization, campaign state, deployment routing, or a broad shared component. Small frontend-only fixes may proceed when the requested behavior is unambiguous, but still state the scope.

### Phase D — Implementation and verification

After approval:

- edit only the necessary files;
- preserve unrelated working-tree changes;
- run full typecheck;
- run focused tests;
- run production builds;
- run `git diff --check`;
- restart only the existing Route Blitzer runtime if deployment is authorized;
- verify public health and the changed workflow;
- report actual tool output.

For shared disposable database tests, run database-mutating suites serially. Do not run them concurrently against the same fixture database.

## Suggested improvement backlog format

Start with an empty backlog and populate it from the user’s observations. Do not invent requests.

```text
ID: TOL-001
Title:
Category: P0/P1/P2/P3/Data/Evidence
Role:
Page/route:
Observed behavior:
Expected behavior:
Reproduction:
Acceptance criteria:
API/database impact:
Priority:
Status: untriaged
```

## Known technical facts

- Campaign 191 territory API returns HTTP 200 with `readiness: ready` and `territorySourceState: synthetic`.
- Campaign 191 returns one eligible target: neighborhood 264, ZIP 43551.
- Campaign readiness preview returns zero blockers and one matched neighborhood.
- The first recorded test visit is campaign-scoped and has outcome `callback`.
- Existing campaign, route, territory, visit, appointment, closer, return-visit, and deal APIs have prior automated acceptance coverage.
- The repository has a large uncommitted development tree. Do not use `git reset`, `git clean`, checkout-all, or broad formatting as a way to simplify it.
- One unrelated legacy team-foundation invite test may still fail because its old expectation is HTTP 200 while current validation returns HTTP 400. Do not let that unrelated test drive Toledo workflow changes.

## First response required in the new session

Respond with:

1. confirmation that S38 was read;
2. confirmation that the first Toledo visit is being preserved;
3. a request for the user’s improvement observations;
4. a promise to classify and prioritize them before implementation—not a promise to immediately code.

Do not automatically modify code, database data, Cloudflare, credentials, or deployment in the first response.
