# Slice 5 — Campaign Builder UI and Canonical Roster

Status: implemented in the working tree

## Manager workflow

1. Open `Team` to view the authenticated workspace's canonical team. Every membership is shown as `active`, `paused`, or `deactivated`.
2. Use the status selector to request a consequential roster transition. The UI requires confirmation and an optional reason, then calls the scoped membership PATCH endpoint. Paused and deactivated members remain visible for history but are not selectable for new campaigns.
3. Open `Campaigns` and choose `New campaign`, or select a draft to resume it.
4. Configure basics, ZIP regions, product roles/weights, participants, and doors per rep per day.
5. Save the draft through the campaign API. The server remains the source of truth; retries update the existing campaign ID rather than creating another campaign.
6. Run `Save & preview` to display matched ZIPs/neighborhoods, estimated doors and rep-days, product readiness, score distribution, warnings, and activation blockers.
7. Acknowledge only the warnings required by the API, build campaign targets, and activate. The server enforces workspace/team scope, active membership eligibility, targeting-model rules, and the one-active-campaign constraint.
8. Open a campaign detail page to keep dates, product mix, participants, and campaign-scoped territory/zones/routes visible together. Historical campaigns are read-only and visually distinct from the active campaign.

## Data honesty

The UI displays solar and battery as unavailable when the backend does not have an approved targeting model. It does not invent a score or substitute a legacy score. Offer-only products are shown with zero targeting weight and are explicitly excluded from scoring.

## Production-readiness gate deferred

This slice does not access production or deploy. A separate readiness pass is still required for production-like schema/backfill, real authentication/session behavior, workspace isolation, agent/coaching and callback-cron wiring, OSRM/haversine behavior, clean browser workflow evidence, and disposition of unrelated full-suite failures.
