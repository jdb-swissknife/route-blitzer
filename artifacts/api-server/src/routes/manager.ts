import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, desc, eq, gte, isNull, inArray, ne, sql, ilike, or, exists, type SQL } from "drizzle-orm";
import {
  db,
  homeTasksTable,
  homeVisitsTable,
  homesTable,
  homeStatusOverridesTable,
  neighborhoodsTable,
  neighborhoodAssignmentsTable,
  neighborhoodAccessRequestsTable,
  usersTable,
  invitesTable,
  appointmentsTable,
  teamMembershipsTable,
  blitzCampaignsTable,
} from "@workspace/db";
import { zonesTable, zoneNeighborhoodsTable } from "../../../../lib/db/src/schema/zones";
import { canSeeAllReps, requireManager } from "../middlewares/local-auth";
import { campaignBelongsToTeam, legacyDataVisibleToTeam, neighborhoodScopeCondition, visibleNeighborhoodIdsForTeam } from "../lib/team-scoping";

// Guards a legacy (campaign-null) zone write: the zone must exist AND, when it
// is campaign-scoped, belong to the session team's campaign. Campaign-scoped
// writes are rejected outright (they must go through campaign endpoints).
async function requireTeamWritableLegacyZone(
  zoneId: number,
  teamId: number | undefined,
): Promise<{ ok: true; blitzCampaignId: number | null } | { ok: false; status: number; error: string; code?: string }> {
  const [zone] = await db
    .select({ id: zonesTable.id, blitzCampaignId: zonesTable.blitzCampaignId })
    .from(zonesTable)
    .where(eq(zonesTable.id, zoneId))
    .limit(1);
  if (!zone) return { ok: false, status: 404, error: "Zone not found" };
  if (zone.blitzCampaignId !== null) {
    if (!(await campaignBelongsToTeam(zone.blitzCampaignId, teamId))) {
      return { ok: false, status: 404, error: "Zone not found" };
    }
    return {
      ok: false,
      status: 409,
      error: "Campaign-scoped zones must be changed through the campaign zone endpoint",
      code: "CAMPAIGN_ZONE_SCOPE_REQUIRED",
    };
  }
  if (teamId && !(await legacyDataVisibleToTeam(teamId))) {
    return { ok: false, status: 404, error: "Zone not found" };
  }
  return { ok: true, blitzCampaignId: null };
}
import { generateShortCode, generateToken } from "../lib/password";
import { buildCompatibleManagerZoneRows, syncZonePrimaryAssignments, parseEstimatedKnocksFromScoreBreakdown } from "../lib/zones";
import { isValidRing, deriveMembership, pointInRing, ringArea, type Ring } from "../lib/zone-boundary";
import { getNeighborhoodHulls } from "../lib/parcel-hulls";
import { getTeamMembershipForUser, transitionTeamMembershipStatus } from "../lib/team-memberships";

const router: IRouter = Router();

