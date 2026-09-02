# Multi-Team Isolation Audit — 2026-09-02 (S62 Phase 2 + S66)

Scope: legacy operational surfaces (homes, visits, neighborhoods, zones,
manager endpoints, invites) in artifacts/api-server. Ownership model: rows
linked to a campaign (blitz_campaign_id set) belong to that campaign's team
via blitz_campaigns.team_id; rows with NULL campaign link are a shared
legacy pool.

Design contract (lib/team-scoping.ts, introduced S62, finished S66):
- campaign-scoped rows visible/writable only by the owning campaign's team
- campaign-NULL rows = shared legacy pool (residual risk, see below)
- no team (legacy auth) = behavior unchanged

## Fixed this session (S66, see final commit hash in git log)

| # | Endpoint / function | Was | Now | Severity |
|---|---------------------|-----|-----|----------|
| 1 | buildManagerZoneRows / buildCompatibleManagerZoneRows (lib/zones.ts) | returned ALL zones to any manager | accept teamId; campaign zones filtered to campaignIdsForTeam; legacy zones visible | P0 |
| 1 | GET /api/manager/zones (routes/manager.ts) | unscoped | passes req.teamId | P0 |
| 1 | GET /api/manager/territory | all neighborhoods | excludes other teams' claimed neighborhoods (visibleNeighborhoodIdsForTeam exclude-mode); own + untargeted legacy visible | P0 |
| 1 | GET /api/my-zones (routes/neighborhoods.ts) | unscoped | teamId threaded | P0 |
| 2 | GET /api/homes (list) | managers saw every team's campaign homes | campaignScopeCondition for managers with a team | P0 |
| 2 | GET /api/homes/:id | any manager could read any campaign home | campaignBelongsToTeam check, foreign = 404 | P0 |
| 2 | GET /api/homes?campaignId=N | query param trusted with NO campaign read check | requireReadableCampaign guard (404 foreign) | P0 |
| 3 | GET /api/neighborhoods (list) | managers saw all rows | manager scoping via visibleNeighborhoodIdsForTeam | P0 |
| 3 | POST /api/neighborhoods, PUT /api/neighborhoods/:id | mass-assignment of whole body, ANY rep could write | requireManager + requireAuth + field allowlist (name, city, zip, county, startAddress, notes, lat, lng, knockScore, scoreTier, scoreBreakdown) | P1 |
| 4 | GET /api/visits | managers saw ALL teams' visits | overlay: team campaign visits OR legacy visits in unclaimed neighborhoods; explicit campaignId filter unchanged | P0 |
| 5 | POST /api/manager/invites/:id/resend, DELETE /api/manager/invites/:id | fetched by id with NO team check | AND eq(teamId, req.teamId), 404 on mismatch | P1 |
| 6 | backfillRouteEricaTeam (lib/team-memberships.ts) | silent hazard | MULTI-TEAM GUARD comment; sweeps ALL users into team 1 on every index.ts boot | documented |

Regression coverage: artifacts/api-server/tests/multi-team-isolation.test.ts
(two workspaces/teams/campaigns + legacy pool; 10/10 green; full suite
75 -> 85 pass, zero new failures; the 17 remaining failures are pre-existing
on main — callback-cron.test.ts imports a nonexistent module, plus
coaching/agent-events/route-gen/return-visit/team-foundation issues that
predate this work, verified identical on a stashed clean tree).

s64 zone-planner browser gate: 11/11 PASS after the changes (territory +
planner + legacy zone visibility intact).

## Residual risks (accepted or next-session)

1. Legacy shared pool: campaign-NULL rows (homes, visits, neighborhoods,
   zones) remain visible to every team's managers. Migration of legacy rows
   into a team campaign must happen before team #2 onboarding, or the pool
   is accepted as shared. P1.
2. backfillRouteEricaTeam sweeps every user into team 1 at every boot
   (index.ts). MUST NOT run once a second team exists — a team-2 user would
   be silently re-enrolled into team 1 on restart. Real multi-team backfill
   design is next-session work. P0-blocker for team #2.
3. POST /api/manager/zones/boundary-preview: NO team guard — a manager can
   still preview membership/door counts for a ring drawn over another team's
   neighborhoods (read-only leakage of counts, no writes). Unfixed. P1.
4. /homes legacy rows (blitz_campaign_id NULL) in a neighborhood claimed by
   another team's campaign remain cross-team readable (only campaign-linked
   homes are scoped). P2.
5. Single-active-campaign-per-workspace: the old partial unique index was
   replaced by territory non-overlap (campaign-territory-claims), so
   multiple active campaigns per workspace are allowed; two active campaigns
   may not share a neighborhood. Multi-team workspaces rely on this —
   keep the claims migration intact. P2 (informational).
6. Manager-user endpoints (PATCH /manager/users/:id etc.) still operate on
   user ids without an explicit same-team check beyond membership
   transition logic. P2 (single-team today; revisit with #2).
