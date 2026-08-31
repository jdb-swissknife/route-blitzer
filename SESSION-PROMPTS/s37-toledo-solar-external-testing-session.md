# S37 — Toledo Solar Blitz External Testing Session

Start a fresh Hermes session in:

`/root/projects/route-blitzer`

Read this file first. This session is for Erica/team testing and answering questions. Do not change code, database data, Cloudflare routing, credentials, or deployment unless the user explicitly requests an implementation change.

## Current objective

Erica is testing the Toledo Solar Blitz first, followed by her team this week.

The application must be the full Route Blitzer app from this repository, using the updated solar schema. Solar is primary; HVAC is secondary and offer-only. This is not a demo, proposal page, or separate MindVault preview.

## Correct test URL

`https://route-blitzer.trustmvs.com`

Use this URL for external/mobile testing. Do not use `localhost`, the MindVault/S29 preview URL, or any hostname containing `demo`.

## Current runtime

- API: port 8099.
- Active database: `route_blitzer_blitz_test`.
- Database is disposable local test data only.
- The legacy `route_blitzer` database is also test-only, but it is schema-incomplete and is not the active runtime target.
- Cloudflare tunnel: existing `trustmvs-main` tunnel.
- Intended hostname record: proxied CNAME `route-blitzer.trustmvs.com` to the existing tunnel.
- No production deployment, production connector, or live customer data is involved.

## Active synthetic campaign

- Campaign: `Toledo Solar D2D Workflow Test (synthetic)`.
- Campaign ID: 191.
- Reference draft campaign: `Toledo Solar Blitz`, ID 137.
- Territory: synthetic Toledo, Ohio, ZIP 43551.
- Territory provenance: synthetic.
- Solar: targeting/primary.
- HVAC: offer-only/secondary.
- Scores: hidden.
- Route ordering: neutral.
- Qualification: detached residential.
- Synthetic manager username: `s33-erica-visible-manager`.
- Synthetic representatives:
  - `s36-erica-rep-1`;
  - `s36-erica-rep-2`.
- Test credentials: `[REDACTED]`. Never print or store them in a report.
- Persistent Rep 1 route plan: 32, one synthetic stop.

## What has already been verified

- Full repository typecheck: PASS.
- Full repository build: PASS.
- Manager login through Cloudflare: HTTP 200.
- Campaign list through Cloudflare: HTTP 200.
- Toledo territory through Cloudflare: HTTP 200.
- Route list through Cloudflare: HTTP 200.
- Mobile browser load through Cloudflare: PASS.
- No mobile horizontal overflow.
- Visit creation: PASS.
- Retry-safe visit creation: PASS.
- Campaign visit attribution and summary: PASS.
- Setter → appointment → closer brief/handoff → return visit → deal attribution: PASS.
- Campaign route generation and idempotency: PASS when shared DB-mutating suites are run serially.
- Campaign territory/zones: PASS when run serially.
- Manager territory and neighborhood assignment: PASS.

## Manual test path

Use an external phone/browser and walk through:

1. Open `https://route-blitzer.trustmvs.com`.
2. Sign in as the synthetic manager when testing manager functions.
3. Confirm the Toledo Solar campaign is visible.
4. Review synthetic territory ZIP 43551 and the Rep 1 route.
5. Test the setter visit workflow.
6. Assign or confirm a closer appointment.
7. Open the closer appointment brief/handoff.
8. Record a return visit.
9. Record a sale or no-sale outcome.
10. Review manager attribution and campaign summary.

When the user reports a problem, reproduce it against the public URL first. Capture the exact URL path, visible message, HTTP status if relevant, device/browser, and role used. Do not apply a workaround that hides a schema, routing, or authorization problem.

## Important boundaries

- Do not use or describe the MindVault/S29 preview URL as the Toledo app.
- Do not create another Cloudflare hostname.
- Do not change the active database to the legacy `route_blitzer` database.
- Do not activate the Route Blitzer ↔ MindVault connector.
- Do not invite real people or create production accounts without explicit authorization.
- Do not use real homeowner/customer data.
- Do not expose credentials, cookies, tokens, or connection strings.
- Do not commit, push, reset, or discard the existing working-tree changes.

## Known unrelated test issue

One legacy team-foundation test still expects an invite endpoint response of HTTP 200 while the current validation returns HTTP 400. This is unrelated to the verified Toledo visit, route, appointment, closer, and deal workflow. Shared database-mutating test suites must not run concurrently against the same disposable database.

## Supporting records

- Implementation report: `/root/projects/route-blitzer/docs/field-sales-os/s36-toledo-solar-team-test-report.md`.
- Main handoff: `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`.
- Reusable workflow prompt: `/root/projects/route-blitzer/SESSION-PROMPTS/s36-toledo-solar-reusable-d2d-workflow.md`.

## First response in the new session

Do not modify anything automatically. Confirm that the user is ready to test and ask whether they want to begin as:

- manager;
- setter/rep; or
- closer.
