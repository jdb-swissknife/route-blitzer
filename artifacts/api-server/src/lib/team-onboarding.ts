import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  teamMemberStatusEventsTable,
  teamMembershipsTable,
  teamsTable,
  usersTable,
  workspacesTable,
  type TeamMembershipRole,
  type TeamMembershipStatus,
} from "@workspace/db";

export type ExplicitTeamMember = {
  userId: number;
  role: TeamMembershipRole;
  status?: TeamMembershipStatus;
};

/**
 * Owner-controlled onboarding primitive. New clients are created only from an
 * explicit workspace, team, and pre-created member list. A repeated request
 * verifies the same state and never changes a membership, role, invite, or
 * another team's records.
 */
export async function onboardExplicitTeam(input: {
  workspace: { name: string; slug: string; stateCode?: string | null; timezone?: string };
  team: { name: string; slug: string };
  members: ExplicitTeamMember[];
}, connection: Pick<typeof db, "transaction"> = db) {
  if (!input.workspace.name.trim() || !input.workspace.slug.trim() || !input.team.name.trim() || !input.team.slug.trim()) {
    throw new Error("Workspace and team names and slugs are required");
  }
  if (input.members.length === 0) throw new Error("At least one explicit team member is required");
  const ids = input.members.map((member) => member.userId);
  if (ids.some((id) => !Number.isInteger(id) || id <= 0) || new Set(ids).size !== ids.length) {
    throw new Error("Team members must contain unique positive user IDs");
  }
  const leaders = input.members.filter((member) => member.role === "leader");
  if (leaders.length !== 1) throw new Error("Exactly one explicit team leader is required");

  return connection.transaction(async (tx) => {
    const [existingWorkspace] = await tx.select().from(workspacesTable).where(eq(workspacesTable.slug, input.workspace.slug)).limit(1);
    const [workspace] = existingWorkspace
      ? [existingWorkspace]
      : await tx.insert(workspacesTable).values({
          name: input.workspace.name.trim(),
          slug: input.workspace.slug.trim(),
          stateCode: input.workspace.stateCode ?? null,
          timezone: input.workspace.timezone ?? "America/New_York",
        }).returning();
    if (workspace.name !== input.workspace.name.trim()) throw new Error("Workspace slug already belongs to another workspace");

    const [existingTeam] = await tx.select().from(teamsTable)
      .where(and(eq(teamsTable.workspaceId, workspace.id), eq(teamsTable.slug, input.team.slug.trim())))
      .limit(1);
    const leaderUserId = leaders[0].userId;
    const [team] = existingTeam
      ? [existingTeam]
      : await tx.insert(teamsTable).values({
          workspaceId: workspace.id,
          name: input.team.name.trim(),
          slug: input.team.slug.trim(),
          leaderUserId,
          status: "active",
        }).returning();
    if (team.name !== input.team.name.trim() || team.leaderUserId !== leaderUserId) {
      throw new Error("Team slug already belongs to a different explicit onboarding request");
    }

    const users = await tx.select({ id: usersTable.id }).from(usersTable).where(inArray(usersTable.id, ids));
    if (users.length !== ids.length) throw new Error("One or more explicit team users do not exist");

    let membershipsCreated = 0;
    for (const member of input.members) {
      const status = member.status ?? "active";
      const [existingMembership] = await tx.select().from(teamMembershipsTable)
        .where(and(eq(teamMembershipsTable.teamId, team.id), eq(teamMembershipsTable.userId, member.userId)))
        .limit(1);
      if (existingMembership) {
        if (existingMembership.role !== member.role || existingMembership.status !== status) {
          throw new Error("Existing membership conflicts with the explicit onboarding request");
        }
        continue;
      }
      const [membership] = await tx.insert(teamMembershipsTable).values({
        teamId: team.id,
        userId: member.userId,
        role: member.role,
        status,
        statusReason: "Explicit team onboarding",
      }).returning();
      await tx.insert(teamMemberStatusEventsTable).values({
        teamMembershipId: membership.id,
        fromStatus: null,
        toStatus: status,
        reason: "Explicit team onboarding",
        changedByUserId: null,
      });
      membershipsCreated++;
    }
    return { workspaceId: workspace.id, teamId: team.id, leaderUserId, membershipsCreated };
  });
}