import { Router, type IRouter } from "express";
import { and, eq, gte, isNull } from "drizzle-orm";
import { z } from "zod/v4";
import { db, repAvailabilityTable, repUnavailabilityTable, usersTable } from "@workspace/db";
import { requireAuth } from "../middlewares/local-auth";

/**
 * Rep availability (weekly defaults + specific unavailability blocks).
 * All routes require a session.
 *
 *   GET    /api/availability                  -- current user's weekly defaults
 *   PUT    /api/availability                  -- replace current user's weekly defaults
 *   GET    /api/availability/:userId          -- any member's weekly defaults (read-only)
 *   GET    /api/unavailability                -- current user's upcoming blocks
 *   POST   /api/unavailability                -- add a block
 *   DELETE /api/unavailability/:id            -- remove a block
 *   GET    /api/unavailability?userId=X       -- any member's upcoming blocks
 */
const router: IRouter = Router();
router.use(requireAuth);

const WINDOWS = ["morning", "afternoon", "evening"] as const;
type Window = (typeof WINDOWS)[number];

// --- Availability (weekly defaults) ---

router.get("/availability", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const rows = await db
    .select({
      id: repAvailabilityTable.id,
      dayOfWeek: repAvailabilityTable.dayOfWeek,
      window: repAvailabilityTable.window,
    })
    .from(repAvailabilityTable)
    .where(eq(repAvailabilityTable.userId, req.userId));
  res.json(rows);
});

const PutBody = z.object({
  slots: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        window: z.enum(WINDOWS),
      }),
    )
    .max(21), // 7 days * 3 windows
});

router.put("/availability", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const parsed = PutBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  // Replace the whole set in a transaction.
  const slots = parsed.data.slots;
  await db.transaction(async (tx) => {
    await tx.delete(repAvailabilityTable).where(eq(repAvailabilityTable.userId, req.userId!));
    if (slots.length > 0) {
      await tx.insert(repAvailabilityTable).values(
        slots.map((s) => ({
          userId: req.userId!,
          dayOfWeek: s.dayOfWeek,
          window: s.window,
        })),
      );
    }
  });
  const rows = await db
    .select({
      id: repAvailabilityTable.id,
      dayOfWeek: repAvailabilityTable.dayOfWeek,
      window: repAvailabilityTable.window,
    })
    .from(repAvailabilityTable)
    .where(eq(repAvailabilityTable.userId, req.userId));
  res.json(rows);
});

router.get("/availability/:userId", async (req, res): Promise<void> => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: "Valid userId is required" });
    return;
  }
  const rows = await db
    .select({
      id: repAvailabilityTable.id,
      dayOfWeek: repAvailabilityTable.dayOfWeek,
      window: repAvailabilityTable.window,
    })
    .from(repAvailabilityTable)
    .where(eq(repAvailabilityTable.userId, userId));
  res.json(rows);
});

// --- Unavailability (specific date/time blocks) ---

router.get("/unavailability", async (req, res): Promise<void> => {
  const userIdParam = req.query.userId;
  const targetUserId = userIdParam ? Number(userIdParam) : req.userId;
  if (!targetUserId) {
    res.status(400).json({ error: "userId is required when unauthenticated" });
    return;
  }
  // Only upcoming blocks (start_at >= now) -- past blocks are irrelevant.
  const rows = await db
    .select()
    .from(repUnavailabilityTable)
    .where(
      and(
        eq(repUnavailabilityTable.userId, targetUserId),
        gte(repUnavailabilityTable.startAt, new Date()),
      ),
    )
    .orderBy(repUnavailabilityTable.startAt);
  res.json(rows);
});

const PostBlockBody = z.object({
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  reason: z.string().trim().max(200).optional(),
}).refine((v) => new Date(v.endAt) > new Date(v.startAt), {
  message: "endAt must be after startAt",
});

router.post("/unavailability", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const parsed = PostBlockBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [row] = await db
    .insert(repUnavailabilityTable)
    .values({
      userId: req.userId,
      startAt: new Date(parsed.data.startAt),
      endAt: new Date(parsed.data.endAt),
      reason: parsed.data.reason ?? null,
    })
    .returning();
  res.status(201).json(row);
});

router.delete("/unavailability/:id", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Valid id is required" });
    return;
  }
  // Reps can only delete their own blocks.
  const [row] = await db
    .select({ userId: repUnavailabilityTable.userId })
    .from(repUnavailabilityTable)
    .where(eq(repUnavailabilityTable.id, id))
    .limit(1);
  if (!row) {
    res.status(404).json({ error: "Block not found" });
    return;
  }
  if (row.userId !== req.userId) {
    res.status(403).json({ error: "Cannot delete another user's block" });
    return;
  }
  await db.delete(repUnavailabilityTable).where(eq(repUnavailabilityTable.id, id));
  res.status(204).end();
});

// --- Closers (list potential closers for the visit form picker) ---

router.get("/closers", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  // Return all active reps + managers (anyone who could run a closing appointment).
  // Include availability count so the UI can show who's typically around.
  const closers = await db
    .select({
      id: usersTable.id,
      username: usersTable.username,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      role: usersTable.role,
    })
    .from(usersTable)
    .where(and(isNull(usersTable.deactivatedAt)))
    .orderBy(usersTable.firstName, usersTable.lastName);

  res.json({ closers, currentUserId: req.userId, currentRepName: req.repName });
});

export default router;
