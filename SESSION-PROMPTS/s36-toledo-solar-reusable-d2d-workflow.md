# New Session Prompt — S36 Toledo Solar Reusable D2D Workflow

Copy everything inside the block below into a new Hermes session if work must continue in a fresh context.

```text
/goal

OBJECTIVE

Implement and verify the reusable Route Blitzer D2D workflow for the Toledo Solar campaign while preserving the product boundary:

- Route Blitzer is a reusable US-wide D2D field-sales application.
- Toledo Solar is one campaign/market configuration, not a separate app and not a replacement for the generic D2D core.
- The Georgia/Route Erica HVAC workflow is the operational reference implementation.
- Toledo must receive the same D2D workflow capabilities while retaining its Solar-specific configuration.
- Georgia territory, scores, customers, teams, jobs, visits, and legacy fixtures must never appear in Toledo context.

WORKSPACE

Repository:

`/root/projects/route-blitzer`

Disposable database allowed for controlled tests only:

`route_blitzer_blitz_test`

Do not deploy, commit, push, reset, clean, stash, discard, or rewrite unrelated worktree changes.

READ FIRST

1. This prompt.
2. `/root/projects/route-blitzer/SESSION-PROMPTS/s35-toledo-solar-release-gate-closeout.md`
3. `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
4. `/root/projects/route-blitzer/docs/field-sales-os/s33-implementation-report.md`
5. `/root/projects/route-blitzer/docs/plans/2026-07-13-market-route-os-template.md`
6. `/root/projects/route-blitzer/artifacts/sales-outreach/src/components/visit-form.tsx`
7. `/root/projects/route-blitzer/artifacts/api-server/src/routes/home-visits.ts`
8. `/root/projects/route-blitzer/artifacts/api-server/src/lib/blitz-campaigns.ts`

SAFETY AND DATA BOUNDARY

- Only use `route_blitzer_blitz_test` for test database writes.
- Accept only database hosts `localhost`, `127.0.0.1`, or `::1`.
- Derive and validate the database URL inside every database command.
- Never print credentials or full connection strings.
- Never read, print, copy, or summarize secret values from `.env` files.
- Do not alter production/canonical databases or live deployments.
- Do not alter or delete Atlanta/Georgia legacy records as part of this work.
- Do not invent verified Toledo territory, homeowners, contacts, scores, or public-record provenance.
- Synthetic territory is allowed only in the disposable database, must be clearly labeled synthetic, and requires explicit owner authorization for the data action.
- Keep the current Toledo Solar configuration: Solar primary, HVAC offer-only, unscored-neutral, hidden scores, neutral ordering, detached-residential qualification, ZIP 43551 OH.
- Do not activate or release the existing Toledo draft unless separately authorized.

PRODUCT BOUNDARY

Reusable D2D core:

- Workspace/team/member authentication and permissions.
- Campaign membership and context.
- ZIP/territory/neighborhood/home browsing.
- Zones and rep assignments.
- GPS/manual door logging.
- Visit outcomes, notes, photos, recordings, and offline draft persistence.
- Setter-to-closer handoff.
- Appointment creation and manager closer assignment.
- Closer return visits and normalized outcomes.
- Closed-won/lost and deal value attribution.
- Job stages.
- Manager reporting and coaching.
- Campaign-scoped history and auditability.

Configurable market/vertical layer:

- City/state/ZIPs/map center.
- Products and product roles.
- Qualification fields.
- Product dispositions.
- Scoring model and score visibility.
- Coaching/training copy.
- Data-source/provenance metadata.

Toledo Solar must use the reusable core with Solar-specific configuration. It must not inherit Atlanta ZIPs, Georgia maps, HVAC scores, Erica team data, or Georgia synthetic jobs.

CURRENT KNOWN GAPS TO FIX

