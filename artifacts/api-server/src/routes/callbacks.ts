import { Router, type IRouter, type Request } from "express";
import { and, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  appointmentsTable as a,
  homeVisitsTable as v,
  fieldCalendarImportsTable as imports,
  agentSuggestionsTable,
  appointmentAssignmentEventsTable,
} from "@workspace/db";
import { requireAuth, canSeeAllReps } from "../middlewares/local-auth";
import {
  callbackCondition,
  setterOwner,
  appointmentTenantScope,
  importContactName,
  importTimezone,
} from "../lib/calendar-queries";
import {
  campaignBelongsToTeam,
  campaignIdsForTeam,
  campaignScopeCondition,
  legacyDataVisibleToTeam,
} from "../lib/team-scoping";
import { canAssignAppointmentCloser } from "../lib/appointment-access";
import { creditFor } from "../lib/callback-policy";
import {
  findHostCalendarConflict,
  shouldHardBlockHostCalendar,
} from "../lib/appointment-conflicts";

const router: IRouter = Router();
router.use(requireAuth);
const Query = z.object({
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});
async function visitScope(req: Request): Promise<SQL | undefined> {
  return req.teamId
    ? campaignScopeCondition(
        v.blitzCampaignId,
        await campaignIdsForTeam(req.teamId),
        true,
        await legacyDataVisibleToTeam(req.teamId),
      )
    : undefined;
}
/** Setter-only, including managers: there is intentionally no manager overlay. */
router.get("/callbacks", async (req, res): Promise<void> => {
  const q = Query.safeParse(req.query);
  if (!q.success) {
    res.status(400).json({ error: q.error.message });
    return;
  }
  const scope = await visitScope(req);
  const dates = (column: typeof a.scheduledAt | typeof v.nextActionDate) => [
    q.data.from ? gte(column, new Date(q.data.from)) : undefined,
    q.data.to ? lte(column, new Date(q.data.to)) : undefined,
  ];
  const stored = await db
    .select({
      appointmentId: a.id,
      visitId: v.id,
      scheduledAt: a.scheduledAt,
      contactName: sql<
        string | null
      >`coalesce(${v.contactName},${importContactName})`,
      timezone: importTimezone,
      locationAddress: sql<
        string | null
      >`coalesce(${a.locationAddress},${v.streetAddress})`,
      notes: sql<string | null>`coalesce(${v.notes},${a.notes})`,
      status: a.status,
    })
    .from(a)
    .leftJoin(v, eq(a.homeVisitId, v.id))
    .where(
      and(
        callbackCondition,
        sql`${setterOwner} = ${req.userId!}`,
        appointmentTenantScope(req.teamId, scope),
        ...dates(a.scheduledAt),
      ),
    );
  // Visit-only callbacks are visible even if the browser's appointment handoff failed.
  // A converted or cancelled linked appointment suppresses the visit fallback too.
  const visits = await db
    .select({
      appointmentId: sql<number | null>`null`,
      visitId: v.id,
      scheduledAt: v.nextActionDate,
      contactName: v.contactName,
      locationAddress: v.streetAddress,
      notes: v.notes,
      status: sql<string>`'scheduled'`,
      // Native rows carry no zone; the Field calendar applies fixed ET.
      timezone: sql<string | null>`null`,
    })
    .from(v)
    .where(
      and(
        eq(v.outcome, "callback"),
        eq(v.repUserId, req.userId!),
        sql`${v.nextActionDate} is not null`,
        scope,
        sql`not exists (select 1 from appointments where home_visit_id = ${v.id})`,
        ...dates(v.nextActionDate),
      ),
    );
  res.setHeader("Cache-Control", "private, no-store");
  res.json(
    [...stored, ...visits]
      .sort((x, y) => x.scheduledAt!.getTime() - y.scheduledAt!.getTime())
      .map((row) => ({
        ...row,
        kind: "callback",
        timezone: row.timezone ?? null,
      })),
  );
});
const Convert = z.object({
  scheduledAt: z.iso.datetime(),
  closerUserId: z.number().int().positive(),
  durationMinutes: z.number().int().min(1).max(480).default(90),
});
router.get("/calendar-imports/review", async (req, res): Promise<void> => {
  if (!req.teamId || !canSeeAllReps(req.userRole)) {
    res.status(403).json({ error: "Team manager required" });
    return;
  }
  const rows = await db
    .select({
      repcardId: imports.repcardId,
      calendarId: imports.calendarId,
      flags: imports.flags,
      missingPolls: imports.missingPolls,
      needsReview: imports.needsReview,
    })
    .from(imports)
    .where(
      and(
        eq(imports.teamId, req.teamId),
        sql`(${imports.needsReview} or jsonb_array_length(${imports.flags}) > 0)`,
      ),
    );
  res.setHeader("Cache-Control", "private, no-store");
  res.json(rows);
});
router.post(
  "/callbacks/appointment/:id/book",
  async (req, res): Promise<void> => {
    const id = Number(req.params.id),
      input = Convert.safeParse(req.body);
    if (!Number.isSafeInteger(id) || id <= 0 || !input.success) {
      res
        .status(400)
        .json({ error: "Valid callback, UTC time and real closer required" });
      return;
    }
    if (
      !req.teamId ||
      !(await canAssignAppointmentCloser(req, input.data.closerUserId))
    ) {
      res.status(404).json({ error: "Callback not found" });
      return;
    }
    if (
      await shouldHardBlockHostCalendar({
        teamId: req.teamId,
        appointmentType: "appointment",
        calendarKind: "appointment",
      })
    ) {
      const conflict = await findHostCalendarConflict({
        hostUserId: input.data.closerUserId,
        startsAt: new Date(input.data.scheduledAt),
        durationMinutes: input.data.durationMinutes,
        excludeAppointmentId: id,
      });
      if (conflict) {
        res.status(409).json({
          error: conflict.error,
          message: conflict.message,
          conflictingAppointment: conflict.conflictingAppointment,
          reason: conflict.reason,
        });
        return;
      }
    }
    const result = await db.transaction(async (tx) => {
      // Poller updates the import before committing; lock it first to serialize booking.
      const [source] = await tx
        .select()
        .from(imports)
        .where(
          and(
            eq(imports.appointmentId, id),
            eq(imports.teamId, req.teamId!),
            eq(imports.setterUserId, req.userId!),
          ),
        )
        .for("update");
      if (!source) return null;
      const [existing] = await tx
        .select()
        .from(a)
        .where(eq(a.id, id))
        .for("update");
      if (!existing) return null;
      if (source.locallyBooked) return existing;
      if (existing.calendarKind !== "callback") return null;
      const [appointment] = await tx
        .update(a)
        .set({
          calendarKind: "appointment",
          closerUserId: input.data.closerUserId,
          scheduledAt: new Date(input.data.scheduledAt),
          durationMinutes: input.data.durationMinutes,
          status: "scheduled",
          updatedAt: new Date(),
        })
        .where(eq(a.id, id))
        .returning();
      await tx
        .update(imports)
        .set({ locallyBooked: true })
        .where(eq(imports.repcardId, source.repcardId));
      await tx.insert(appointmentAssignmentEventsTable).values({
        appointmentId: id,
        fromCloserUserId: existing.closerUserId,
        toCloserUserId: input.data.closerUserId,
        changedByUserId: req.userId!,
        reason: "callback_converted",
      });
      await tx
        .update(agentSuggestionsTable)
        .set({ status: "dismissed", dismissedAt: new Date() })
        .where(
          and(
            eq(agentSuggestionsTable.type, "calendar_reminder"),
            sql`${agentSuggestionsTable.data}->>'appointmentId' = ${String(id)}`,
          ),
        );
      return appointment;
    });
    if (!result) {
      res.status(404).json({ error: "Callback not found" });
      return;
    }
    res.json({
      appointment: result,
      credit: creditFor(result.createdByUserId, result.closerUserId),
    });
  },
);
router.post("/callbacks/:visitId/book", async (req, res): Promise<void> => {
  const id = Number(req.params.visitId),
    input = Convert.safeParse(req.body);
  if (!Number.isSafeInteger(id) || id <= 0 || !input.success) {
    res
      .status(400)
      .json({ error: "Valid visit, UTC time and real closer required" });
    return;
  }
  // Owner check is deliberate even for managers.
  const [visit] = await db
    .select()
    .from(v)
    .where(and(eq(v.id, id), eq(v.repUserId, req.userId!)))
    .limit(1);
  if (!visit || visit.outcome !== "callback") {
    res.status(404).json({ error: "Callback not found" });
    return;
  }
  if (
    req.teamId &&
    !(visit.blitzCampaignId !== null
      ? await campaignBelongsToTeam(visit.blitzCampaignId, req.teamId)
      : await legacyDataVisibleToTeam(req.teamId))
  ) {
    res.status(404).json({ error: "Callback not found" });
    return;
  }
  if (!(await canAssignAppointmentCloser(req, input.data.closerUserId))) {
    res.status(404).json({ error: "Closer not found" });
    return;
  }
  if (
    await shouldHardBlockHostCalendar({
      teamId: req.teamId,
      appointmentType: "appointment",
      calendarKind: "appointment",
    })
  ) {
    const conflict = await findHostCalendarConflict({
      hostUserId: input.data.closerUserId,
      startsAt: new Date(input.data.scheduledAt),
      durationMinutes: input.data.durationMinutes,
    });
    if (conflict) {
      res.status(409).json({
        error: conflict.error,
        message: conflict.message,
        conflictingAppointment: conflict.conflictingAppointment,
        reason: conflict.reason,
      });
      return;
    }
  }
  const result = await db.transaction(async (tx) => {
    // Serialize conversion retries without changing the existing booking dedupe logic.
    await tx.select({ id: v.id }).from(v).where(eq(v.id, id)).for("update");
    const [existing] = await tx
      .select()
      .from(a)
      .where(eq(a.homeVisitId, id))
      .orderBy(a.id)
      .limit(1);
    if (existing?.calendarKind === "appointment") return existing;
    const values = {
      calendarKind: "appointment",
      closerUserId: input.data.closerUserId,
      scheduledAt: new Date(input.data.scheduledAt),
      durationMinutes: input.data.durationMinutes,
      status: "scheduled",
      updatedAt: new Date(),
    };
    const [appointment] = existing
      ? await tx.update(a).set(values).where(eq(a.id, existing.id)).returning()
      : await tx
          .insert(a)
          .values({
            ...values,
            homeVisitId: id,
            homeId: visit.homeId,
            locationAddress: visit.streetAddress,
            notes: visit.notes,
            createdByUserId: visit.repUserId!,
          })
          .returning();
    await tx
      .update(v)
      .set({ appointmentId: appointment.id })
      .where(eq(v.id, id));
    await tx.insert(appointmentAssignmentEventsTable).values({
      appointmentId: appointment.id,
      fromCloserUserId: existing?.closerUserId ?? null,
      toCloserUserId: input.data.closerUserId,
      changedByUserId: req.userId!,
      reason: "callback_converted",
    });
    await tx
      .update(agentSuggestionsTable)
      .set({ status: "dismissed", dismissedAt: new Date() })
      .where(
        and(
          eq(agentSuggestionsTable.type, "calendar_reminder"),
          sql`${agentSuggestionsTable.data}->>'callbackVisitId' = ${String(id)}`,
        ),
      );
    return appointment;
  });
  // The visit outcome, setter and contact status remain original; no RepCard writes.
  res.json({
    appointment: result,
    credit: creditFor(visit.repUserId, result.closerUserId),
  });
});
export default router;