/** Zero-area / too-small guard shared by the boundary PATCH (degenerate freehand strokes). */
const MIN_RING_AREA_DEG2 = 1e-6; // ~1 hectare: below this a "ring" is a sliver, not a zone
function ringHasZeroArea(ring: Ring): boolean {
  return ringArea(ring) < MIN_RING_AREA_DEG2;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeWhitespace(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

async function resolveAvailableUsername(base: string): Promise<string> {
  let candidate = normalizeWhitespace(base);
  let i = 2;
  while (true) {
    const [existing] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(and(ilike(usersTable.username, candidate), isNull(usersTable.deactivatedAt)))
      .limit(1);
    if (!existing) return candidate;
    candidate = `${normalizeWhitespace(base)} ${i}`;
    i++;
  }
}

type TerritoryStatus = "not_started" | "active" | "paused" | "completed" | "needs_revisit";

const COVERAGE_OVERRIDE_STATUSES = new Set<TerritoryStatus>([
  "not_started",
  "active",
  "paused",
  "completed",
  "needs_revisit",
]);

function getRepInitials(name: string | null | undefined): string | null {
  if (!name) return null;
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function computeSuggestedCoverageStatus(totalHomes: number, visitedHomes: number): TerritoryStatus {
  if (visitedHomes <= 0) return "not_started";
  if (totalHomes > 0 && visitedHomes >= totalHomes) return "completed";
  return "active";
}

function isTerritoryStatus(value: unknown): value is TerritoryStatus {
  return typeof value === "string" && COVERAGE_OVERRIDE_STATUSES.has(value as TerritoryStatus);
}

async function buildManagerTerritoryRows(neighborhoodIds?: number[], mode: "include" | "exclude" = "include") {
  const idList = neighborhoodIds?.length
    ? sql.raw(`ARRAY[${neighborhoodIds.map((id) => Number(id)).join(",")}]::int[]`)
    : undefined;
  const neighborhoodFilter = idList
    ? mode === "exclude"
      ? sql`NOT (${neighborhoodsTable.id} = ANY(${idList}))`
      : sql`${neighborhoodsTable.id} = ANY(${idList})`
    : undefined;

  const neighborhoods = await db
    .select({
      id: neighborhoodsTable.id,
      name: neighborhoodsTable.name,
      city: neighborhoodsTable.city,
      zip: neighborhoodsTable.zip,
      county: neighborhoodsTable.county,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      knockScore: neighborhoodsTable.knockScore,
      scoreTier: neighborhoodsTable.scoreTier,
      doorsKnocked: neighborhoodsTable.doorsKnocked,
      lastKnockedAt: neighborhoodsTable.lastKnockedAt,
      coverageOverrideStatus: neighborhoodsTable.coverageOverrideStatus,
      coverageOverrideAt: neighborhoodsTable.coverageOverrideAt,
      coverageOverrideByUserId: neighborhoodsTable.coverageOverrideByUserId,
    })
    .from(neighborhoodsTable)
    .where(neighborhoodFilter)
    .orderBy(desc(neighborhoodsTable.knockScore), neighborhoodsTable.name);

  if (neighborhoods.length === 0) {
    return [];
  }

  const ids = neighborhoods.map((row) => row.id);
  const selectedIdList = sql.raw(`ARRAY[${ids.join(",")}]::int[]`);

  const [assignments, pendingRequests, coverageCounts, overrideUsers] = await Promise.all([
    db
      .select({
        neighborhoodId: neighborhoodAssignmentsTable.neighborhoodId,
        userId: usersTable.id,
        name: usersTable.username,
        assignmentType: neighborhoodAssignmentsTable.assignmentType,
      })
      .from(neighborhoodAssignmentsTable)
      .innerJoin(usersTable, eq(neighborhoodAssignmentsTable.repUserId, usersTable.id))
      .where(
        and(
          sql`${neighborhoodAssignmentsTable.neighborhoodId} = ANY(${selectedIdList})`,
          isNull(neighborhoodAssignmentsTable.revokedAt),
          isNull(usersTable.deactivatedAt),
        ),
      )
      .orderBy(neighborhoodAssignmentsTable.neighborhoodId, asc(usersTable.username)),
    db
      .select({
        neighborhoodId: neighborhoodAccessRequestsTable.neighborhoodId,
        pendingRequestCount: sql<number>`count(*)::int`,
      })
      .from(neighborhoodAccessRequestsTable)
      .where(
        and(
          sql`${neighborhoodAccessRequestsTable.neighborhoodId} = ANY(${selectedIdList})`,
          eq(neighborhoodAccessRequestsTable.status, "pending"),
        ),
      )
      .groupBy(neighborhoodAccessRequestsTable.neighborhoodId),
    db
      .select({
        neighborhoodId: homesTable.neighborhoodId,
        totalHomes: sql<number>`count(*)::int`,
        visitedHomes: sql<number>`count(*) filter (where ${homesTable.lastVisitedAt} is not null)::int`,
        lastVisitAt: sql<Date>`max(${homesTable.lastVisitedAt})`,
      })
      .from(homesTable)
      .where(sql`${homesTable.neighborhoodId} = ANY(${selectedIdList})`)
      .groupBy(homesTable.neighborhoodId),
    db
      .select({
        id: usersTable.id,
        username: usersTable.username,
      })
      .from(usersTable)
      .where(sql`${usersTable.id} = ANY(${sql.raw(`ARRAY[${neighborhoods.map((row) => row.coverageOverrideByUserId ?? -1).join(",")}]::int[]`)})`),
  ]);

  const assignmentsByNeighborhood = new Map<number, typeof assignments>();
  for (const assignment of assignments) {
    const list = assignmentsByNeighborhood.get(assignment.neighborhoodId) ?? [];
    list.push(assignment);
    assignmentsByNeighborhood.set(assignment.neighborhoodId, list);
  }

  const pendingByNeighborhood = new Map<number, number>();
  for (const row of pendingRequests) {
    pendingByNeighborhood.set(row.neighborhoodId, row.pendingRequestCount);
  }

  const coverageByNeighborhood = new Map<number, (typeof coverageCounts)[number]>();
  for (const row of coverageCounts) {
    coverageByNeighborhood.set(row.neighborhoodId, row);
  }

  const overrideUserById = new Map<number, string>();
  for (const user of overrideUsers) {
    overrideUserById.set(user.id, user.username);
  }

  return neighborhoods.map((neighborhood) => {
    const territoryAssignments = assignmentsByNeighborhood.get(neighborhood.id) ?? [];
    const owner = territoryAssignments.find((assignment) => assignment.assignmentType === "primary") ?? null;
    const approvedReps = territoryAssignments.filter((assignment) => assignment.assignmentType !== "primary");
    const coverage = coverageByNeighborhood.get(neighborhood.id);
    const totalHomes = coverage?.totalHomes ?? 0;
    const visitedHomes = coverage?.visitedHomes ?? 0;
    const remainingHomes = Math.max(totalHomes - visitedHomes, 0);
    const coveragePct = totalHomes > 0 ? Math.round((visitedHomes / totalHomes) * 1000) / 10 : 0;
    const suggestedStatus = computeSuggestedCoverageStatus(totalHomes, visitedHomes);
    const overrideStatus = isTerritoryStatus(neighborhood.coverageOverrideStatus)
      ? neighborhood.coverageOverrideStatus
      : null;
    const effectiveStatus = overrideStatus ?? suggestedStatus;

    return {
      id: neighborhood.id,
      name: neighborhood.name,
      city: neighborhood.city,
      zip: neighborhood.zip,
      county: neighborhood.county,
      latitude: neighborhood.latitude,
      longitude: neighborhood.longitude,
      knockScore: neighborhood.knockScore,
      scoreTier: neighborhood.scoreTier,
      doorsKnocked: neighborhood.doorsKnocked,
      lastKnockedAt: neighborhood.lastKnockedAt?.toISOString?.() ?? neighborhood.lastKnockedAt ?? null,
      ownerRep: owner
        ? {
            userId: owner.userId,
            name: owner.name,
            initials: getRepInitials(owner.name),
          }
        : null,
      approvedReps: approvedReps.map((assignment) => ({
        userId: assignment.userId,
        name: assignment.name,
        initials: getRepInitials(assignment.name),
      })),
      pendingRequestCount: pendingByNeighborhood.get(neighborhood.id) ?? 0,
      coverage: {
        totalHomes,
        visitedHomes,
        remainingHomes,
        coveragePct,
        suggestedStatus,
        overrideStatus,
        effectiveStatus,
        overrideUpdatedAt: neighborhood.coverageOverrideAt?.toISOString?.() ?? neighborhood.coverageOverrideAt ?? null,
        overrideUpdatedByName: neighborhood.coverageOverrideByUserId
          ? overrideUserById.get(neighborhood.coverageOverrideByUserId) ?? null
          : null,
        lastVisitAt: coverage?.lastVisitAt?.toISOString?.() ?? coverage?.lastVisitAt ?? null,
      },
    };
  });
}

// ---------------------------------------------------------------------------
// GET /api/manager/users
// ---------------------------------------------------------------------------

router.get("/manager/users", requireManager, async (req: Request, res: Response): Promise<void> => {
  if (!req.teamId) {
    res.status(409).json({ error: "Canonical team context is required" });
    return;
  }

  const users = await db
    .select({
      id: usersTable.id,
      username: usersTable.username,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      role: usersTable.role,
      mustReset: usersTable.mustReset,
      lastLoginAt: usersTable.lastLoginAt,
      deactivatedAt: usersTable.deactivatedAt,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .innerJoin(
      teamMembershipsTable,
      and(
        eq(teamMembershipsTable.userId, usersTable.id),
        eq(teamMembershipsTable.teamId, req.teamId),
        eq(teamMembershipsTable.status, "active"),
      ),
    )
    .where(isNull(usersTable.deactivatedAt))
    .orderBy(desc(usersTable.role), usersTable.lastName, usersTable.firstName);

  const pendingInvites = await db
    .select({
      id: invitesTable.id,
      firstName: invitesTable.firstName,
      lastName: invitesTable.lastName,
      email: invitesTable.email,
      role: invitesTable.role,
      shortCode: invitesTable.shortCode,
      expiresAt: invitesTable.expiresAt,
    })
    .from(invitesTable)
    .where(and(
      eq(invitesTable.teamId, req.teamId),
      isNull(invitesTable.redeemedAt),
      gte(invitesTable.expiresAt, new Date()),
    ))
    .orderBy(invitesTable.expiresAt);

  res.json({ users, pendingInvites });
});

// ---------------------------------------------------------------------------
// POST /api/manager/invites
// ---------------------------------------------------------------------------

interface CreateInviteBody {
  firstName?: unknown;
  lastName?: unknown;
  email?: unknown;
  role?: unknown;
}

router.post("/manager/invites", requireManager, async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as CreateInviteBody;
  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = typeof body.role === "string" ? body.role : "";

  if (!firstName || firstName.length > 64) {
    res.status(400).json({ error: "firstName must be a non-empty string, max 64 characters" });
    return;
  }
  if (!lastName || lastName.length > 64) {
    res.status(400).json({ error: "lastName must be a non-empty string, max 64 characters" });
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "A valid email is required" });
    return;
  }
  if (role !== "manager" && role !== "rep") {
    res.status(400).json({ error: "role must be 'manager' or 'rep'" });
    return;
  }
  if (!req.teamId) {
    res.status(409).json({ error: "Canonical team context is required to create an invite" });
    return;
  }

  // Enforce 2-manager cap
  if (role === "manager") {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(usersTable)
      .where(and(eq(usersTable.role, "manager"), isNull(usersTable.deactivatedAt)));
    if (count >= 2) {
      res.status(409).json({ error: "Maximum 2 managers. Deactivate an existing manager first." });
      return;
    }
  }

  const username = await resolveAvailableUsername(`${firstName} ${lastName}`);
  const token = generateToken();
  const shortCode = generateShortCode();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const [invite] = await db
    .insert(invitesTable)
    .values({
      token,
      shortCode,
      firstName,
      lastName,
      email,
      role,
      teamId: req.teamId,
      createdBy: req.userId!,
      expiresAt,
    })
    .returning({ id: invitesTable.id });

  res.json({
    inviteId: invite.id,
    username,
    shortCode,
    token,
    expiresAt: expiresAt.toISOString(),
  });
});

// ---------------------------------------------------------------------------
// POST /api/manager/invites/:id/resend
// ---------------------------------------------------------------------------

router.post("/manager/invites/:id/resend", requireManager, async (req: Request, res: Response): Promise<void> => {
  const inviteId = Number(req.params.id);
  if (!inviteId) {
    res.status(400).json({ error: "Invalid invite id" });
    return;
  }

  // Team isolation: an invite can only be managed by its own team's managers.
  const [invite] = await db
    .select()
    .from(invitesTable)
    .where(req.teamId ? and(eq(invitesTable.id, inviteId), eq(invitesTable.teamId, req.teamId)) : eq(invitesTable.id, inviteId))
    .limit(1);

  if (!invite) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }

  if (invite.redeemedAt) {
    res.status(410).json({ error: "Already redeemed" });
    return;
  }
  if (invite.expiresAt < new Date()) {
    res.status(410).json({ error: "Invite expired" });
    return;
  }

  // Valid invite -- refresh 7-day window
  const shortCode = generateShortCode();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await db
    .update(invitesTable)
    .set({ shortCode, expiresAt })
    .where(eq(invitesTable.id, inviteId));

  res.json({ shortCode, expiresAt: expiresAt.toISOString() });
});

// ---------------------------------------------------------------------------

// --------------------------------------------------------------------------
// DELETE /api/manager/invites/:id
// --------------------------------------------------------------------------

router.delete("/manager/invites/:id", requireManager, async (req: Request, res: Response): Promise<void> => {
  const inviteId = Number(req.params.id);
  if (!inviteId) {
    res.status(400).json({ error: "Invalid invite id" });
    return;
  }

  // Team isolation: an invite can only be managed by its own team's managers.
  const [existing] = await db
    .select({ id: invitesTable.id })
    .from(invitesTable)
    .where(req.teamId ? and(eq(invitesTable.id, inviteId), eq(invitesTable.teamId, req.teamId)) : eq(invitesTable.id, inviteId))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }

  await db.delete(invitesTable).where(eq(invitesTable.id, inviteId));
  res.status(204).end();
});



