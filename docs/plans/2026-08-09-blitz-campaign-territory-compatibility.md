# Slice 3 Territory Compatibility Model

Slice 3 keeps `planning_scope_key` as a legacy compatibility field for existing manager territory views and seed data. It is not an authorization boundary.

Campaign-owned zones use `zones.blitz_campaign_id`. Campaign-owned membership rows carry the same explicit campaign ID in `zone_neighborhoods.blitz_campaign_id`; both columns have explicit campaign foreign keys, and the shared territory service transactionally rejects zone/membership campaign mismatches. Legacy rows remain valid with both campaign columns null.

`zone_neighborhoods` no longer has the legacy global unique-neighborhood index. Active campaign membership is unique by `(blitz_campaign_id, neighborhood_id)`, allowing the same neighborhood to participate in different historical campaigns. Active membership inside one zone remains unique by `(zone_id, neighborhood_id)`. Membership replacement records `revoked_at` instead of deleting prior rows.

Campaign zone mutation validates the authenticated workspace/team, campaign targets, and active canonical team membership. A campaign zone owner is an active, non-deactivated `rep` membership on that campaign's team. Campaign APIs never accept `planningScopeKey` as authorization input and never fall back to manager-global territory.

Historical legacy zones are not automatically attached to the historical Route Erica campaign because their original campaign attribution cannot be proven from the existing data. They remain readable with null campaign scope. No route, visit, appointment, job, or legacy neighborhood score rows are rewritten by this slice.
