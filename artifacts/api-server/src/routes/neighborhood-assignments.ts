import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  db,
  neighborhoodAccessRequestsTable,
  neighborhoodAssignmentsTable,
  neighborhoodsTable,
  usersTable,
} from "@workspace/db";
import { canSeeAllReps, requireManager } from "../middlewares/local-auth";

const router: IRouter = Router();

const NOT_ASSIGNED_MESSAGE =
  "You are not assigned to this neighborhood. Leave this neighborhood or request manager approval to knock it.";

async function getAssignmentSummary(neighborhoodId: number, currentUserId: number, currentUserRole: string) {
  const activeAssignments = await db
    .select({
      assignmentId: neighborhoodAssignmentsTable.id,
      userId: usersTable.id,
      name: usersTable.username,
      assignmentType: neighborhoodAssignmentsTable.assignmentType,
    })
    .from(neighborhoodAssignmentsTable)
    .innerJoin(usersTable, eq(neighborhoodAssignmentsTable.repUserId, usersTable.id))
    .where(
      and(
        eq(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodId),
        isNull(neighborhoodAssignmentsTable.revokedAt),
      ),
    )
    .orderBy(
      asc(neighborhoodAssignmentsTable.assignmentType),
      asc(usersTable.username),
    );

  const pendingRequests = await db
    .select({
      requestId: neighborhoodAccessRequestsTable.id,
      requestedByUserId: neighborhoodAccessRequestsTable.requestedByUserId,
      requestedByName: usersTable.username,
      requestedAt: neighborhoodAccessRequestsTable.requestedAt,
      note: neighborhoodAccessRequestsTable.note,
    })
    .from(neighborhoodAccessRequestsTable)
    .innerJoin(usersTable, eq(neighborhoodAccessRequestsTable.requestedByUserId, usersTable.id))
    .where(
      and(
        eq(neighborhoodAccessRequestsTable.neighborhoodId, neighborhoodId),
        eq(neighborhoodAccessRequestsTable.status, "pending"),
        canSeeAllReps(currentUserRole as "manager" | "rep" | undefined)
          ? undefined
          : eq(neighborhoodAccessRequestsTable.requestedByUserId, currentUserId),
      ),
    )
    .orderBy(desc(neighborhoodAccessRequestsTable.requestedAt));

  const assignedUserIds = activeAssignments.map((assignment) => assignment.userId);
  const primaryRep =
    activeAssignments.find((assignment) => assignment.assignmentType === "primary") ?? null;
  const sharedReps = activeAssignments.filter((assignment) => assignment.assignmentType !== "primary");
  const currentUserIsAssigned = canSeeAllReps(currentUserRole as "manager" | "rep" | undefined)
    ? true
    : assignedUserIds.includes(currentUserId);

  return {
    primaryRep,
    sharedReps,
    pendingRequests,
    currentUserCanLogDoors: currentUserIsAssigned,
    currentUserIsAssigned,
    currentUserHasPendingRequest: pendingRequests.length > 0,
  };
}

export async function ensureNeighborhoodAccess(
  neighborhoodId: number,
  userId: number | undefined,
  userRole: string | undefined,
): Promise<{ allowed: true } | { allowed: false; message: string }> {
  if (canSeeAllReps(userRole as "manager" | "rep" | undefined)) {
    return { allowed: true };
  }

  if (!userId) {
    return { allowed: false, message: NOT_ASSIGNED_MESSAGE };
  }

  const [assignment] = await db
    .select({ id: neighborhoodAssignmentsTable.id })
    .from(neighborhoodAssignmentsTable)
    .where(
      and(
        eq(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodId),
        eq(neighborhoodAssignmentsTable.repUserId, userId),
        isNull(neighborhoodAssignmentsTable.revokedAt),
      ),
    )
    .limit(1);

  if (!assignment) {
    return { allowed: false, message: NOT_ASSIGNED_MESSAGE };
  }

  return { allowed: true };
}

