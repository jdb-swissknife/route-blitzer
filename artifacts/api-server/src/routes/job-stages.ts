import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  appointmentsTable,
  jobStagesTable,
  homesTable,
  homeVisitsTable,
  usersTable,
  JOB_STAGE_TYPES,
  STAGE_DEFAULT_OFFSETS_DAYS,
} from "@workspace/db";
import { canSeeAllReps, requireAuth } from "../middlewares/local-auth";

/**
 * Job stages -- the post-close lifecycle of an appointment
 * (site survey, installation). Same rep (the closer) owns every stage.
 *
 *   GET    /api/jobs                      -- list jobs (closed-won appts + stages)
 *   GET    /api/jobs/:appointmentId       -- single job with all stages
 *   PATCH  /api/job-stages/:id            -- update a stage (status/time/notes)
 *
 * A "job" is the join of one closed-won appointment and its job_stages rows.
 * Reps see only their own jobs (scoped by owner_user_id = closer).
 * Managers see all.
 */
const router: IRouter = Router();
router.use(requireAuth);

// --- Helpers ----------------------------------------------------------------

const STAGE_TYPES = JOB_STAGE_TYPES;
const STAGE_STATUSES = ["scheduled", "completed", "cancelled"] as const;
const INSTALLATION_OUTCOMES = ["installed", "failed", "delayed"] as const;

/**
 * Create a job_stage row for an appointment. Used by:
 *   - appointments.ts PATCH (closed_won -> site_survey)
 *   - this router (site_survey completion -> installation)
 *
 * Never throws -- callers wrap in try/catch for fire-and-forget use.
 * Returns the created row or null.
 */
export async function createJobStageForAppointment(params: {
  appointmentId: number;
  stageType: (typeof STAGE_TYPES)[number];
  scheduledAt: Date;
  ownerUserId: number;
  homeId: number | null;
  notes?: string | null;
  /** Optional deal value (cents) to seed installation stages with. */
  dealValueCents?: number;
}): Promise<{ id: number } | null> {
  try {
    const [existing] = await db
      .select({ id: jobStagesTable.id })
      .from(jobStagesTable)
      .where(
        and(
          eq(jobStagesTable.appointmentId, params.appointmentId),
          eq(jobStagesTable.stageType, params.stageType),
        ),
      )
      .limit(1);
    if (existing) return existing;

    const [row] = await db
      .insert(jobStagesTable)
      .values({
        appointmentId: params.appointmentId,
        homeId: params.homeId,
        stageType: params.stageType,
        status: "scheduled",
        scheduledAt: params.scheduledAt,
        ownerUserId: params.ownerUserId,
        notes: params.notes ?? null,
        dealValueCents: params.dealValueCents ?? 0,
      })
      .returning({ id: jobStagesTable.id });
    return row ?? null;
  } catch {
    return null;
  }
}

/**
 * Default scheduledAt for a new stage, offset from a reference date.
 * site_survey: now + 5 days. installation: survey completion + 10 days.
 */
export function defaultStageScheduledAt(
  stageType: (typeof STAGE_TYPES)[number],
  fromReference: Date,
): Date {
  const days = STAGE_DEFAULT_OFFSETS_DAYS[stageType];
  return new Date(fromReference.getTime() + days * 24 * 60 * 60 * 1000);
}

// --- GET /api/jobs -- list jobs ---------------------------------------------

const ListJobsQuery = z.object({
  /** open = has uncompleted stages; completed = all stages done; all = no filter */
  status: z.enum(["open", "completed", "all"]).optional(),
  /** Filter by a specific stage being the current/next action. */
  stage: z.enum(STAGE_TYPES).optional(),
  /** Reps always see their own; managers can pass closerUserId to filter. */
  closerUserId: z.coerce.number().int().positive().optional(),
  /** Limit jobs to appointments attributed to a specific blitz campaign. */
  campaignId: z.coerce.number().int().positive().optional(),
});

