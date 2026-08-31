# Slice 4 Route-Plan Compatibility Model

## Ownership model

`route_plans.blitz_campaign_id` is nullable. A null value identifies an existing legacy route plan. New campaign route plans set both `blitz_campaign_id` and `team_membership_id`; `rep_user_id` and `rep_name` are derived compatibility/lookup fields. The route service validates that the membership belongs to the campaign team, is an active canonical rep membership, and is a selected campaign participant before writing a route.

The service does not authorize from `rep_name`, a client-provided username, or `planning_scope_key`. Campaign route reads and mutations always carry the campaign ID and verify the authenticated workspace/team context.

## Legacy behavior

Existing null-scope route plans are not backfilled or rewritten. `/api/routes` lists only null-scope plans, legacy generation creates only null-scope plans, and the legacy status endpoint cannot mutate a campaign route plan. This keeps route history readable while preventing a guessed legacy route ID from crossing campaign scope.

Legacy route generation also deduplicates only against null-scope route plans. A campaign route is therefore not silently consumed by the global legacy planner, and campaign generation never consumes global legacy candidates.

## Campaign generation rule

A campaign route is generated from that campaign's built target rows only. Only `eligible` and `selected` target states with usable coordinates are candidates; stale, excluded, completed, missing, and arbitrary same-ZIP neighborhoods are ignored. A planned or active route for the same campaign/member/date is returned idempotently. The named partial unique index is a database backstop for the same invariant while allowing historical completed routes and all legacy null-scope rows.

Route stops snapshot the campaign target ID, score, tier, estimated knocks, order, and drive estimate. Route-plan and stop writes occur in one transaction. OSRM is used in production with a haversine fallback; tests inject or use the deterministic estimator and do not require external network access.