- `@workspace/market-config` still exports Route Erica/Atlanta as the global default.
- Visit form defaults to Solar and embeds Solar/HVAC-specific fields directly in the base component.
- Visit history and some operational surfaces require explicit campaign filtering.
- Visit creation currently resolves attribution only from an active campaign with built targets; campaign context must be explicit and authorized.
- Toledo has no campaign targets/neighborhoods, so its map is correctly `territory_not_loaded` and cannot exercise visit logging until controlled territory exists.
- A legacy Augusta/Georgia runtime job exists with no `blitz_campaign_id`; it must remain untouched but must never appear in Toledo context.

IMPLEMENTATION ORDER

A. Campaign context contract

1. Define one reusable authenticated campaign-context resolution path for frontend and API operations.
2. Ensure selected campaign context survives mobile navigation and PWA reloads.
3. Require campaign scope for manager territory, visit history, jobs, appointments, coaching, and campaign reporting.
4. Never fall back from a selected Toledo campaign to global/Atlanta legacy endpoints.
5. Keep authorization server-side: workspace, team, active membership, campaign membership, and target eligibility must be checked by the API.

B. Neutral visit-log workflow

1. Keep the existing D2D outcomes and workflow from the Georgia implementation.
2. Remove Solar as an implicit base-app identity.
3. Make product-specific fields/dispositions campaign-configurable.
4. Preserve the existing Solar fields when the selected campaign includes Solar.
5. Preserve HVAC fields when HVAC is selected or offered.
6. Keep neutral fields available for any D2D campaign: address, homeowner identity, contact, property type, notes, outcome, next action, media, consent, and appointment context.
7. Ensure created visits carry the explicit campaign ID after server authorization.
8. Ensure return visits, appointments, handoffs, coaching cards, jobs, and deal attribution retain the same campaign ID.
9. Ensure visit history displays only the selected campaign’s visits.

C. Toledo Solar workflow

1. Reuse the Georgia D2D screens and capabilities.
2. Keep Solar primary and HVAC offer-only.
3. Keep scores hidden and route ordering neutral.
4. Keep detached-residential as a qualification requirement, not an inferred score.
5. Do not show Atlanta/Georgia data anywhere in Toledo context.
6. Show `territory_not_loaded` honestly until approved or explicitly synthetic territory is available.

D. Controlled synthetic acceptance fixture

Only after explicit authorization for the database action:

1. Create a separate clearly synthetic campaign or isolated synthetic territory fixture in `route_blitzer_blitz_test`.
2. Use synthetic neighborhood/home/address/contact values only.
3. Do not modify the existing Toledo draft or Atlanta records.
4. Exercise the complete workflow:
   - setter logs Not Home;
   - setter logs Book with notes and recording consent;
   - appointment is created;
   - manager assigns a closer;
   - closer reads handoff;
   - closer records return visit;
   - closed-won and deal value are recorded;
   - job stage is created;
   - manager sees campaign-scoped visit, appointment, attribution, and job.
5. Clean temporary synthetic operational rows after acceptance unless explicitly retained and documented.

E. Mobile acceptance

Use the persistent disposable URL:

`https://route-blitzer-test.trustmvs.com`

Verify at 390px and desktop:

- login/reset behavior;
- campaign context selection;
- Toledo Solar territory state;
- no Georgia leakage;
- visit draft persistence;
- GPS denial/manual address entry;
- outcome capture;
- notes/photo/recording consent;
- retry idempotency;
- setter/manager/closer handoff;
- return visit;
- sale/job state;
- campaign-scoped history.

VERIFICATION

Run real commands and report real output:

- focused visit/campaign/appointment/job tests;
- `pnpm run typecheck`;
- `pnpm run build`;
- `git diff --check`;
- guarded disposable database checks;
- public HTTPS health check;
- mobile/browser acceptance where available.

Do not fabricate territory, browser output, API responses, or test results. Keep technical readiness, territory readiness, owner authorization, and campaign activation as separate decisions.

FINISHING RULE

Do not stop at a plan. Implement the source changes that are authorized, run the relevant tests/builds, verify the result, and clearly identify any remaining blocker that requires explicit territory/data authorization.
```
