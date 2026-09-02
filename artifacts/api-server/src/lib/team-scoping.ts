import { and, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, blitzCampaignsTable, blitzCampaignTargetsTable } from "@workspace/db";

/**
 * Multi-team scoping for the legacy operational surfaces (homes, visits,
 * neighborhoods, zones). Those tables have no team column; ownership is
 * derivable only through blitz_campaigns.team_id:
 *
 *   - rows linked to a campaign (blitz_campaign_id set) are visible/writable
 *     only by members of that campaign's team;
 *   - rows with NULL blitz_campaign_id are the pre-canonical legacy pool,
 *     attributed to no team, and remain visible to managers (residual risk
 *     documented in .hermes/multi-team-audit-2026-09-02.md — migrate legacy
 *     rows into a team campaign before onboarding team #2).
 */

export async function campaignIdsForTeam(teamId: number | undefined): Promise<number[]> {
  if (!teamId) return [];
  const rows = await db
    .select({ id: blitzCampaignsTable.id })
    .from(blitzCampaignsTable)
    .where(eq(blitzCampaignsTable.teamId, teamId));
  return rows.map((row) => row.id);
}

/** true when campaignId belongs to the session team (false when unattributed). */
export async function campaignBelongsToTeam(campaignId: number, teamId: number | undefined): Promise<boolean> {
  if (!teamId) return false;
  const [row] = await db
    .select({ id: blitzCampaignsTable.id })
    .from(blitzCampaignsTable)
    .where(and(eq(blitzCampaignsTable.id, campaignId), eq(blitzCampaignsTable.teamId, teamId)))
    .limit(1);
  return Boolean(row);
}

/**
 * SQL condition for a campaign-id column: campaign rows restricted to the
 * team's campaigns, legacy NULL rows left open. Returns undefined when the
 * session has no team (legacy auth) so behavior is unchanged there.
 */
export function campaignScopeCondition(
  column: Parameters<typeof inArray>[0],
  teamCampaignIds: number[],
  hasTeam: boolean,
): SQL | undefined {
  if (!hasTeam) return undefined;
  // Empty team campaign list: only legacy rows remain visible.
  if (teamCampaignIds.length === 0) return isNull(column) as SQL;
  return or(isNull(column), inArray(column, teamCampaignIds)) as SQL;
}

/**
 * Neighborhood ids visible to a team: targets of the team's campaigns, plus
 * neighborhoods not targeted by any campaign at all (legacy pool). A
 * neighborhood targeted only by another team's campaign is invisible.
 */
export async function visibleNeighborhoodIdsForTeam(teamId: number | undefined): Promise<{
  scoped: boolean;
  includeIds?: number[];
  excludeIds?: number[];
}> {
  if (!teamId) return { scoped: false };
  const teamCampaigns = await campaignIdsForTeam(teamId);
  const teamTargetRows = teamCampaigns.length
    ? await db
        .select({ neighborhoodId: blitzCampaignTargetsTable.neighborhoodId })
        .from(blitzCampaignTargetsTable)
        .where(inArray(blitzCampaignTargetsTable.blitzCampaignId, teamCampaigns))
    : [];
  const claimedRows = await db
    .select({ neighborhoodId: blitzCampaignTargetsTable.neighborhoodId })
    .from(blitzCampaignTargetsTable)
    .where(sql`${blitzCampaignTargetsTable.neighborhoodId} is not null`);
  const claimed = new Set(claimedRows.map((row) => row.neighborhoodId));
  const includeIds = [...new Set(teamTargetRows.map((row) => row.neighborhoodId))];
  const excludeIds = [...claimed].filter((id) => !includeIds.includes(id));
  return { scoped: true, includeIds, excludeIds };
}
