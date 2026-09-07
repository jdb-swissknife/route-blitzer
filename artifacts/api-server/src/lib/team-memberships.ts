import { and, asc, eq, inArray, ne } from "drizzle-orm";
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

export const TEAM_MEMBERSHIP_STATUSES = ["active", "paused", "deactivated"] as const;
export const TEAM_MEMBERSHIP_ROLES = ["leader", "manager", "rep"] as const;

export type CurrentTeamMembership = {
  id: number;
  teamId: number;
  workspaceId: number;
  role: TeamMembershipRole;
  status: TeamMembershipStatus;
  teamName: string;
  workspaceName: string;
};

function isTeamMembershipStatus(value: string): value is TeamMembershipStatus {
  return (TEAM_MEMBERSHIP_STATUSES as readonly string[]).includes(value);
}

function isTeamMembershipRole(value: string): value is TeamMembershipRole {
  return (TEAM_MEMBERSHIP_ROLES as readonly string[]).includes(value);
}

export async function getCurrentTeamMembership(userId: number): Promise<CurrentTeamMembership | null> {
  let membership;
  try {
    [membership] = await db
      .select({
        id: teamMembershipsTable.id,
        teamId: teamMembershipsTable.teamId,
        workspaceId: teamsTable.workspaceId,
        role: teamMembershipsTable.role,
        status: teamMembershipsTable.status,
        teamName: teamsTable.name,
        workspaceName: workspacesTable.name,
      })
      .from(teamMembershipsTable)
      .innerJoin(teamsTable, eq(teamMembershipsTable.teamId, teamsTable.id))
      .innerJoin(workspacesTable, eq(teamsTable.workspaceId, workspacesTable.id))
      .where(eq(teamMembershipsTable.userId, userId))
      .orderBy(asc(teamMembershipsTable.id))
      .limit(1);
  } catch (error) {
    // Older supervised/legacy databases do not have the canonical team
    // tables yet. Preserve legacy user-role auth instead of turning every
    // authenticated request into a noisy compatibility error.
    const cause = error instanceof Error && "cause" in error
      ? (error as Error & { cause?: unknown }).cause
      : null;
    const code = (value: unknown): unknown =>
      value && typeof value === "object" && "code" in value
        ? (value as { code?: unknown }).code
        : undefined;
    if (code(error) === "42P01" || code(cause) === "42P01") return null;
    throw error;
  }

  if (!membership || !isTeamMembershipRole(membership.role) || !isTeamMembershipStatus(membership.status)) {
    return null;
  }

  return {
    ...membership,
    role: membership.role as TeamMembershipRole,
    status: membership.status as TeamMembershipStatus,
  };
}

export async function getTeamMembershipForUser(userId: number) {
  try {
    const [membership] = await db
      .select()
      .from(teamMembershipsTable)
      .where(eq(teamMembershipsTable.userId, userId))
      .orderBy(asc(teamMembershipsTable.id))
      .limit(1);
    return membership ?? null;
  } catch (error) {
    const cause = error instanceof Error && "cause" in error
      ? (error as Error & { cause?: unknown }).cause
      : null;
    const code = (value: unknown): unknown =>
      value && typeof value === "object" && "code" in value
        ? (value as { code?: unknown }).code
        : undefined;
    if (code(error) === "42P01" || code(cause) === "42P01") return null;
    throw error;
  }
}