router.get("/jobs", async (req, res): Promise<void> => {
  const parsed = ListJobsQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const isManager = canSeeAllReps(req.userRole);

  // Base query: closed-won appointments with closer + home info.
  const conditions: SQL[] = [eq(appointmentsTable.status, "closed_won")];
  if (parsed.data.campaignId) {
    conditions.push(eq(homeVisitsTable.blitzCampaignId, parsed.data.campaignId));
  }

  // Reps see only their own jobs; managers see all (optional closerUserId filter).
  if (!isManager && req.userId) {
    conditions.push(eq(appointmentsTable.closerUserId, req.userId));
  } else if (parsed.data.closerUserId) {
    conditions.push(eq(appointmentsTable.closerUserId, parsed.data.closerUserId));
  }

  const appts = await db
    .select({
      appointmentId: appointmentsTable.id,
      homeVisitId: appointmentsTable.homeVisitId,
      homeId: appointmentsTable.homeId,
      closerUserId: appointmentsTable.closerUserId,
      closerFirstName: usersTable.firstName,
      closerLastName: usersTable.lastName,
      closerUsername: usersTable.username,
      closedAt: appointmentsTable.updatedAt,
      locationAddress: appointmentsTable.locationAddress,
      contactName: homeVisitsTable.contactName,
      outcomeNotes: appointmentsTable.outcomeNotes,
      dealValueCents: appointmentsTable.dealValueCents,
    })
    .from(appointmentsTable)
    .leftJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
    .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
    .where(and(...conditions))
    .orderBy(desc(appointmentsTable.updatedAt));

  if (appts.length === 0) {
    res.json({ jobs: [] });
    return;
  }

  // Fetch all stages for these appointments in one query.
  const appointmentIds = appts.map((a) => a.appointmentId);
  const allStages = await db
    .select({
      id: jobStagesTable.id,
      appointmentId: jobStagesTable.appointmentId,
      stageType: jobStagesTable.stageType,
      status: jobStagesTable.status,
      scheduledAt: jobStagesTable.scheduledAt,
      completedAt: jobStagesTable.completedAt,
      notes: jobStagesTable.notes,
      outcome: jobStagesTable.outcome,
      dealValueCents: jobStagesTable.dealValueCents,
      ownerUserId: jobStagesTable.ownerUserId,
    })
    .from(jobStagesTable)
    .where(inArray(jobStagesTable.appointmentId, appointmentIds))
    .orderBy(jobStagesTable.scheduledAt);

  // Group stages by appointmentId.
  const stagesByAppt = new Map<number, typeof allStages>();
  for (const s of allStages) {
    const arr = stagesByAppt.get(s.appointmentId) ?? [];
    arr.push(s);
    stagesByAppt.set(s.appointmentId, arr);
  }

  // Assemble job rows with derived "current stage" + filters.
  const jobs = appts
    .map((a) => {
      const stages = stagesByAppt.get(a.appointmentId) ?? [];
      const survey = stages.find((s) => s.stageType === "site_survey");
      const install = stages.find((s) => s.stageType === "installation");
      const allDone =
        stages.length > 0 && stages.every((s) => s.status === "completed");
      const hasOpen = stages.some((s) => s.status !== "completed");

      // "current stage" = the next uncompleted stage in lifecycle order.
      let currentStage: string | null = null;
      if (!survey) currentStage = "site_survey";
      else if (survey.status !== "completed") currentStage = "site_survey";
      else if (!install) currentStage = "installation";
      else if (install.status !== "completed") currentStage = "installation";
      else currentStage = "done";

      return {
        appointmentId: a.appointmentId,
        homeVisitId: a.homeVisitId,
        homeId: a.homeId,
        closerUserId: a.closerUserId,
        closerFirstName: a.closerFirstName,
        closerLastName: a.closerLastName,
        closerUsername: a.closerUsername,
        closedAt: a.closedAt,
        locationAddress: a.locationAddress,
        contactName: a.contactName,
        outcomeNotes: a.outcomeNotes,
        dealValueCents: a.dealValueCents,
        currentStage,
        allStagesDone: allDone,
        hasOpenStages: hasOpen,
        stages: stages.map((s) => ({
          id: s.id,
          stageType: s.stageType,
          status: s.status,
          scheduledAt: s.scheduledAt,
          completedAt: s.completedAt,
          notes: s.notes,
          outcome: s.outcome,
          dealValueCents: s.dealValueCents,
        })),
      };
    })
    .filter((j) => {
      if (parsed.data.status === "open" && !j.hasOpenStages) return false;
      if (parsed.data.status === "completed" && !j.allStagesDone) return false;
      if (parsed.data.stage === "site_survey" && j.currentStage !== "site_survey") return false;
      if (parsed.data.stage === "installation" && j.currentStage !== "installation") return false;
      return true;
    });

  res.json({ jobs });
});

// --- GET /api/jobs/:appointmentId -- single job detail ----------------------

