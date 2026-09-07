import { and, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, blitzCampaignsTable, blitzCampaignTargetsTable, teamsTable, workspacesTable } from "@workspace/db";

/**
 * Multi-team scoping for the legacy operational surfaces (homes, visits,
 * neighborhoods, zones). Those tables have no team column; ownership is
 * derivable only through blitz_campaigns.team_id:
 *
 *   - rows linked to a campaign (blitz_campaign_id set) are visible/writable
 *     only by members of that campaign's team;
 *   - NULL-campaign legacy rows are not inherited by a newly onboarded team.
 *     They remain readable only to the explicit Route Erica legacy owner team
 *     (or legacy auth with no canonical team) until an owner-controlled data
 *     migration can attribute them. No rows are relabeled by this policy.
 */

const LEGACY_OWNER_WORKSPACE_SLUG = "route-erica";
const LEGACY_OWNER_TEAM_SLUG = "route-erica-sales";

export async function legacyDataVisibleToTeam(teamId: number | undefined): Promise<boolean> {
  if (!teamId) return true; // Compatibility for databases still using legacy auth.
  const [team] = await db
    .select({ workspaceSlug: workspacesTable.slug, teamSlug: teamsTable.slug })
    .from(teamsTable)
    .innerJoin(workspacesTable, eq(teamsTable.workspaceId, workspacesTable.id))
    .where(eq(teamsTable.id, teamId))
    .limit(1);
  return team?.workspaceSlug === LEGACY_OWNER_WORKSPACE_SLUG && team.teamSlug === LEGACY_OWNER_TEAM_SLUG;
}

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
  includeLegacy = true,
): SQL | undefined {
  if (!hasTeam) return undefined;
  if (teamCampaignIds.length === 0) return includeLegacy ? isNull(column) as SQL : sql`false`;
  return includeLegacy ? or(isNull(column), inArray(column, teamCampaignIds)) as SQL : inArray(column, teamCampaignIds) as SQL;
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
  if (!(await legacyDataVisibleToTeam(teamId))) {
    // Second and later teams see only their own attributed territory. This is
    // containment, not a data migration: NULL-campaign records stay untouched.
    return { scoped: true, includeIds };
  }
  const excludeIds = [...claimed].filter((id) => !includeIds.includes(id));
  return { scoped: true, includeIds, excludeIds };
}

export function neighborhoodScopeCondition(
  column: Parameters<typeof inArray>[0],
  scope: Awaited<ReturnType<typeof visibleNeighborhoodIdsForTeam>>,
): SQL | undefined {
  if (!scope.scoped) return undefined;
  if (scope.excludeIds?.length) return sql`${column} <> ALL(${sql.raw(`ARRAY[${scope.excludeIds.join(",")}]::int[]`)})`;
  if (scope.includeIds !== undefined) {
    return scope.includeIds.length ? inArray(column, scope.includeIds) as SQL : sql`false`;
  }
  return undefined;
}