// PATCH /api/manager/users/:id
// ---------------------------------------------------------------------------

interface UpdateUserBody {
  firstName?: unknown;
  lastName?: unknown;
  role?: unknown;
  deactivated?: unknown;
}

router.patch("/manager/users/:id", requireManager, async (req: Request, res: Response): Promise<void> => {
  const userId = Number(req.params.id);
  if (!userId) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }

  const body = (req.body ?? {}) as UpdateUserBody;

  // Block self-deactivation
  if (userId === req.userId && body.deactivated === true) {
    res.status(400).json({ error: "Cannot deactivate your own account" });
    return;
  }

  const [existing] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const updates: Record<string, unknown> = {};
  let membershipStatusHandled = false;

  // Deactivation / reactivation
  if (body.deactivated !== undefined) {
    const membership = await getTeamMembershipForUser(userId);
    if (membership && (!req.teamId || membership.teamId === req.teamId)) {
      await transitionTeamMembershipStatus({
        teamId: membership.teamId,
        teamMembershipId: membership.id,
        targetStatus: body.deactivated === true ? "deactivated" : "active",
        actorUserId: req.userId ?? null,
        reason: "Legacy manager user status update",
      });
      membershipStatusHandled = true;
    } else if (body.deactivated === true && !existing.deactivatedAt) {
      updates.deactivatedAt = new Date();
    } else if (body.deactivated === false && existing.deactivatedAt) {
      updates.deactivatedAt = null;
    }
  }

  // Role change
  if (typeof body.role === "string" && body.role !== existing.role) {
    if (body.role !== "manager" && body.role !== "rep") {
      res.status(400).json({ error: "role must be 'manager' or 'rep'" });
      return;
    }
    if (body.role === "manager") {
      // Enforce 2-manager cap. The DB hasn't been updated yet, so if the
      // existing user is already a manager we must count them (they stay a
      // manager unless being deactivated at the same time).
      // Subtract 1 for the user being changed if they ARE already a manager.
      const isAlreadyManager = existing.role === "manager";
      const alsoDeactivating = body.deactivated === true;
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(usersTable)
        .where(
          isAlreadyManager && !alsoDeactivating
            ? and(eq(usersTable.role, "manager"), isNull(usersTable.deactivatedAt), ne(usersTable.id, userId))
            : and(eq(usersTable.role, "manager"), isNull(usersTable.deactivatedAt)),
        );
      if (isAlreadyManager && !alsoDeactivating) {
        // Count the existing user too -- they count as active until this request commits
        if (count >= 2) {
          res.status(409).json({ error: "Maximum 2 managers. Deactivate an existing manager first." });
          return;
        }
      } else {
        if (count >= 2) {
          res.status(409).json({ error: "Maximum 2 managers. Deactivate an existing manager first." });
          return;
        }
      }
    }
    updates.role = body.role;
  }

  // Name changes - recompute username
  const newFirstName =
    typeof body.firstName === "string" ? normalizeWhitespace(body.firstName) : existing.firstName;
  const newLastName =
    typeof body.lastName === "string" ? normalizeWhitespace(body.lastName) : existing.lastName;

  if (newFirstName !== existing.firstName || newLastName !== existing.lastName) {
    if (!newFirstName || newFirstName.length > 64 || !newLastName || newLastName.length > 64) {
      res.status(400).json({ error: "firstName and lastName must be non-empty strings, max 64 characters" });
      return;
    }
    const baseUsername = `${newFirstName} ${newLastName}`;
    updates.firstName = newFirstName;
    updates.lastName = newLastName;
    updates.username = await resolveAvailableUsername(baseUsername);
  }

  if (Object.keys(updates).length === 0) {
    if (membershipStatusHandled) {
      const [current] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
      res.json({ user: current ?? existing });
      return;
    }
    res.json({ user: existing });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set(updates)
    .where(eq(usersTable.id, userId))
    .returning();

  res.json({ user: updated });
});

