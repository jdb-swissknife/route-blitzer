import { asc, eq } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import { db, teamMemberStatusEventsTable, teamMembershipsTable, teamsTable, usersTable } from "@workspace/db";
import { solarFirstForScope } from "../lib/campaign-product-policy";
import {
  requireTeamManager,
  requireTeamMember,
} from "../middlewares/local-auth";
import {
  TEAM_MEMBERSHIP_ROLES,
  TEAM_MEMBERSHIP_STATUSES,
  transitionTeamMembershipStatus,
  updateTeamMembershipRole,
} from "../lib/team-memberships";

const router: IRouter = Router();

function parsePositiveInteger(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function isTeamMembershipStatus(value: unknown): value is (typeof TEAM_MEMBERSHIP_STATUSES)[number] {
  return typeof value === "string" && (TEAM_MEMBERSHIP_STATUSES as readonly string[]).includes(value);
}

function isTeamMembershipRole(value: unknown): value is (typeof TEAM_MEMBERSHIP_ROLES)[number] {
  return typeof value === "string" && (TEAM_MEMBERSHIP_ROLES as readonly string[]).includes(value);
}

async function listTeamMembers(teamId: number) {
  return db
    .select({
      id: teamMembershipsTable.id,
      teamId: teamMembershipsTable.teamId,
      userId: teamMembershipsTable.userId,
      role: teamMembershipsTable.role,
      status: teamMembershipsTable.status,
      hiredAt: teamMembershipsTable.hiredAt,
      statusChangedAt: teamMembershipsTable.statusChangedAt,
      pausedAt: teamMembershipsTable.pausedAt,
      deactivatedAt: teamMembershipsTable.deactivatedAt,
      statusReason: teamMembershipsTable.statusReason,
      username: usersTable.username,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      lastLoginAt: usersTable.lastLoginAt,
    })
    .from(teamMembershipsTable)
    .innerJoin(usersTable, eq(teamMembershipsTable.userId, usersTable.id))
    .where(eq(teamMembershipsTable.teamId, teamId))
    .orderBy(asc(usersTable.lastName), asc(usersTable.firstName), asc(teamMembershipsTable.id));
}

router.get("/teams/current", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const [team] = await db
    .select({
      id: teamsTable.id,
      workspaceId: teamsTable.workspaceId,
      name: teamsTable.name,
      slug: teamsTable.slug,
      leaderUserId: teamsTable.leaderUserId,
      status: teamsTable.status,
    })
    .from(teamsTable)
    .where(eq(teamsTable.id, req.teamId!))
    .limit(1);

  if (!team) {
    res.status(404).json({ error: "Current team not found" });
    return;
  }

  res.json({
    team,
    campaignDefaults: { solarFirst: solarFirstForScope({ workspaceId: team.workspaceId, teamId: team.id }) },
    membership: {
      id: req.teamMembershipId,
      role: req.teamMembershipRole,
      status: req.teamMembershipStatus,
    },
  });
});

router.get("/teams/:teamId/members", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const teamId = parsePositiveInteger(String(req.params.teamId));
  if (!teamId) {
    res.status(400).json({ error: "Valid team id is required" });
    return;
  }
  if (teamId !== req.teamId) {
    res.status(404).json({ error: "Team not found" });
    return;
  }

  res.json({ members: await listTeamMembers(teamId) });
});

router.patch("/teams/:teamId/members/:teamMembershipId", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const teamId = parsePositiveInteger(String(req.params.teamId));
  const teamMembershipId = parsePositiveInteger(String(req.params.teamMembershipId));
  if (!teamId || !teamMembershipId) {
    res.status(400).json({ error: "Valid team and team membership ids are required" });
    return;
  }
  if (teamId !== req.teamId) {
    res.status(404).json({ error: "Team not found" });
    return;
  }

  const body = (req.body ?? {}) as { role?: unknown; status?: unknown; reason?: unknown };
  if (body.role === undefined && body.status === undefined) {
    res.status(400).json({ error: "role or status is required" });
    return;
  }
  if (body.role !== undefined && !isTeamMembershipRole(body.role)) {
    res.status(400).json({ error: "role must be leader, manager, or rep" });
    return;
  }
  if (body.status !== undefined && !isTeamMembershipStatus(body.status)) {
    res.status(400).json({ error: "status must be active, paused, or deactivated" });
    return;
  }
  if (body.reason !== undefined && (typeof body.reason !== "string" || body.reason.length > 500)) {
    res.status(400).json({ error: "reason must be a string no longer than 500 characters" });
    return;
  }

  const [target] = await db
    .select({ userId: teamMembershipsTable.userId })
    .from(teamMembershipsTable)
    .where(eq(teamMembershipsTable.id, teamMembershipId))
    .limit(1);
  if (!target) {
    res.status(404).json({ error: "Team membership not found" });
    return;
  }
  if (target.userId === req.userId && body.status === "deactivated") {
    res.status(400).json({ error: "Cannot deactivate your own account" });
    return;
  }

  try {
    if (body.status !== undefined) {
      await transitionTeamMembershipStatus({
        teamId,
        teamMembershipId,
        targetStatus: body.status,
        actorUserId: req.userId ?? null,
        reason: typeof body.reason === "string" ? body.reason : null,
      });
    }
    if (body.role !== undefined) {
      await updateTeamMembershipRole({ teamId, teamMembershipId, role: body.role });
    }
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : "Unable to update team membership" });
    return;
  }

  const [member] = (await listTeamMembers(teamId)).filter((row) => row.id === teamMembershipId);
  const events = await db
    .select({
      id: teamMemberStatusEventsTable.id,
      fromStatus: teamMemberStatusEventsTable.fromStatus,
      toStatus: teamMemberStatusEventsTable.toStatus,
      reason: teamMemberStatusEventsTable.reason,
      changedByUserId: teamMemberStatusEventsTable.changedByUserId,
      changedAt: teamMemberStatusEventsTable.changedAt,
    })
    .from(teamMemberStatusEventsTable)
    .where(eq(teamMemberStatusEventsTable.teamMembershipId, teamMembershipId))
    .orderBy(asc(teamMemberStatusEventsTable.changedAt), asc(teamMemberStatusEventsTable.id));

  res.json({ member, statusEvents: events });
});

export default router;
