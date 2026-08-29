# Slice 6 — campaign visit attribution and product interest

## Attribution contract

A new visit receives `home_visits.blitz_campaign_id` only when the backend can prove all of the following from the authenticated session:

- the session has a canonical workspace, team, user, and active canonical membership;
- that membership is selected on the campaign;
- the campaign is `active` and the current date is inside its campaign window; and
- the visit neighborhood is a built, non-stale campaign target.

The browser cannot choose campaign attribution. A submitted campaign ID is ignored. Visits without this defensible context retain `NULL` attribution, including historical visits and visits to neighborhoods outside the active campaign target set. Visit edits preserve attribution because the update path does not accept a campaign field.

## Product-interest semantics

`home_visit_products` is a normalized, catalog-backed relation with one row per visit/product pair. Rows are created only for products explicitly selected by the rep during the visit. The active catalog currently supplies `hvac`, `solar`, and `battery`; campaign product selection is availability and never creates homeowner-interest rows.

- `interest_level`: `high`, `medium`, `low`, or `unknown`;
- `result`: `interested`, `not_interested`, `callback`, or `booked`;
- duplicate visit/product pairs are rejected by a unique index;
- inactive/missing catalog products are rejected;
- editing a visit replaces the relation rows transactionally, so repeated saves are idempotent;
- no rows are stored when no product was discussed.

Historical visits are not backfilled. Missing product-interest data is reported as `unknown / not captured`, not as zero interest.

## Summary endpoint

`GET /api/blitz-campaigns/:id/summary` uses authenticated workspace/team context and the campaign reader authorization path. It reports campaign day/window, target and estimated-door capacity, attributed activity, outcomes, rep and ZIP breakdowns, and explicit product-interest breakdowns. Closed-won and sold value are counted only through appointments directly linked to an attributed visit; no address/date heuristic is used.

The campaign detail page consumes the endpoint for loading, retry/error, empty, historical, and not-captured states. Reps are authorized by the backend; the UI does not turn a manager-only API into a rep view by hiding controls.

## Future Slice 7 handoff

The next slice may build the Sales Leader CoS action registry and text/voice administration layer. It must consume this summary and attribution contract rather than inferring campaign/product outcomes, and must not move campaign authorization into client commands.