// ---------------------------------------------------------------------------
// DELETE /api/manager/users/:id
// ---------------------------------------------------------------------------

router.delete("/manager/users/:id", requireManager, async (req: Request, res: Response): Promise<void> => {
  const userId = Number(req.params.id);
  if (!userId) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }

  if (userId === req.userId) {
    res.status(400).json({ error: "Cannot deactivate your own account" });
    return;
  }

  const [existing] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const membership = await getTeamMembershipForUser(userId);
  if (membership && (!req.teamId || membership.teamId === req.teamId)) {
    await transitionTeamMembershipStatus({
      teamId: membership.teamId,
      teamMembershipId: membership.id,
      targetStatus: "deactivated",
      actorUserId: req.userId ?? null,
      reason: "Legacy manager user deletion request",
    });
  } else {
    await db
      .update(usersTable)
      .set({ deactivatedAt: new Date() })
      .where(eq(usersTable.id, userId));
  }

  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// GET /api/manager/territory
// ---------------------------------------------------------------------------

router.get("/manager/territory", requireManager, async (req: Request, res: Response): Promise<void> => {
  const scope = await visibleNeighborhoodIdsForTeam(req.teamId);
  if (scope.scoped && scope.includeIds?.length === 0 && !scope.excludeIds) {
    res.json({ neighborhoods: [] });
    return;
  }
  const neighborhoods = await buildManagerTerritoryRows(
    scope.scoped ? (scope.excludeIds ?? scope.includeIds) : undefined,
    scope.excludeIds ? "exclude" : "include",
  );
  res.json({ neighborhoods });
});

// ---------------------------------------------------------------------------
// GET /api/manager/zones
// ---------------------------------------------------------------------------

router.get("/manager/zones", requireManager, async (req: Request, res: Response): Promise<void> => {
  const planningScopeKey = typeof req.query.planningScopeKey === "string" ? req.query.planningScopeKey : undefined;
  const zones = await buildCompatibleManagerZoneRows({ planningScopeKey, teamId: req.teamId });
  res.json({ zones });
});

// ---------------------------------------------------------------------------
// PATCH /api/manager/zones/:id/owner
// ---------------------------------------------------------------------------

router.patch("/manager/zones/:id/owner", requireManager, async (req: Request, res: Response): Promise<void> => {
  const zoneId = Number(req.params.id);
  if (!Number.isInteger(zoneId) || zoneId <= 0) {
    res.status(400).json({ error: "Valid zone id is required" });
    return;
  }

  const rawOwnerRepUserId = (req.body ?? {}).ownerRepUserId;
  const ownerRepUserId = rawOwnerRepUserId == null || rawOwnerRepUserId === "" ? null : Number(rawOwnerRepUserId);
  if (ownerRepUserId !== null && (!Number.isInteger(ownerRepUserId) || ownerRepUserId <= 0)) {
    res.status(400).json({ error: "ownerRepUserId must be a positive integer or null" });
    return;
  }

  const zoneGuard = await requireTeamWritableLegacyZone(zoneId, req.teamId);
  if (!zoneGuard.ok) {
    res.status(zoneGuard.status).json({ error: zoneGuard.error, ...(zoneGuard.code ? { code: zoneGuard.code } : {}) });
    return;
  }

  if (ownerRepUserId !== null) {
    const [owner] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(and(eq(usersTable.id, ownerRepUserId), eq(usersTable.role, "rep"), isNull(usersTable.deactivatedAt)))
      .limit(1);

    if (!owner) {
      res.status(404).json({ error: "Active rep not found for ownerRepUserId" });
      return;
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(zonesTable)
      .set({ ownerRepUserId, updatedAt: new Date() })
      .where(eq(zonesTable.id, zoneId));

    await syncZonePrimaryAssignments(tx as unknown as typeof db, zoneId, ownerRepUserId, req.userId ?? null);
  });

  const [updatedZone] = await buildCompatibleManagerZoneRows({ zoneIds: [zoneId] });
  res.json({ zone: updatedZone });
});

// ---------------------------------------------------------------------------
// PATCH /api/manager/zones/:id/boundary
// ---------------------------------------------------------------------------

router.patch("/manager/zones/:id/boundary", requireManager, async (req: Request, res: Response): Promise<void> => {
  const zoneId = Number(req.params.id);
  if (!Number.isInteger(zoneId) || zoneId <= 0) {
    res.status(400).json({ error: "Valid zone id is required" });
    return;
  }

  const rawBoundary = (req.body ?? {}).boundary;
  // null clears the boundary; otherwise must be a valid ring.
  const boundary = rawBoundary == null ? null : rawBoundary;
  if (boundary !== null && !isValidRing(boundary)) {
    res.status(400).json({ error: "boundary must be null or a ring of [lng, lat] pairs (3-2000 points)" });
    return;
  }
  // Degenerate rings (identical/collinear points — e.g. a collapsed freehand
  // tap) have zero area and silently wipe a zone's membership; reject them.
  if (boundary !== null && ringHasZeroArea(boundary as Ring)) {
    res.status(400).json({ error: "boundary has no area — drag out a shape that covers real ground" });
    return;
  }

  const zoneGuard = await requireTeamWritableLegacyZone(zoneId, req.teamId);
  if (!zoneGuard.ok) {
    res.status(zoneGuard.status).json({ error: zoneGuard.error, ...(zoneGuard.code ? { code: zoneGuard.code } : {}) });
    return;
  }

  // Slice 2c: derive and persist zone memberships from the boundary in the
  // same transaction as the boundary write (planner-zone equivalent of the
  // campaign apply step; see blitz-campaign-territory.ts). A null boundary
  // revokes all memberships.
  let derivedNeighborhoodIds: number[] = [];
  if (boundary !== null) {
    if (!req.teamId) {
      res.status(403).json({ error: "Canonical team membership is required" });
      return;
    }
    const neighborhoods = await getNeighborhoodsWithHullsForScope(undefined, req.teamId);
    derivedNeighborhoodIds = neighborhoods
      .filter((nb) => deriveMembership(boundary as Ring, nb))
      .map((nb) => nb.id);
  }

  await db.transaction(async (tx) => {
    await tx
      .update(zonesTable)
      .set({ boundary, updatedAt: new Date() })
      .where(eq(zonesTable.id, zoneId));

    const now = new Date();
    await tx
      .update(zoneNeighborhoodsTable)
      .set({ revokedAt: now })
      .where(and(eq(zoneNeighborhoodsTable.zoneId, zoneId), isNull(zoneNeighborhoodsTable.revokedAt)));

    if (derivedNeighborhoodIds.length > 0) {
      await tx.insert(zoneNeighborhoodsTable).values(derivedNeighborhoodIds.map((neighborhoodId) => ({
        zoneId,
        neighborhoodId,
        blitzCampaignId: null,
      })));
    }

    const [currentOwner] = await tx
      .select({ ownerRepUserId: zonesTable.ownerRepUserId })
      .from(zonesTable)
      .where(eq(zonesTable.id, zoneId))
      .limit(1);
    if (currentOwner?.ownerRepUserId != null) {
      await syncZonePrimaryAssignments(tx as unknown as typeof db, zoneId, currentOwner.ownerRepUserId, req.userId ?? null);
    }
  });

  const [updatedZone] = await buildCompatibleManagerZoneRows({ zoneIds: [zoneId] });
  res.json({ zone: updatedZone });
});

// ---------------------------------------------------------------------------
// POST /api/manager/zones/boundary-preview
// Derive neighborhood membership for a candidate boundary without saving.
// Body: { boundary: [lng, lat][], planningScopeKey?: string }
// ---------------------------------------------------------------------------

router.post("/manager/zones/boundary-preview", requireManager, async (req: Request, res: Response): Promise<void> => {
  const { boundary, planningScopeKey } = req.body ?? {};
  if (!isValidRing(boundary)) {
    res.status(400).json({ error: "boundary must be a ring of [lng, lat] pairs (3-2000 points)" });
    return;
  }
  const ring = boundary as Ring;

  if (!req.teamId) {
    res.status(403).json({ error: "Canonical team membership is required" });
    return;
  }
  const neighborhoods = await getNeighborhoodsWithHullsForScope(planningScopeKey, req.teamId);
  const members = neighborhoods.filter((nb) => deriveMembership(ring, nb));

  // In-ring door count (S63): count real homes whose coordinates fall inside
  // the drawn ring, not a legacy scoreBreakdown estimate. Falls back to the
  // parsed estimate for member neighborhoods with no home coordinates.
  const memberIds = members.map((nb) => nb.id);
  let homesInRing = 0;
  let fallbackEstimate = 0;
  if (memberIds.length > 0) {
    const homeRows = await db
      .select({ latitude: homesTable.latitude, longitude: homesTable.longitude })
      .from(homesTable)
      .where(inArray(homesTable.neighborhoodId, memberIds));
    let withCoords = 0;
    for (const home of homeRows) {
      if (home.latitude == null || home.longitude == null) continue;
      withCoords += 1;
      if (pointInRing(home.longitude, home.latitude, ring)) homesInRing += 1;
    }
    if (withCoords === 0) {
      fallbackEstimate = members.reduce((sum, nb) => sum + (nb.estimatedKnocks ?? 0), 0);
    }
  }

  res.json({
    neighborhoodIds: memberIds,
    counts: {
      neighborhoods: members.length,
      estimatedDoors: homesInRing > 0 || memberIds.length === 0 ? homesInRing : fallbackEstimate,
      doorsSource: homesInRing > 0 ? "in_ring_homes" : (memberIds.length > 0 && fallbackEstimate > 0 ? "estimate" : "none"),
    },
  });
});

async function getNeighborhoodsWithHullsForScope(planningScopeKey: string | undefined, teamId: number) {
  const scope = await visibleNeighborhoodIdsForTeam(teamId);
  const scopeCondition = neighborhoodScopeCondition(neighborhoodsTable.id, scope);
  const rows = await db
    .select({
      id: neighborhoodsTable.id,
      name: neighborhoodsTable.name,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      scoreBreakdown: neighborhoodsTable.scoreBreakdown,
    })
    .from(neighborhoodsTable)
    .where(scopeCondition);

  const hulls = getNeighborhoodHulls(rows.map((r) => ({ id: r.id, name: r.name })));

  return rows.map((r) => ({
    id: r.id,
    latitude: r.latitude,
    longitude: r.longitude,
    estimatedKnocks: parseEstimatedKnocksFromScoreBreakdown(r.scoreBreakdown),
    hull: hulls.get(r.id) ?? null,
  }));
}

// ---------------------------------------------------------------------------
// POST /api/manager/neighborhoods/:id/coverage-override
// ---------------------------------------------------------------------------

router.post("/manager/neighborhoods/:id/coverage-override", requireManager, async (req: Request, res: Response): Promise<void> => {
  const neighborhoodId = Number(req.params.id);
  if (!Number.isInteger(neighborhoodId) || neighborhoodId <= 0) {
    res.status(400).json({ error: "Valid neighborhood id is required" });
    return;
  }

  const rawStatus = (req.body ?? {}).status;
  const status = rawStatus == null || rawStatus === "" ? null : rawStatus;
  if (status !== null && !isTerritoryStatus(status)) {
    res.status(400).json({ error: "status must be one of not_started, active, paused, completed, needs_revisit, or null" });
    return;
  }

  const [existing] = await db
    .select({ id: neighborhoodsTable.id })
    .from(neighborhoodsTable)
    .where(eq(neighborhoodsTable.id, neighborhoodId))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Neighborhood not found" });
    return;
  }

  await db
    .update(neighborhoodsTable)
    .set({
      coverageOverrideStatus: status,
      coverageOverrideAt: status ? new Date() : null,
      coverageOverrideByUserId: status ? req.userId ?? null : null,
      updatedAt: new Date(),
    })
    .where(eq(neighborhoodsTable.id, neighborhoodId));

  const [territory] = await buildManagerTerritoryRows([neighborhoodId]);
  res.json(territory);
});