export async function transitionTeamMembershipStatus(input: {
  teamId: number;
  teamMembershipId: number;
  targetStatus: TeamMembershipStatus;
  actorUserId: number | null;
  reason?: string | null;
}) {
  if (!isTeamMembershipStatus(input.targetStatus)) {
    throw new Error("Invalid team membership status");
  }

  return db.transaction(async (tx) => {
    const [membership] = await tx
      .select()
      .from(teamMembershipsTable)
      .where(
        and(
          eq(teamMembershipsTable.id, input.teamMembershipId),
          eq(teamMembershipsTable.teamId, input.teamId),
        ),
      )
      .limit(1);

    if (!membership) {
      throw new Error("Team membership not found");
    }

    if (!isTeamMembershipStatus(membership.status)) {
      throw new Error("Team membership has an invalid status");
    }

    if (membership.status === input.targetStatus) {
      return { membership, changed: false };
    }

    const now = new Date();
    const [updatedMembership] = await tx
      .update(teamMembershipsTable)
      .set({
        status: input.targetStatus,
        statusChangedAt: now,
        pausedAt: input.targetStatus === "paused" ? now : null,
        deactivatedAt: input.targetStatus === "deactivated" ? now : null,
        statusReason: input.reason?.trim() || null,
        updatedAt: now,
      })
      .where(eq(teamMembershipsTable.id, membership.id))
      .returning();

    if (input.targetStatus === "deactivated") {
      await tx
        .update(usersTable)
        .set({ deactivatedAt: now })
        .where(eq(usersTable.id, membership.userId));
    } else if (membership.status === "deactivated") {
      await tx
        .update(usersTable)
        .set({ deactivatedAt: null })
        .where(eq(usersTable.id, membership.userId));
    }

    await tx.insert(teamMemberStatusEventsTable).values({
      teamMembershipId: membership.id,
      fromStatus: membership.status,
      toStatus: input.targetStatus,
      reason: input.reason?.trim() || null,
      changedByUserId: input.actorUserId,
      changedAt: now,
    });

    return { membership: updatedMembership, changed: true };
  });
}

export async function updateTeamMembershipRole(input: {
  teamId: number;
  teamMembershipId: number;
  role: TeamMembershipRole;
}) {
  if (!isTeamMembershipRole(input.role)) {
    throw new Error("Invalid team membership role");
  }

  return db.transaction(async (tx) => {
    const [membership] = await tx
      .select()
      .from(teamMembershipsTable)
      .where(
        and(
          eq(teamMembershipsTable.id, input.teamMembershipId),
          eq(teamMembershipsTable.teamId, input.teamId),
        ),
      )
      .limit(1);
    if (!membership) throw new Error("Team membership not found");

    const [team] = await tx
      .select({ leaderUserId: teamsTable.leaderUserId })
      .from(teamsTable)
      .where(eq(teamsTable.id, input.teamId))
      .limit(1);
    if (!team) throw new Error("Team not found");
    if (membership.role === "leader" && input.role !== "leader") {
      throw new Error("Assign another leader before changing the current leader role");
    }

    if (input.role === "leader") {
      await tx
        .update(teamMembershipsTable)
        .set({ role: "manager", updatedAt: new Date() })
        .where(
          and(
            eq(teamMembershipsTable.teamId, input.teamId),
            eq(teamMembershipsTable.role, "leader"),
            ne(teamMembershipsTable.id, membership.id),
          ),
        );
    }

    const [updatedMembership] = await tx
      .update(teamMembershipsTable)
      .set({ role: input.role, updatedAt: new Date() })
      .where(eq(teamMembershipsTable.id, membership.id))
      .returning();

    const userRole = input.role === "rep" ? "rep" : "manager";
    await tx.update(usersTable).set({ role: userRole }).where(eq(usersTable.id, membership.userId));

    if (input.role === "leader" && team.leaderUserId !== membership.userId) {
      await tx
        .update(teamsTable)
        .set({ leaderUserId: membership.userId, updatedAt: new Date() })
        .where(eq(teamsTable.id, input.teamId));
    }

    return updatedMembership;
  });
}

/**
 * Owner-controlled, one-time legacy bootstrap. It intentionally accepts the
 * exact legacy user IDs to migrate and never enumerates users or rewrites
 * unassigned invites. An empty member list may establish only the historical
 * workspace/team shell; it creates no memberships. It is not a startup operation.
 */