router.get("/neighborhoods/:id/assignments", async (req: Request, res: Response): Promise<void> => {
  const neighborhoodId = Number(req.params.id);
  if (!Number.isInteger(neighborhoodId) || neighborhoodId <= 0) {
    res.status(400).json({ error: "Valid neighborhood id is required" });
    return;
  }

  const [neighborhood] = await db
    .select({ id: neighborhoodsTable.id })
    .from(neighborhoodsTable)
    .where(eq(neighborhoodsTable.id, neighborhoodId))
    .limit(1);

  if (!neighborhood) {
    res.status(404).json({ error: "Neighborhood not found" });
    return;
  }

  const summary = await getAssignmentSummary(neighborhoodId, req.userId!, req.userRole ?? "rep");
  res.json(summary);
});

router.post("/neighborhoods/:id/access-requests", async (req: Request, res: Response): Promise<void> => {
  const neighborhoodId = Number(req.params.id);
  if (!Number.isInteger(neighborhoodId) || neighborhoodId <= 0) {
    res.status(400).json({ error: "Valid neighborhood id is required" });
    return;
  }

  if (req.userRole !== "rep" || !req.userId) {
    res.status(400).json({ error: "Only reps can request neighborhood access" });
    return;
  }

  const access = await ensureNeighborhoodAccess(neighborhoodId, req.userId, req.userRole);
  if (access.allowed) {
    res.status(409).json({ error: "You are already assigned to this neighborhood" });
    return;
  }

  const [existingPending] = await db
    .select({ id: neighborhoodAccessRequestsTable.id })
    .from(neighborhoodAccessRequestsTable)
    .where(
      and(
        eq(neighborhoodAccessRequestsTable.neighborhoodId, neighborhoodId),
        eq(neighborhoodAccessRequestsTable.requestedByUserId, req.userId),
        eq(neighborhoodAccessRequestsTable.status, "pending"),
      ),
    )
    .limit(1);

  if (existingPending) {
    res.status(409).json({ error: "You already have a pending request for this neighborhood" });
    return;
  }

  const note = typeof req.body.note === "string" ? req.body.note.trim() : "";
  const [request] = await db
    .insert(neighborhoodAccessRequestsTable)
    .values({
      neighborhoodId,
      requestedByUserId: req.userId,
      status: "pending",
      note: note || null,
      reviewedAt: null,
      reviewedByUserId: null,
    })
    .returning({ id: neighborhoodAccessRequestsTable.id });

  res.status(201).json({ requestId: request.id, status: "pending" });
});

router.post("/manager/neighborhoods/:id/assignments", requireManager, async (req: Request, res: Response): Promise<void> => {
  const neighborhoodId = Number(req.params.id);
  const repUserId = Number(req.body.repUserId);
  const assignmentType = req.body.assignmentType === "primary" ? "primary" : "shared";

  if (!Number.isInteger(neighborhoodId) || neighborhoodId <= 0 || !Number.isInteger(repUserId) || repUserId <= 0) {
    res.status(400).json({ error: "Valid neighborhoodId and repUserId are required" });
    return;
  }

  const [rep] = await db
    .select({ id: usersTable.id, role: usersTable.role, deactivatedAt: usersTable.deactivatedAt })
    .from(usersTable)
    .where(eq(usersTable.id, repUserId))
    .limit(1);

  if (!rep || rep.role !== "rep" || rep.deactivatedAt) {
    res.status(404).json({ error: "Rep not found" });
    return;
  }

  await db.transaction(async (tx) => {
    if (assignmentType === "primary") {
      await tx
        .update(neighborhoodAssignmentsTable)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodId),
            eq(neighborhoodAssignmentsTable.assignmentType, "primary"),
            isNull(neighborhoodAssignmentsTable.revokedAt),
          ),
        );
    }

    await tx
      .update(neighborhoodAssignmentsTable)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodId),
          eq(neighborhoodAssignmentsTable.repUserId, repUserId),
          isNull(neighborhoodAssignmentsTable.revokedAt),
        ),
      );

    await tx.insert(neighborhoodAssignmentsTable).values({
      neighborhoodId,
      repUserId,
      assignmentType,
      assignedByUserId: req.userId ?? null,
      revokedAt: null,
    });

    await tx
      .update(neighborhoodAccessRequestsTable)
      .set({
        status: "approved",
        reviewedAt: new Date(),
        reviewedByUserId: req.userId ?? null,
      })
      .where(
        and(
          eq(neighborhoodAccessRequestsTable.neighborhoodId, neighborhoodId),
          eq(neighborhoodAccessRequestsTable.requestedByUserId, repUserId),
          eq(neighborhoodAccessRequestsTable.status, "pending"),
        ),
      );
  });

  const summary = await getAssignmentSummary(neighborhoodId, req.userId!, req.userRole ?? "manager");
  res.status(201).json(summary);
});