router.get("/jobs/:appointmentId", async (req, res): Promise<void> => {
  const appointmentId = Number(req.params.appointmentId);
  if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  const [appt] = await db
    .select({
      appointmentId: appointmentsTable.id,
      homeVisitId: appointmentsTable.homeVisitId,
      homeId: appointmentsTable.homeId,
      closerUserId: appointmentsTable.closerUserId,
      closerFirstName: usersTable.firstName,
      closerLastName: usersTable.lastName,
      closerUsername: usersTable.username,
      scheduledAt: appointmentsTable.scheduledAt,
      status: appointmentsTable.status,
      closedAt: appointmentsTable.updatedAt,
      locationAddress: appointmentsTable.locationAddress,
      contactName: homeVisitsTable.contactName,
      notes: appointmentsTable.notes,
      outcomeNotes: appointmentsTable.outcomeNotes,
      dealValueCents: appointmentsTable.dealValueCents,
    })
    .from(appointmentsTable)
    .leftJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
    .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
    .where(eq(appointmentsTable.id, appointmentId))
    .limit(1);

  if (!appt || appt.status !== "closed_won") {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  // Reps can only view their own jobs.
  if (!canSeeAllReps(req.userRole) && req.userId) {
    if (appt.closerUserId !== req.userId) {
      res.status(404).json({ error: "Job not found" });
      return;
    }
  }

  const stages = await db
    .select({
      id: jobStagesTable.id,
      appointmentId: jobStagesTable.appointmentId,
      homeId: jobStagesTable.homeId,
      stageType: jobStagesTable.stageType,
      status: jobStagesTable.status,
      scheduledAt: jobStagesTable.scheduledAt,
      completedAt: jobStagesTable.completedAt,
      ownerUserId: jobStagesTable.ownerUserId,
      notes: jobStagesTable.notes,
      outcome: jobStagesTable.outcome,
      dealValueCents: jobStagesTable.dealValueCents,
      createdAt: jobStagesTable.createdAt,
      updatedAt: jobStagesTable.updatedAt,
    })
    .from(jobStagesTable)
    .where(eq(jobStagesTable.appointmentId, appointmentId))
    .orderBy(jobStagesTable.scheduledAt);

  res.json({ appointment: appt, stages });
});

// --- PATCH /api/job-stages/:id ----------------------------------------------

const PatchStageBody = z.object({
  status: z.enum(STAGE_STATUSES).optional(),
  scheduledAt: z.iso.datetime().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  /** Installation-only outcome. */
  outcome: z.enum(INSTALLATION_OUTCOMES).nullable().optional(),
  /** Final install deal value (cents). Editable on installation stages. */
  dealValueCents: z.number().int().min(0).optional(),
});

router.patch("/job-stages/:id", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ error: "Stage not found" });
    return;
  }
  const parsed = PatchStageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // Load the stage with its appointment for ownership + homeId lookup.
  const [existing] = await db
    .select({
      id: jobStagesTable.id,
      appointmentId: jobStagesTable.appointmentId,
      homeId: jobStagesTable.homeId,
      stageType: jobStagesTable.stageType,
      status: jobStagesTable.status,
      ownerUserId: jobStagesTable.ownerUserId,
      scheduledAt: jobStagesTable.scheduledAt,
      dealValueCents: jobStagesTable.dealValueCents,
    })
    .from(jobStagesTable)
    .where(eq(jobStagesTable.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Stage not found" });
    return;
  }

  // Only the owner rep or a manager can update.
  const isManager = canSeeAllReps(req.userRole);
  if (!isManager && existing.ownerUserId !== req.userId) {
    res.status(403).json({ error: "Not authorized to update this stage" });
    return;
  }

  // Don't allow editing already-completed stages (avoid retroactive changes).
  // Managers can override via direct DB if ever needed.
  if (existing.status === "completed" && parsed.data.status !== "cancelled") {
    res.status(409).json({ error: "Cannot edit a completed stage" });
    return;
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  const data = parsed.data;
  if (data.scheduledAt !== undefined) updates.scheduledAt = new Date(data.scheduledAt);
  if (data.notes !== undefined) updates.notes = data.notes;
  if (data.outcome !== undefined) updates.outcome = data.outcome;
  if (data.dealValueCents !== undefined) updates.dealValueCents = data.dealValueCents;

  const nowCompleted =
    data.status === "completed" ? new Date() : undefined;
  if (data.status !== undefined) {
    updates.status = data.status;
    if (data.status === "completed") {
      updates.completedAt = nowCompleted;
    }
  }

  const [updated] = await db
    .update(jobStagesTable)
    .set(updates)
    .where(eq(jobStagesTable.id, id))
    .returning();

  // --- site_survey -> completed: auto-create installation stage ------------
  let createdInstallation: { id: number; scheduledAt: Date } | null = null;
  if (
    existing.stageType === "site_survey" &&
    data.status === "completed"
  ) {
    const installScheduledAt = defaultStageScheduledAt(
      "installation",
      nowCompleted ?? new Date(),
    );
    // Seed the install stage with the appointment's deal value so the final
    // install figure starts from the close value (editable on completion).
    let seedDealValueCents = existing.dealValueCents ?? 0;
    try {
      const [appt] = await db
        .select({ dealValueCents: appointmentsTable.dealValueCents })
        .from(appointmentsTable)
        .where(eq(appointmentsTable.id, existing.appointmentId))
        .limit(1);
      if (appt?.dealValueCents) seedDealValueCents = appt.dealValueCents;
    } catch {
      // best-effort -- fall back to the survey's value or 0
    }
    const created = await createJobStageForAppointment({
      appointmentId: existing.appointmentId,
      stageType: "installation",
      scheduledAt: installScheduledAt,
      ownerUserId: existing.ownerUserId,
      homeId: existing.homeId,
      dealValueCents: seedDealValueCents,
    });
    if (created) {
      createdInstallation = { id: created.id, scheduledAt: installScheduledAt };
    }
  }

  res.json({ stage: updated, createdInstallation });
});

export default router;