export async function bootstrapLegacyRouteEricaTeam(input: {
  members: Array<{ userId: number; role: TeamMembershipRole; status?: TeamMembershipStatus }>;
}) {
  const memberIds = input.members.map((member) => member.userId);
  if (memberIds.some((userId) => !Number.isInteger(userId) || userId <= 0) || new Set(memberIds).size !== memberIds.length) {
    throw new Error("Legacy bootstrap members must contain unique positive user IDs");
  }
  if (input.members.filter((member) => member.role === "leader").length > 1) {
    throw new Error("Legacy bootstrap may name at most one leader");
  }

  return db.transaction(async (tx) => {
    const workspaceSlug = "route-erica";
    const teamSlug = "route-erica-sales";

    const [existingWorkspace] = await tx
      .select()
      .from(workspacesTable)
      .where(eq(workspacesTable.slug, workspaceSlug))
      .limit(1);
    const [workspace] = existingWorkspace
      ? [existingWorkspace]
      : await tx
          .insert(workspacesTable)
          .values({
            name: "Route Erica",
            slug: workspaceSlug,
            verticalLabel: "Field Sales",
            countryCode: "US",
            stateCode: "GA",
            timezone: "America/New_York",
          })
          .returning();

    const [existingTeam] = await tx
      .select()
      .from(teamsTable)
      .where(and(eq(teamsTable.workspaceId, workspace.id), eq(teamsTable.slug, teamSlug)))
      .limit(1);
    const users = await tx.select().from(usersTable).where(inArray(usersTable.id, memberIds));
    if (users.length !== memberIds.length) throw new Error("One or more explicit legacy users do not exist");
    const leaderUserId = input.members.find((member) => member.role === "leader")?.userId ?? null;

    const [team] = existingTeam
      ? [existingTeam]
      : await tx
          .insert(teamsTable)
          .values({
            workspaceId: workspace.id,
            name: "Route Erica Sales Team",
            slug: teamSlug,
            leaderUserId,
            status: "active",
          })
          .returning();

    if (team.leaderUserId !== null && leaderUserId !== null && team.leaderUserId !== leaderUserId) {
      throw new Error("Route Erica team already has a different leader; refusing to mutate it");
    }

    let membershipsCreated = 0;
    let statusEventsCreated = 0;
    for (const member of input.members) {
      const user = users.find((candidate) => candidate.id === member.userId)!;
      const status: TeamMembershipStatus = member.status ?? (user.deactivatedAt ? "deactivated" : "active");
      const existingMembership = await tx
        .select()
        .from(teamMembershipsTable)
        .where(and(eq(teamMembershipsTable.teamId, team.id), eq(teamMembershipsTable.userId, user.id)))
        .limit(1);
      if (existingMembership[0]) {
        if (existingMembership[0].role !== member.role || existingMembership[0].status !== status) {
          throw new Error("Existing legacy membership conflicts with the explicit bootstrap request");
        }
        continue;
      }
      const [membership] = await tx
        .insert(teamMembershipsTable)
        .values({
          teamId: team.id,
          userId: user.id,
          role: member.role,
          status,
          hiredAt: user.createdAt,
          statusChangedAt: user.deactivatedAt ?? user.createdAt,
          deactivatedAt: user.deactivatedAt,
          statusReason: user.deactivatedAt ? "Backfilled from legacy deactivated account" : "Backfilled from legacy active account",
        })
        .onConflictDoNothing()
        .returning({ id: teamMembershipsTable.id });

      if (membership) {
        membershipsCreated++;
        await tx.insert(teamMemberStatusEventsTable).values({
          teamMembershipId: membership.id,
          fromStatus: null,
          toStatus: status,
          reason: user.deactivatedAt ? "Backfilled from legacy deactivated account" : "Backfilled from legacy active account",
          changedByUserId: null,
          changedAt: user.deactivatedAt ?? user.createdAt,
        });
        statusEventsCreated++;
      }
    }

    return {
      workspaceId: workspace.id,
      teamId: team.id,
      leaderUserId: team.leaderUserId ?? leaderUserId,
      membershipsCreated,
      statusEventsCreated,
    };
  });
}