// ---------------------------------------------------------------------------
// PATCH /api/manager/homes/:id/status-override
// ---------------------------------------------------------------------------

const HOME_STATUS_OVERRIDE_VALUES = new Set([
  "to_knock",
  "retry_not_home",
  "callback_due",
  "booked",
  "not_interested",
]);

router.patch("/manager/homes/:id/status-override", requireManager, async (req: Request, res: Response): Promise<void> => {
  const homeId = Number(req.params.id);
  if (!Number.isInteger(homeId) || homeId <= 0) {
    res.status(400).json({ error: "Valid home id is required" });
    return;
  }

  const rawStatus = (req.body ?? {}).status;
  const status = rawStatus == null || rawStatus === "" ? null : String(rawStatus);
  const reason = typeof (req.body ?? {}).reason === "string" ? req.body.reason.trim() : "";
  if (status !== null && !HOME_STATUS_OVERRIDE_VALUES.has(status)) {
    res.status(400).json({ error: "status must be to_knock, retry_not_home, callback_due, booked, not_interested, or null" });
    return;
  }
  if (status !== null && !reason) {
    res.status(400).json({ error: "A reason is required when applying a home status override" });
    return;
  }

  const [existing] = await db
    .select({ id: homesTable.id, currentStatus: homesTable.currentStatus, statusOverride: homesTable.statusOverride })
    .from(homesTable)
    .where(eq(homesTable.id, homeId))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Home not found" });
    return;
  }

  const previousStatus = existing.statusOverride ?? existing.currentStatus;
  const [updated] = await db.transaction(async (tx) => {
    const [updatedHome] = await tx
      .update(homesTable)
      .set({
        statusOverride: status,
        statusOverrideAt: status ? new Date() : null,
        statusOverrideByUserId: status ? req.userId ?? null : null,
        statusOverrideReason: status ? reason : null,
        updatedAt: new Date(),
      })
      .where(eq(homesTable.id, homeId))
      .returning({
        id: homesTable.id,
        statusOverride: homesTable.statusOverride,
        statusOverrideAt: homesTable.statusOverrideAt,
        statusOverrideByUserId: homesTable.statusOverrideByUserId,
        statusOverrideReason: homesTable.statusOverrideReason,
        derivedStatus: homesTable.currentStatus,
      });
    await tx.insert(homeStatusOverridesTable).values({
      homeId,
      previousStatus,
      newStatus: status,
      reason: status ? reason : "Cleared manager status override",
      changedByUserId: req.userId ?? null,
    });
    return [updatedHome];
  });

  res.json({ home: updated });
});