router.delete(
  "/manager/neighborhoods/:id/assignments/:assignmentId",
  requireManager,
  async (req: Request, res: Response): Promise<void> => {
    const neighborhoodId = Number(req.params.id);
    const assignmentId = Number(req.params.assignmentId);

    if (!Number.isInteger(neighborhoodId) || !Number.isInteger(assignmentId)) {
      res.status(400).json({ error: "Valid ids are required" });
      return;
    }

    await db
      .update(neighborhoodAssignmentsTable)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(neighborhoodAssignmentsTable.id, assignmentId),
          eq(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodId),
          isNull(neighborhoodAssignmentsTable.revokedAt),
        ),
      );

    res.status(204).end();
  },
);

router.post(
  "/manager/neighborhood-requests/:requestId/approve",
  requireManager,
  async (req: Request, res: Response): Promise<void> => {
    const requestId = Number(req.params.requestId);
    const assignmentType = req.body.assignmentType === "primary" ? "primary" : "shared";

    if (!Number.isInteger(requestId) || requestId <= 0) {
      res.status(400).json({ error: "Valid requestId is required" });
      return;
    }

    const [request] = await db
      .select()
      .from(neighborhoodAccessRequestsTable)
      .where(eq(neighborhoodAccessRequestsTable.id, requestId))
      .limit(1);

    if (!request || request.status !== "pending") {
      res.status(404).json({ error: "Pending request not found" });
      return;
    }

    await db.transaction(async (tx) => {
      if (assignmentType === "primary") {
        await tx
          .update(neighborhoodAssignmentsTable)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(neighborhoodAssignmentsTable.neighborhoodId, request.neighborhoodId),
              eq(neighborhoodAssignmentsTable.assignmentType, "primary"),
              isNull(neighborhoodAssignmentsTable.revokedAt),
            ),
          );
      }

      await tx
        .update(neighborhoodAssignmentsTable)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(neighborhoodAssignmentsTable.neighborhoodId, request.neighborhoodId),
            eq(neighborhoodAssignmentsTable.repUserId, request.requestedByUserId),
            isNull(neighborhoodAssignmentsTable.revokedAt),
          ),
        );

      await tx.insert(neighborhoodAssignmentsTable).values({
        neighborhoodId: request.neighborhoodId,
        repUserId: request.requestedByUserId,
        assignmentType,
        assignedByUserId: req.userId ?? null,
        revokedAt: null,
      });

      await tx
        .update(neighborhoodAccessRequestsTable)
        .set({
          status: "approved",
          reviewedAt: new Date(),
          reviewedByUserId: req.userId ?? null,
        })
        .where(eq(neighborhoodAccessRequestsTable.id, requestId));
    });

    const summary = await getAssignmentSummary(request.neighborhoodId, req.userId!, req.userRole ?? "manager");
    res.json(summary);
  },
);

router.post(
  "/manager/neighborhood-requests/:requestId/deny",
  requireManager,
  async (req: Request, res: Response): Promise<void> => {
    const requestId = Number(req.params.requestId);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      res.status(400).json({ error: "Valid requestId is required" });
      return;
    }

    const [request] = await db
      .update(neighborhoodAccessRequestsTable)
      .set({ status: "denied", reviewedAt: new Date(), reviewedByUserId: req.userId ?? null })
      .where(
        and(
          eq(neighborhoodAccessRequestsTable.id, requestId),
          eq(neighborhoodAccessRequestsTable.status, "pending"),
        ),
      )
      .returning({ id: neighborhoodAccessRequestsTable.id });

    if (!request) {
      res.status(404).json({ error: "Pending request not found" });
      return;
    }

    res.json({ ok: true });
  },
);

export { NOT_ASSIGNED_MESSAGE };
export default router;
