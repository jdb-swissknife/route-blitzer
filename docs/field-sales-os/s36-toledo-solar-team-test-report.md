# S36 Toledo Solar D2D Team Test Implementation Report

Date: 2026-08-19
Status: disposable team test environment implemented and externally reachable; no production data or deployment

## Objective

Provide Erica and her initial team the full Route Blitzer application workflow for a Toledo Solar Blitz test:

- Solar is the primary targeting product.
- HVAC is secondary and offer-only.
- The application runs against the schema-complete disposable database `route_blitzer_blitz_test`.
- All territory, users, routes, and visits used for this slice are synthetic test fixtures.
- The legacy `route_blitzer` database is testing-only and is not real production data; it is no longer the active runtime database.

## Implemented environment

- Active API: port 8099.
- Active database: `route_blitzer_blitz_test` over the local PostgreSQL socket as role `root`.
- Source campaign: `Toledo Solar Blitz`, campaign 137, draft reference campaign.
- Team workflow campaign: `Toledo Solar D2D Workflow Test (synthetic)`, campaign 191, active test campaign.
- Synthetic territory: Toledo, Ohio, ZIP 43551.
- Synthetic neighborhood: `S36 Synthetic Toledo Neighborhood`, neighborhood 264.
- Campaign territory source state: `synthetic`.
- Scores: hidden; no solar score model is claimed.
- Route ordering: neutral and deterministic.
- Synthetic representatives:
  - `s36-erica-rep-1`;
  - `s36-erica-rep-2`.
- Synthetic manager: `s33-erica-visible-manager`.
- Test credentials are intentionally not recorded in this report: `[REDACTED]`.

A persistent route was generated for Rep 1:

- campaign: 191;
- membership: 27664;
- route plan: 32;
- route date: 2026-08-20;
- stops: 1.

## Verification

Passed against the disposable database:

- S36 synthetic fixture creation: PASS.
- S36 campaign-scoped visit acceptance: PASS.
- Visit creation: HTTP 201.
- Retry of the same visit: HTTP 200 and exactly one persisted idempotency row.
- Campaign-scoped visit history: PASS.
- Campaign visit attribution and summary suite: PASS.
- Setter/closer/appointment/return-visit/deal attribution suite: PASS.
- Campaign route generation and idempotency suite: PASS when run serially.
- Campaign territory and zone suite: PASS when run serially.
- Manager territory and neighborhood assignment suites: PASS.
- API TypeScript check: PASS.

Database-mutating integration suites must run serially against this shared disposable database. Running them concurrently caused fixture interference; that was a test execution error, not a production-data issue.

One unrelated pre-existing team-foundation test still fails its legacy invite expectation (`400` versus expected `200`). It is outside the Toledo campaign workflow and does not block the verified visit, route, appointment, closer, or deal path.

## Cloudflare access

The intended hostname is now configured and verified:

`https://route-blitzer.trustmvs.com`

Verification through Cloudflare:

- public app page: HTTP 200;
- page title: Sales Outreach;
- manager login: HTTP 200;
- authenticated session: HTTP 200;
- campaign list: HTTP 200;
- campaign 191 visible;
- synthetic Toledo territory: HTTP 200, ZIP 43551;
- campaign routes: HTTP 200, route plan 32 visible;
- mobile browser check: login and campaign territory loaded; no horizontal overflow.

The temporary `route-blitzer-demo.trustmvs.com` hostname was removed. No alternate demo hostname is part of the implementation.

## Boundary

This is a disposable test environment for Erica and her team. It is not production:

- no real customer, homeowner, parcel, or live territory data was used;
- no production connector was activated;
- no real invitations or external credentials were created;
- no production database was changed;
- no automatic CRM, campaign, territory, appointment, or staffing action was enabled;
- all synthetic campaign/territory/user records are local test fixtures.

## Next manual test

Use the intended Cloudflare URL from an external mobile device and walk through:

1. manager opens Toledo campaign and confirms Solar primary/HVAC secondary;
2. manager reviews the synthetic territory and Rep 1 route;
3. setter logs a visit;
4. manager assigns the closer;
5. closer reads the appointment brief/handoff;
6. closer records return visit and sale/no-sale outcome;
7. manager reviews attribution and summary.