// ---------------------------------------------------------------------------
// GET /api/manager/summary
// ---------------------------------------------------------------------------

// Aggregates field activity across all neighborhoods, reps, homes, and tasks
// for a manager / sales-leader big-picture view. Manager only.
router.get("/manager/summary", requireManager, async (req: Request, res: Response): Promise<void> => {
  const sinceParam = typeof req.query.since === "string" ? req.query.since : null;
  const since = sinceParam ? new Date(sinceParam) : null;
  const validSince = since && !Number.isNaN(since.getTime()) ? since : null;
  const repFilter = typeof req.query.repName === "string" ? req.query.repName : null;
  const repUserIdParam = typeof req.query.repUserId === "string" ? Number(req.query.repUserId) : null;
  const campaignIdParam = typeof req.query.campaignId === "string" ? Number(req.query.campaignId) : null;
  if (campaignIdParam !== null && (!Number.isInteger(campaignIdParam) || campaignIdParam <= 0)) {
    res.status(400).json({ error: "campaignId must be a positive integer" });
    return;
  }
  if (campaignIdParam !== null) {
    const [campaign] = await db
      .select({ id: blitzCampaignsTable.id })
      .from(blitzCampaignsTable)
      .where(and(eq(blitzCampaignsTable.id, campaignIdParam), eq(blitzCampaignsTable.teamId, req.teamId ?? -1)))
      .limit(1);
    if (!campaign) {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }
  }

  // Resolve repUserId to username when provided (correct path) or repName is absent
  let effectiveRepFilter: string | null = repFilter;
  if (repUserIdParam && Number.isFinite(repUserIdParam)) {
    const [user] = await db
      .select({ username: usersTable.username })
      .from(usersTable)
      .where(eq(usersTable.id, repUserIdParam))
      .limit(1);
    effectiveRepFilter = user?.username ?? null;
  }

  // Build the base WHERE condition used across all visit queries.
  // Use repUserId when provided (correct path), falling back to repName for
  // legacy rows that have no rep_user_id.
  const visitConditions = [];
  if (validSince) visitConditions.push(gte(homeVisitsTable.visitedAt, validSince));
  if (campaignIdParam !== null) visitConditions.push(eq(homeVisitsTable.blitzCampaignId, campaignIdParam));
  if (repUserIdParam && Number.isFinite(repUserIdParam)) {
    // Exact userId match -- this is the correct filter path
    visitConditions.push(eq(homeVisitsTable.repUserId, repUserIdParam));
  } else if (effectiveRepFilter) {
    // Manager filtering by username -- use OR so legacy rows with no repUserId
    // but matching repName are also included
    visitConditions.push(
      or(
        eq(homeVisitsTable.repUserId, repUserIdParam ?? -1),
        eq(homeVisitsTable.repName, effectiveRepFilter),
      ) ?? sql`true`,
    );
  }
  const visitWhere = visitConditions.length > 0 ? and(...visitConditions) : sql`true`;

  // For homes/tasks queries, filter by rep via the homesTable.lastRepName
  const homeRepCondition = effectiveRepFilter ? eq(homesTable.lastRepName, effectiveRepFilter) : sql`true`;
  const campaignHomeCondition = campaignIdParam === null
    ? sql`true`
    : exists(
        db
          .select({ id: homeVisitsTable.id })
          .from(homeVisitsTable)
          .innerJoin(blitzCampaignsTable, eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id))
          .where(and(
            eq(homeVisitsTable.homeId, homesTable.id),
            eq(homeVisitsTable.blitzCampaignId, campaignIdParam),
            eq(blitzCampaignsTable.teamId, req.teamId ?? -1),
          )),
      );
  const campaignTaskCondition = campaignIdParam === null
    ? sql`true`
    : exists(
        db
          .select({ id: homeVisitsTable.id })
          .from(homeVisitsTable)
          .innerJoin(blitzCampaignsTable, eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id))
          .where(and(
            eq(homeVisitsTable.id, homeTasksTable.sourceVisitId),
            eq(homeVisitsTable.blitzCampaignId, campaignIdParam),
            eq(blitzCampaignsTable.teamId, req.teamId ?? -1),
          )),
      );

  // --- Visit outcome counts ---
  const outcomeRows = await db
    .select({
      outcome: homeVisitsTable.outcome,
      count: sql<number>`count(*)::int`,
    })
    .from(homeVisitsTable)
    .where(visitWhere)
    .groupBy(homeVisitsTable.outcome);

  const outcomes: Record<string, number> = {};
  let totalVisits = 0;
  for (const row of outcomeRows) {
    outcomes[row.outcome] = row.count;
    totalVisits += row.count;
  }

  const bookedCount = outcomes["book"] ?? 0;
  const callbackCount = outcomes["callback"] ?? 0;
  const notInterestedCount = outcomes["not_interested"] ?? 0;
  const notHomeCount = outcomes["not_home"] ?? 0;

  // Contact rate = (booked + callback + not_interested) / total
  // These are outcomes where someone answered the door.
  const contactedCount = bookedCount + callbackCount + notInterestedCount;
  const conversionRate = totalVisits > 0 ? bookedCount / totalVisits : 0;
  const contactRate = totalVisits > 0 ? contactedCount / totalVisits : 0;

  // --- Distinct homes and neighborhoods touched ---
  const distinctHomes = await db
    .select({ count: sql<number>`count(distinct ${homeVisitsTable.homeId})::int` })
    .from(homeVisitsTable)
    .where(visitWhere);

  const distinctNeighborhoods = await db
    .select({ count: sql<number>`count(distinct ${homeVisitsTable.neighborhoodId})::int` })
    .from(homeVisitsTable)
    .where(visitWhere);

  // --- Per-rep breakdown --
  // Use COALESCE so legacy rows with no repUserId fall back to repName for grouping.
  // Managers see all reps; when ?repUserId= is set, restrict to just that rep.
  const repGroupByCondition = repUserIdParam
    ? eq(homeVisitsTable.repUserId, repUserIdParam)
    : sql`true`;
  const repRows = await db
    .select({
      repName: homeVisitsTable.repName,
      repUserId: sql<number>`max(${homeVisitsTable.repUserId})`.as("rep_user_id"),
      visits: sql<number>`count(*)::int`,
      booked: sql<number>`count(*) filter (where ${homeVisitsTable.outcome} = 'book')::int`,
      callbacks: sql<number>`count(*) filter (where ${homeVisitsTable.outcome} = 'callback')::int`,
      distinctHomes: sql<number>`count(distinct ${homeVisitsTable.homeId})::int`,
    })
    .from(homeVisitsTable)
    .where(and(visitWhere, repGroupByCondition))
    .groupBy(homeVisitsTable.repName)
    .orderBy(desc(sql`count(*)`));

  const byRep = repRows.map((r) => ({
    repName: r.repName ?? "Unassigned",
    repUserId: r.repUserId ?? null,
    visits: r.visits,
    booked: r.booked,
    callbacks: r.callbacks,
    conversion: r.visits > 0 ? r.booked / r.visits : 0,
    distinctHomes: r.distinctHomes,
  }));

  // --- Upcoming appointments (booked_for_at in the future) ---
  const now = new Date();
  const upcomingAppointments = await db
    .select({
      id: homesTable.id,
      displayAddress: homesTable.displayAddress,
      neighborhoodName: neighborhoodsTable.name,
      neighborhoodId: homesTable.neighborhoodId,
      bookedForAt: homesTable.bookedForAt,
      contactName: homesTable.contactName,
      contactPhone: homesTable.contactPhone,
      lastRepName: homesTable.lastRepName,
    })
    .from(homesTable)
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(eq(homesTable.currentStatus, "booked"), gte(homesTable.bookedForAt, now), homeRepCondition, campaignHomeCondition))
    .orderBy(homesTable.bookedForAt);

  // --- Open tasks (callbacks + appointments not yet done) ---
  const openTasks = await db
    .select({
      id: homeTasksTable.id,
      homeId: homeTasksTable.homeId,
      taskType: homeTasksTable.taskType,
      title: homeTasksTable.title,
      dueAt: homeTasksTable.dueAt,
      createdAt: homeTasksTable.createdAt,
      displayAddress: homesTable.displayAddress,
      neighborhoodName: neighborhoodsTable.name,
    })
    .from(homeTasksTable)
    .innerJoin(homesTable, eq(homeTasksTable.homeId, homesTable.id))
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(eq(homeTasksTable.status, "open"), homeRepCondition, campaignTaskCondition))
    .orderBy(homeTasksTable.dueAt, desc(homeTasksTable.createdAt));

  // Overdue tasks: due_at is past, still open
  const overdueTasks = openTasks.filter(
    (t) => t.dueAt && new Date(t.dueAt) < now,
  );

  // --- Neighborhood performance (where visits are producing) ---
  const neighborhoodPerformance = await db
    .select({
      neighborhoodId: homeVisitsTable.neighborhoodId,
      name: neighborhoodsTable.name,
      zip: neighborhoodsTable.zip,
      knockScore: neighborhoodsTable.knockScore,
      scoreTier: neighborhoodsTable.scoreTier,
      doorsKnocked: neighborhoodsTable.doorsKnocked,
      visits: sql<number>`count(*)::int`,
      booked: sql<number>`count(*) filter (where ${homeVisitsTable.outcome} = 'book')::int`,
      callbacks: sql<number>`count(*) filter (where ${homeVisitsTable.outcome} = 'callback')::int`,
      lastVisit: sql<Date>`max(${homeVisitsTable.visitedAt})`,
    })
    .from(homeVisitsTable)
    .innerJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
    .where(visitWhere)
    .groupBy(homeVisitsTable.neighborhoodId, neighborhoodsTable.name, neighborhoodsTable.zip, neighborhoodsTable.knockScore, neighborhoodsTable.scoreTier, neighborhoodsTable.doorsKnocked)
    .orderBy(desc(sql`count(*)`));

  const byNeighborhood = neighborhoodPerformance.map((n) => ({
    ...n,
    conversion: n.visits > 0 ? n.booked / n.visits : 0,
  }));

  // --- Revenue rollup: sum deal_value_cents across closed-won appointments.
  // Scopes by the same rep filter (closerUserId when a rep is selected).
  const revenueConditions: SQL[] = [eq(appointmentsTable.status, "closed_won")];
  if (repUserIdParam && Number.isFinite(repUserIdParam)) {
    revenueConditions.push(eq(appointmentsTable.closerUserId, repUserIdParam));
  }
  if (campaignIdParam !== null) {
    revenueConditions.push(eq(homeVisitsTable.blitzCampaignId, campaignIdParam));
    revenueConditions.push(eq(blitzCampaignsTable.teamId, req.teamId ?? -1));
  }
  const revenueRows = await db
    .select({
      total: sql<number>`coalesce(sum(${appointmentsTable.dealValueCents}), 0)::bigint`,
      closedCount: sql<number>`count(*)::int`,
    })
    .from(appointmentsTable)
    .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
    .leftJoin(blitzCampaignsTable, eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id))
    .where(and(...revenueConditions));
  const revenueCents = Number(revenueRows[0]?.total ?? 0);
  const closedWonCount = Number(revenueRows[0]?.closedCount ?? 0);

  res.json({
    overview: {
      totalVisits,
      bookedCount,
      callbackCount,
      notHomeCount,
      notInterestedCount,
      conversionRate: Math.round(conversionRate * 1000) / 10, // percent with 1 decimal
      contactRate: Math.round(contactRate * 1000) / 10,
      distinctHomes: distinctHomes[0]?.count ?? 0,
      distinctNeighborhoods: distinctNeighborhoods[0]?.count ?? 0,
      openTaskCount: openTasks.length,
      overdueTaskCount: overdueTasks.length,
      upcomingAppointmentCount: upcomingAppointments.length,
      revenueCents,
      closedWonCount,
    },
    byRep,
    byNeighborhood,
    upcomingAppointments,
    openTasks,
    overdueTasks,
  });
});

export default router;
