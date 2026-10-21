import type { Request, Response, NextFunction } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getCurrentTeamMembership } from "../lib/team-memberships";
import { logger } from "../lib/logger";

export interface RepPreviewContext {
  actorUserId: number;
  actorUsername: string;
  targetUserId: number;
  targetName: string;
}

declare global {
  namespace Express {
    interface Request {
      repPreview?: RepPreviewContext;
    }
  }
}

// Deliberately exclude invitations, manager/admin, agent/integration, setup,
// parcel-provider and streaming endpoints. New endpoints are not opted in.
const READ_PATHS = [
  /^\/auth\/(me|team-roles)\/?$/,
  /^\/my-zones\/?$/,
  /^\/neighborhoods(?:\/\d+(?:\/assignments)?)?\/?$/,
  /^\/homes(?:\/\d+)?\/?$/,
  /^\/visits(?:\/\d+(?:\/(?:notes|media))?)?\/?$/,
  /^\/appointments(?:\/(?:attention-count|unassigned-count|\d+(?:\/(?:brief|attribution|handoff))?))?\/?$/,
  /^\/jobs(?:\/\d+)?\/?$/,
  /^\/(?:availability(?:\/\d+)?|unavailability|closers|routes|products|suggestions)\/?$/,
  /^\/coach\/(?:xp-summary|visits)\/?$/,
  /^\/blitz-campaigns(?:\/(?:active|\d+(?:\/(?:routes(?:\/\d+)?|territory|zones|my-zone-homes|summary|claims))?))?\/?$/,
  /^\/territory-claims\/?$/,
  /^\/field-capture\/?$/,
];

/** Request-only effective identity. Never issues a cookie or changes account state. */
export async function repPreviewContext(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  res.setHeader("Cache-Control", "private, no-store");
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const rawId = String(req.params.repUserId ?? "");
  if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId))) {
    res.status(400).json({ error: "A valid rep user id is required" });
    return;
  }
  // Block before any downstream router, including auth and future endpoints.
  if (req.method !== "GET" && req.method !== "HEAD") {
    res
      .status(403)
      .json({
        error:
          "Rep portal preview is read-only. Return to your manager view to make changes.",
        code: "REP_PREVIEW_READ_ONLY",
      });
    return;
  }
  try {
    // Fresh database authorization, not cookie role assertions. No permissive
    // legacy fallback: without canonical membership team ownership is unknown.
    const [actor] = await db
      .select({
        id: usersTable.id,
        username: usersTable.username,
        deactivatedAt: usersTable.deactivatedAt,
        mustReset: usersTable.mustReset,
      })
      .from(usersTable)
      .where(eq(usersTable.id, req.userId))
      .limit(1);
    const actorMembership = actor
      ? await getCurrentTeamMembership(actor.id)
      : null;
    if (
      !actor ||
      actor.deactivatedAt ||
      actor.mustReset ||
      !actorMembership ||
      actorMembership.status === "deactivated" ||
      !["manager", "leader"].includes(actorMembership.role)
    ) {
      res
        .status(403)
        .json({
          error:
            "An owner/manager team membership and completed sign-in are required to preview reps.",
        });
      return;
    }
    const targetId = Number(rawId);
    const [target] = await db
      .select({
        id: usersTable.id,
        username: usersTable.username,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        deactivatedAt: usersTable.deactivatedAt,
      })
      .from(usersTable)
      .where(eq(usersTable.id, targetId))
      .limit(1);
    const membership = target
      ? await getCurrentTeamMembership(target.id)
      : null;
    if (
      !target ||
      target.deactivatedAt ||
      !membership ||
      membership.status === "deactivated" ||
      membership.role !== "rep" ||
      membership.teamId !== actorMembership.teamId ||
      membership.workspaceId !== actorMembership.workspaceId
    ) {
      res
        .status(404)
        .json({ error: "Rep portal is unavailable for this team." });
      return;
    }
    if (!READ_PATHS.some((pattern) => pattern.test(req.path))) {
      res
        .status(403)
        .json({
          error: "This screen is not available in the read-only rep preview.",
          code: "REP_PREVIEW_SCREEN_UNAVAILABLE",
        });
      return;
    }
    req.repPreview = {
      actorUserId: actor.id,
      actorUsername: actor.username,
      targetUserId: target.id,
      targetName:
        [target.firstName, target.lastName].filter(Boolean).join(" ") ||
        target.username,
    };
    req.userId = target.id;
    req.userRole = "rep";
    req.repName = target.username;
    req.mustReset = false; // No rep sign-in/password-reset is being performed.
    req.workspaceId = membership.workspaceId;
    req.teamId = membership.teamId;
    req.teamMembershipId = membership.id;
    req.teamMembershipRole = "rep";
    req.teamMembershipStatus = membership.status;
    if (req.path === "/auth/me") {
      logger.info(
        {
          actorUserId: actor.id,
          targetUserId: target.id,
          teamId: membership.teamId,
        },
        "Read-only rep portal preview opened",
      );
    }
    next();
  } catch (err) {
    logger.error(
      { actorUserId: req.userId },
      "Rep preview authorization unavailable",
    );
    res
      .status(503)
      .json({
        error: "Rep preview could not be authorized. Please try again.",
      });
  }
}
