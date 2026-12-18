import { Router, type IRouter, type Request } from "express";
import {
  appointmentAttention,
  appointmentAttentionCounts,
} from "../../../../lib/appointment-attention";
import {
  realAppointmentCondition,
  callbackCondition,
  appointmentTenantScope,
  importedTeam,
  importContactName,
  importTimezone,
  knownSetterUserId,
} from "../lib/calendar-queries";
import {
  appointmentEndsAt,
  appointmentTypeFromStored,
  calendarKindForAppointmentType,
  isMindVaultAppointmentType,
  resolveDurationMinutes,
} from "../lib/appointment-types";
import {
  findHostCalendarConflict,
  shouldHardBlockHostCalendar,
} from "../lib/appointment-conflicts";
import { creditFor } from "../lib/callback-policy";
import { fieldDayAndHour, formatFieldDateTime } from "../lib/field-timezone";
import { visitForReview } from "../lib/parcel-confirmation";
import {
  and,
  getTableColumns,
  desc,
  eq,
  gte,
  lte,
  or,
  isNull,
  inArray,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import {
  db,
  appointmentsTable,
  appointmentAssignmentEventsTable,
  homeVisitsTable,
  homeVisitProductsTable,
  productsTable,
  homesTable,
  repAvailabilityTable,
  repUnavailabilityTable,
  usersTable,
  agentSuggestionsTable,
  agentRunsTable,
  homeTasksTable,
  mediaTable,
  neighborhoodsTable,
  blitzCampaignsTable,
  teamMembershipsTable,
} from "@workspace/db";
import { canSeeAllReps, requireAuth } from "../middlewares/local-auth";
import {
  canAccessAppointment,
  canAssignAppointmentCloser,
} from "../lib/appointment-access";
import {
  campaignBelongsToTeam,
  campaignIdsForTeam,
  campaignScopeCondition,
  legacyDataVisibleToTeam,
} from "../lib/team-scoping";
import { suggestionBus } from "../lib/suggestion-bus";
import {
  ensureDealForClosedWon,
  getAppointmentAttribution,
  recordAppointmentAssignment,
} from "../lib/deal-attribution";
import {
  createJobStageForAppointment,
  defaultStageScheduledAt,
} from "./job-stages";

/**
 * Appointment scheduling -- assigns closers to booked visits.
 * All routes require a session.
 *
 *   GET    /api/appointments                 -- list (filters: closerUserId, status, from, to)
 *   POST   /api/appointments                 -- create from a booked visit
 *   GET    /api/appointments/:id             -- details
 *   PATCH  /api/appointments/:id             -- update (status, closer, time, notes)
 *   DELETE /api/appointments/:id             -- cancel (soft: status -> cancelled)
 */
const router: IRouter = Router();
router.use(requireAuth);

// --- Conflict check ---------------------------------------------------------
// Soft warnings (not hard blocks): is the closer's weekly default set for this
// window? Are they in an unavailability block? Returns null if no conflicts.

const setterUsersTable = alias(usersTable, "setter_users");

const WINDOW_RANGES: Record<string, { startHour: number; endHour: number }> = {
  morning: { startHour: 8, endHour: 12 },
  afternoon: { startHour: 12, endHour: 17 },
  evening: { startHour: 17, endHour: 20 },
};

function windowForHour(hour: number): string | null {
  for (const [name, range] of Object.entries(WINDOW_RANGES)) {
    if (hour >= range.startHour && hour < range.endHour) return name;
  }
  return null; // Outside 8am-8pm -- no default window covers it
}

/**
 * Check if a rep is available for an appointment at the given time.
 * Returns { available: boolean, reasons: string[] }.
 * Never throws -- conflict is a soft warning.
 */
async function checkCloserAvailability(
  closerUserId: number,
  scheduledAt: Date,
): Promise<{ available: boolean; reasons: string[] }> {
  const reasons: string[] = [];

  // 1. Weekly default check (ET wall-clock windows, independent of server TZ)
  const { dayOfWeek, hour } = fieldDayAndHour(scheduledAt);
  const window = windowForHour(hour);

  if (window) {
    const [defaultRow] = await db
      .select({ id: repAvailabilityTable.id })
      .from(repAvailabilityTable)
      .where(
        and(
          eq(repAvailabilityTable.userId, closerUserId),
          eq(repAvailabilityTable.dayOfWeek, dayOfWeek),
          eq(repAvailabilityTable.window, window),
        ),
      )
      .limit(1);

    if (!defaultRow) {
      reasons.push(
        `No weekly default set for ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dayOfWeek]} ${window}`,
      );
    }
  } else {
    reasons.push(`Appointment is outside standard windows (8am-8pm ET)`);
  }

  // 2. Unavailability block check (overlapping)
  const apptEnd = new Date(scheduledAt.getTime() + 90 * 60 * 1000); // assume default duration
  const [block] = await db
    .select({
      id: repUnavailabilityTable.id,
      reason: repUnavailabilityTable.reason,
    })
    .from(repUnavailabilityTable)
    .where(
      and(
        eq(repUnavailabilityTable.userId, closerUserId),
        lte(repUnavailabilityTable.startAt, apptEnd),
        gte(repUnavailabilityTable.endAt, scheduledAt),
      ),
    )
    .limit(1);

  if (block) {
    reasons.push(
      `Marked unavailable${block.reason ? ` (${block.reason})` : ""}`,
    );
  }

  return { available: reasons.length === 0, reasons };
}

// --- List -------------------------------------------------------------------

const APPOINTMENT_STATUSES = [
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
  "rescheduled",
  "closed_won",
  "lost",
] as const;
/** Closer outcome actions exposed in the UI. closed_won / lost / rescheduled. */
const CLOSER_OUTCOMES: ReadonlySet<string> = new Set([
  "closed_won",
  "lost",
  "rescheduled",
]);
/** True if a status value is one of the closer outcome actions. */
function isCloserOutcome(s: string | undefined): boolean {
  return !!s && CLOSER_OUTCOMES.has(s);
}
// Reference the helper so it is exported into the module graph (used by Part 2 hook).
void isCloserOutcome;

const ListQuery = z.object({
  closerUserId: z.coerce.number().int().positive().optional(),
  setterUserId: z.coerce.number().int().positive().optional(),
  repId: z.coerce.number().int().positive().optional(),
  appointmentType: z.string().trim().min(1).max(64).optional(),
  calendarKind: z.string().trim().min(1).max(64).optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  scope: z.enum(["mine", "team"]).optional(),
  campaignId: z.coerce.number().int().positive().optional(),
});

async function appointmentConditions(
  req: Request,
  filters: z.infer<typeof ListQuery>,
): Promise<SQL[]> {
  const requestedKind = filters.appointmentType ?? filters.calendarKind;
  const conditions: SQL[] = [
    requestedKind === "callback" ? callbackCondition : realAppointmentCondition,
  ];
  if (req.teamId) {
    const campaignScope = campaignScopeCondition(
      homeVisitsTable.blitzCampaignId,
      await campaignIdsForTeam(req.teamId),
      true,
      await legacyDataVisibleToTeam(req.teamId),
    );
    conditions.push(appointmentTenantScope(req.teamId, campaignScope));
  } else conditions.push(appointmentTenantScope(undefined));

  // Scope controls visibility:
  //   scope=mine -> only appointments the current user closes or created
  //   scope=team -> all appointments (managers always; reps allowed for read-only team view)
  //   no scope   -> legacy behavior: reps auto-scoped to mine, managers see all
  const wantsMine = filters.scope === "mine";
  const wantsTeam = filters.scope === "team";
  const autoScopeRep =
    !wantsTeam && !canSeeAllReps(req.userRole) && !!req.userId;

  if ((wantsMine || autoScopeRep) && req.userId) {
    conditions.push(
      or(
        eq(appointmentsTable.closerUserId, req.userId),
        eq(appointmentsTable.createdByUserId, req.userId),
      )!,
    );
  }

  if (filters.closerUserId) {
    conditions.push(eq(appointmentsTable.closerUserId, filters.closerUserId));
  }
  if (filters.setterUserId) {
    conditions.push(sql`${knownSetterUserId} = ${filters.setterUserId}`);
  }
  if (filters.repId) {
    conditions.push(
      or(
        eq(appointmentsTable.closerUserId, filters.repId),
        sql`${knownSetterUserId} = ${filters.repId}`,
        eq(appointmentsTable.createdByUserId, filters.repId),
      )!,
    );
  }
  if (requestedKind && requestedKind !== "callback") {
    conditions.push(
      sql`coalesce(${appointmentsTable.calendarKind}, 'appointment') = ${requestedKind}`,
    );
  }
  if (filters.status) {
    conditions.push(eq(appointmentsTable.status, filters.status));
  }
  if (filters.from) {
    conditions.push(gte(appointmentsTable.scheduledAt, new Date(filters.from)));
  }
  if (filters.to) {
    conditions.push(lte(appointmentsTable.scheduledAt, new Date(filters.to)));
  }
  if (filters.campaignId) {
    conditions.push(
      or(
        and(
          eq(homeVisitsTable.blitzCampaignId, filters.campaignId),
          eq(blitzCampaignsTable.teamId, req.teamId ?? -1),
        ),
        importedTeam(req.teamId),
      )!,
    );
  }

  return conditions;
}

// No date horizon: an unresolved appointment must not vanish after 24 hours
// or when the calendar navigates to a different week. Same authorization as list.
router.get("/appointments/attention-count", async (req, res): Promise<void> => {
  const parsed = ListQuery.pick({ scope: true, campaignId: true }).safeParse(
    req.query,
  );
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const conditions = await appointmentConditions(req, {
    ...parsed.data,
    status: "scheduled",
  });
  const rows = await db
    .select({
      scheduledAt: appointmentsTable.scheduledAt,
      durationMinutes: appointmentsTable.durationMinutes,
      status: appointmentsTable.status,
      closerUserId: appointmentsTable.closerUserId,
    })
    .from(appointmentsTable)
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .leftJoin(
      blitzCampaignsTable,
      eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id),
    )
    .where(and(...conditions));
  res.setHeader("Cache-Control", "private, no-store");
  res.json(appointmentAttentionCounts(rows));
});

router.get("/appointments", async (req, res): Promise<void> => {
  const parsed = ListQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const conditions = await appointmentConditions(req, parsed.data);
  const rows = await db
    .select({
      id: appointmentsTable.id,
      homeVisitId: appointmentsTable.homeVisitId,
      homeId: appointmentsTable.homeId,
      closerUserId: appointmentsTable.closerUserId,
      closerName: usersTable.username,
      closerFirstName: usersTable.firstName,
      closerLastName: usersTable.lastName,
      scheduledAt: appointmentsTable.scheduledAt,
      durationMinutes: appointmentsTable.durationMinutes,
      calendarKind: appointmentsTable.calendarKind,
      status: appointmentsTable.status,
      locationAddress: appointmentsTable.locationAddress,
      contactName: homeVisitsTable.contactName,
      notes: appointmentsTable.notes,
      outcomeNotes: appointmentsTable.outcomeNotes,
      rescheduledToAppointmentId: appointmentsTable.rescheduledToAppointmentId,
      dealValueCents: appointmentsTable.dealValueCents,
      createdByUserId: appointmentsTable.createdByUserId,
      createdAt: appointmentsTable.createdAt,
      updatedAt: appointmentsTable.updatedAt,
      campaignId: homeVisitsTable.blitzCampaignId,
      timezone: importTimezone,
      importedContactName: importContactName,
      setterUserId: knownSetterUserId,
      setterName: setterUsersTable.username,
      setterFirstName: setterUsersTable.firstName,
      setterLastName: setterUsersTable.lastName,
      homeIdResolved: sql<number | null>`coalesce(${appointmentsTable.homeId}, ${homeVisitsTable.homeId})`,
      businessName: sql<string | null>`coalesce(${homesTable.ownerName}, ${homesTable.contactName})`,
      homeAddress: homesTable.displayAddress,
      contactPhone: homesTable.contactPhone,
      productContext: homesTable.productContext,
      visitOutcome: homeVisitsTable.outcome,
    })
    .from(appointmentsTable)
    .leftJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .leftJoin(
      setterUsersTable,
      sql`${setterUsersTable.id} = ${knownSetterUserId}`,
    )
    .leftJoin(
      homesTable,
      sql`${homesTable.id} = coalesce(${appointmentsTable.homeId}, ${homeVisitsTable.homeId})`,
    )
    .leftJoin(
      blitzCampaignsTable,
      eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id),
    )
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(appointmentsTable.scheduledAt));

  const now = Date.now();
  res.json(
    rows.map((row) => ({
      ...row,
      contactName: row.contactName ?? row.importedContactName,
      appointmentType: appointmentTypeFromStored({
        calendarKind: row.calendarKind,
        visitOutcome: row.visitOutcome,
      }),
      startsAt: row.scheduledAt,
      endsAt: appointmentEndsAt(row.scheduledAt, row.durationMinutes),
      homeId: row.homeId ?? row.homeIdResolved,
      credit: creditFor(row.setterUserId, row.closerUserId),
      selfGen:
        row.setterUserId !== null && row.setterUserId === row.closerUserId,
      attention: appointmentAttention(row, now),
    })),
  );
});

// S68: lightweight unassigned count for the persistent manager flag. A
// manager needs a "needs your assignment" signal on EVERY page (the owner
// missed the one-shot toast/alert), so the nav badge polls this cheap count
// instead of pulling the full appointment list.
router.get(
  "/appointments/unassigned-count",
  async (req, res): Promise<void> => {
    if (!canSeeAllReps(req.userRole)) {
      res.status(403).json({ error: "Managers only" });
      return;
    }
    const conditions: SQL[] = [
      realAppointmentCondition,
      isNull(appointmentsTable.closerUserId),
      eq(appointmentsTable.status, "scheduled"),
    ];
    if (req.teamId) {
      // Team-scoped campaign appointments PLUS legacy/no-campaign rows
      // (managers see all by role; a null campaign must not hide a booking).
      const teamOrLegacy = or(
        eq(blitzCampaignsTable.teamId, req.teamId),
        isNull(homeVisitsTable.blitzCampaignId),
      );
      conditions.push(appointmentTenantScope(req.teamId, teamOrLegacy));
    }
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(appointmentsTable)
      .leftJoin(
        homeVisitsTable,
        eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
      )
      .leftJoin(
        blitzCampaignsTable,
        eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id),
      )
      .where(and(...conditions));
    res.json({ count: row?.count ?? 0 });
  },
);

// --- Create -----------------------------------------------------------------

const CreateBody = z.object({
  homeVisitId: z.number().int().positive(),
  closerUserId: z.number().int().positive().optional(),
  scheduledAt: z.iso.datetime(),
  durationMinutes: z.number().int().positive().max(480).optional(),
  appointmentType: z.string().trim().min(1).max(64).optional(),
  calendarKind: z.string().trim().min(1).max(64).optional(),
  notes: z.string().trim().max(2000).optional(),
});

router.post("/appointments", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const parsed = CreateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // Validate the source visit exists and is bookable.
  const [visit] = await db
    .select({
      id: homeVisitsTable.id,
      homeId: homeVisitsTable.homeId,
      outcome: homeVisitsTable.outcome,
      setterUserId: homeVisitsTable.repUserId,
      streetAddress: homeVisitsTable.streetAddress,
      campaignId: homeVisitsTable.blitzCampaignId,
    })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, parsed.data.homeVisitId))
    .limit(1);

  if (!visit) {
    res.status(404).json({ error: "Home visit not found" });
    return;
  }
  if (req.teamId) {
    const teamReadable =
      visit.campaignId !== null
        ? await campaignBelongsToTeam(visit.campaignId, req.teamId)
        : await legacyDataVisibleToTeam(req.teamId);
    if (!teamReadable) {
      res.status(404).json({ error: "Home visit not found" });
      return;
    }
  }
  if (visit.outcome !== "book" && visit.outcome !== "callback") {
    res.status(400).json({
      error: `Visit outcome is '${visit.outcome}', must be 'book' or 'callback'`,
    });
    return;
  }

  // Callback ownership defaults to the authenticated setter who logged the visit.
  // Bookings may remain unassigned when a manager must choose the closer.
  if (visit.outcome === "callback" && visit.setterUserId !== req.userId) {
    res.status(404).json({ error: "Callback not found" });
    return;
  }
  const closerUserId =
    visit.outcome === "callback" ? null : (parsed.data.closerUserId ?? null);
  if (!(await canAssignAppointmentCloser(req, closerUserId))) {
    res.status(404).json({ error: "Closer not found" });
    return;
  }
  const scheduledAt = new Date(parsed.data.scheduledAt);
  const requestedType =
    parsed.data.appointmentType ?? parsed.data.calendarKind ?? null;
  if (
    requestedType &&
    !isMindVaultAppointmentType(requestedType) &&
    requestedType !== "appointment" &&
    requestedType !== "unmapped"
  ) {
    res.status(400).json({ error: `Unknown appointmentType '${requestedType}'` });
    return;
  }
  const calendarKind = calendarKindForAppointmentType(
    requestedType,
    visit.outcome,
  );
  const durationMinutes = resolveDurationMinutes({
    durationMinutes: parsed.data.durationMinutes,
    appointmentType: requestedType,
    calendarKind,
    visitOutcome: visit.outcome,
  });
  const hardBlock = await shouldHardBlockHostCalendar({
    teamId: req.teamId,
    appointmentType: requestedType,
    calendarKind,
  });
  if (hardBlock && closerUserId) {
    const conflict = await findHostCalendarConflict({
      hostUserId: closerUserId,
      startsAt: scheduledAt,
      durationMinutes,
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

  // A visit can be retried after a network interruption. Reuse its active
  // appointment instead of creating a second calendar entry.
  const [existingScheduledAppointment] = await db
    .select()
    .from(appointmentsTable)
    .where(
      and(
        eq(appointmentsTable.homeVisitId, parsed.data.homeVisitId),
        eq(appointmentsTable.status, "scheduled"),
      ),
    )
    .limit(1);
  if (existingScheduledAppointment) {
    await db
      .update(homeVisitsTable)
      .set({ appointmentId: existingScheduledAppointment.id })
      .where(eq(homeVisitsTable.id, parsed.data.homeVisitId));
    res.status(200).json({
      appointment: existingScheduledAppointment,
      conflict: null,
      idempotent: true,
    });
    return;
  }

  // Denormalize address from visit (fallback to home) for calendar display.
  let locationAddress = visit.streetAddress;
  if (!locationAddress && visit.homeId) {
    const [home] = await db
      .select({ address: homesTable.displayAddress })
      .from(homesTable)
      .where(eq(homesTable.id, visit.homeId))
      .limit(1);
    locationAddress = home?.address ?? null;
  }

  const [appt] = await db
    .insert(appointmentsTable)
    .values({
      homeVisitId: parsed.data.homeVisitId,
      homeId: visit.homeId ?? null,
      calendarKind,
      closerUserId,
      scheduledAt,
      durationMinutes,
      status: "scheduled",
      locationAddress,
      notes: parsed.data.notes ?? null,
      createdByUserId: req.userId,
    })
    .returning();

  await db
    .update(homeVisitsTable)
    .set({ appointmentId: appt.id })
    .where(eq(homeVisitsTable.id, parsed.data.homeVisitId));

  await recordAppointmentAssignment({
    appointmentId: appt.id,
    fromCloserUserId: null,
    toCloserUserId: closerUserId,
    changedByUserId: req.userId,
    reason: "appointment_created",
  });

  // Soft conflict check -- return warning alongside the created row.
  let conflict: { available: boolean; reasons: string[] } | null = null;
  if (closerUserId) {
    conflict = await checkCloserAvailability(closerUserId, scheduledAt);
  }

  // --- Real-time + persistent alert to managers when appointment is unassigned ---
  // S68 fix: the original version picked ONE manager via `.limit(1)` from the
  // whole users table — with test-fixture managers in prod it usually alerted
  // a stale account and the real manager never saw anything. Now: alert EVERY
  // active manager of the BOOKER's team (team-scoped via team_memberships),
  // one deduped suggestion per manager, and PATCH /appointments/:id resolves
  // them (status -> acted) the moment a closer is assigned.
  if (!closerUserId && visit.outcome !== "callback") {
    try {
      // Team-scoped leaders/managers of the booker's team (req.teamId from
      // session). A canonical team leader is a manager in the product UI and
      // must receive the same exception alert. If a scoped team has no active
      // leader/manager, fail closed instead of falling back to unrelated global
      // manager accounts.
      const managerRows = req.teamId
        ? await db
            .select({ id: usersTable.id, username: usersTable.username })
            .from(teamMembershipsTable)
            .innerJoin(
              usersTable,
              eq(teamMembershipsTable.userId, usersTable.id),
            )
            .where(
              and(
                eq(teamMembershipsTable.teamId, req.teamId),
                inArray(teamMembershipsTable.role, ["leader", "manager"]),
                eq(teamMembershipsTable.status, "active"),
                isNull(usersTable.deactivatedAt),
              ),
            )
        : [];
      // Fallback is restricted to legacy sessions that genuinely have no team
      // context. Never cross tenant boundaries for a canonical team session.
      const managers = req.teamId
        ? managerRows
        : await db
            .select({ id: usersTable.id, username: usersTable.username })
            .from(usersTable)
            .where(
              and(
                eq(usersTable.role, "manager"),
                isNull(usersTable.deactivatedAt),
              ),
            )
            .orderBy(usersTable.id)
            .limit(5);

      if (managers.length > 0) {
        const [booker] = await db
          .select({ username: usersTable.username })
          .from(usersTable)
          .where(eq(usersTable.id, req.userId))
          .limit(1);

        const timeStr = formatFieldDateTime(scheduledAt);

        const bookerName = booker?.username ?? "A rep";
        const [run] = await db
          .insert(agentRunsTable)
          .values({
            eventType: "calendar_alert",
            eventId: `unassigned-booking:${appt.id}`,
            status: "completed",
            startedAt: new Date(),
            finishedAt: new Date(),
          })
          .returning();

        for (const manager of managers) {
          const [alert] = await db
            .insert(agentSuggestionsTable)
            .values({
              type: "calendar_alert",
              title: `Assign closer: ${locationAddress ?? "Unknown"}`,
              body: `${bookerName} booked a visit and left it for you to assign.\n${locationAddress ? `Address: ${locationAddress}\n` : ""}Appointment: ${timeStr}`,
              repName: manager.username,
              priority: "high",
              dedupeKey: `calendar-unassigned:${appt.id}:${manager.id}`,
              agentRunId: run.id,
              source: "agent",
              data: {
                appointmentId: appt.id,
                address: locationAddress,
                scheduledAt: scheduledAt.toISOString(),
                bookedBy: bookerName,
                alertType: "unassigned_booking",
              },
              actionUrl: `/calendar`,
              actionLabel: "Open Calendar",
            })
            .onConflictDoUpdate({
              target: agentSuggestionsTable.dedupeKey,
              // Re-arm on conflict: if a manager dismissed/acted it earlier but
              // the appointment is unassigned again (reassigned to null), the
              // flag must come back.
              set: {
                title: `Assign closer: ${locationAddress ?? "Unknown"}`,
                body: `${bookerName} booked a visit and left it for you to assign.\n${locationAddress ? `Address: ${locationAddress}\n` : ""}Appointment: ${timeStr}`,
                agentRunId: run.id,
                status: "unread",
                readAt: null,
                actedAt: null,
                dismissedAt: null,
                data: {
                  appointmentId: appt.id,
                  address: locationAddress,
                  scheduledAt: scheduledAt.toISOString(),
                  bookedBy: bookerName,
                  alertType: "unassigned_booking",
                },
              },
            })
            .returning();

          suggestionBus.publish(alert);
        }
      }
    } catch {
      // Alert is best-effort -- don't fail the appointment creation
    }
  }

  res.status(201).json({ appointment: appt, conflict });
});

// --- Attribution -------------------------------------------------------------

router.get("/appointments/:id/attribution", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  const [appointment] = await db
    .select({
      closerUserId: appointmentsTable.closerUserId,
      createdByUserId: appointmentsTable.createdByUserId,
      setterUserId: homeVisitsTable.repUserId,
    })
    .from(appointmentsTable)
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .where(eq(appointmentsTable.id, id))
    .limit(1);
  if (!appointment) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  if (!(await canAccessAppointment(req, id))) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  if (
    !canSeeAllReps(req.userRole) &&
    appointment.closerUserId !== req.userId &&
    appointment.createdByUserId !== req.userId &&
    appointment.setterUserId !== req.userId
  ) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  res.json(await getAppointmentAttribution(id));
});

// --- Detail -----------------------------------------------------------------

router.get("/appointments/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  const [appt] = await db
    .select({
      id: appointmentsTable.id,
      homeVisitId: appointmentsTable.homeVisitId,
      homeId: appointmentsTable.homeId,
      closerUserId: appointmentsTable.closerUserId,
      closerName: usersTable.username,
      closerFirstName: usersTable.firstName,
      closerLastName: usersTable.lastName,
      scheduledAt: appointmentsTable.scheduledAt,
      durationMinutes: appointmentsTable.durationMinutes,
      status: appointmentsTable.status,
      locationAddress: appointmentsTable.locationAddress,
      contactName: homeVisitsTable.contactName,
      notes: appointmentsTable.notes,
      outcomeNotes: appointmentsTable.outcomeNotes,
      rescheduledToAppointmentId: appointmentsTable.rescheduledToAppointmentId,
      dealValueCents: appointmentsTable.dealValueCents,
      createdByUserId: appointmentsTable.createdByUserId,
      createdAt: appointmentsTable.createdAt,
      updatedAt: appointmentsTable.updatedAt,
    })
    .from(appointmentsTable)
    .leftJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .where(eq(appointmentsTable.id, id))
    .limit(1);

  if (!appt) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  if (!(await canAccessAppointment(req, id))) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  // Reps can only view appointments they're closing or created.
  if (!canSeeAllReps(req.userRole) && req.userId) {
    if (
      appt.closerUserId !== req.userId &&
      appt.createdByUserId !== req.userId
    ) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }
  }

  res.json({ ...appt, attention: appointmentAttention(appt) });
});

// --- Return Visit Brief ------------------------------------------------------
// One compact, auditable read for the rep taking over an appointment. It
// deliberately returns the home timeline and separate appointment/visit rows;
// it never replaces the original booking or first visit.
router.get("/appointments/:id/brief", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  const [appointment] = await db
    .select({
      id: appointmentsTable.id,
      homeVisitId: appointmentsTable.homeVisitId,
      homeId: appointmentsTable.homeId,
      closerUserId: appointmentsTable.closerUserId,
      closerName: usersTable.username,
      closerFirstName: usersTable.firstName,
      closerLastName: usersTable.lastName,
      scheduledAt: appointmentsTable.scheduledAt,
      durationMinutes: appointmentsTable.durationMinutes,
      status: appointmentsTable.status,
      locationAddress: appointmentsTable.locationAddress,
      notes: appointmentsTable.notes,
      outcomeNotes: appointmentsTable.outcomeNotes,
      rescheduledToAppointmentId: appointmentsTable.rescheduledToAppointmentId,
      dealValueCents: appointmentsTable.dealValueCents,
      createdByUserId: appointmentsTable.createdByUserId,
      createdAt: appointmentsTable.createdAt,
      updatedAt: appointmentsTable.updatedAt,
      sourceNeighborhoodId: homeVisitsTable.neighborhoodId,
      sourceHomeId: homeVisitsTable.homeId,
    })
    .from(appointmentsTable)
    .leftJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .where(eq(appointmentsTable.id, id))
    .limit(1);

  if (!appointment) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  if (!(await canAccessAppointment(req, id))) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  if (
    !canSeeAllReps(req.userRole) &&
    appointment.closerUserId !== req.userId &&
    appointment.createdByUserId !== req.userId
  ) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  const homeId = appointment.homeId ?? appointment.sourceHomeId;
  const [home] = homeId
    ? await db
        .select()
        .from(homesTable)
        .where(eq(homesTable.id, homeId))
        .limit(1)
    : [];
  const visitRows = homeId
    ? await db
        .select()
        .from(homeVisitsTable)
        .where(eq(homeVisitsTable.homeId, homeId))
        .orderBy(homeVisitsTable.visitedAt)
    : appointment.homeVisitId
      ? await db
          .select()
          .from(homeVisitsTable)
          .where(eq(homeVisitsTable.id, appointment.homeVisitId))
      : [];
  const timelineHomeId = home?.id ?? null;
  const appointmentRows = timelineHomeId
    ? await db
        .select({
          id: appointmentsTable.id,
          homeVisitId: appointmentsTable.homeVisitId,
          homeId: appointmentsTable.homeId,
          closerUserId: appointmentsTable.closerUserId,
          closerName: usersTable.username,
          scheduledAt: appointmentsTable.scheduledAt,
          durationMinutes: appointmentsTable.durationMinutes,
          status: appointmentsTable.status,
          locationAddress: appointmentsTable.locationAddress,
          notes: appointmentsTable.notes,
          outcomeNotes: appointmentsTable.outcomeNotes,
          rescheduledToAppointmentId:
            appointmentsTable.rescheduledToAppointmentId,
          dealValueCents: appointmentsTable.dealValueCents,
          createdByUserId: appointmentsTable.createdByUserId,
          createdAt: appointmentsTable.createdAt,
          updatedAt: appointmentsTable.updatedAt,
        })
        .from(appointmentsTable)
        .leftJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
        .where(eq(appointmentsTable.homeId, timelineHomeId))
        .orderBy(appointmentsTable.scheduledAt)
    : [];
  const tasks = timelineHomeId
    ? await db
        .select()
        .from(homeTasksTable)
        .where(eq(homeTasksTable.homeId, timelineHomeId))
        .orderBy(homeTasksTable.dueAt)
    : [];
  const visitIds = visitRows.map((visit) => visit.id);
  // Only explicit rows belonging to the already authorized home timeline.
  // Campaign offerings are never converted into homeowner interest.
  const productInterests = visitIds.length
    ? await db
        .select({
          id: homeVisitProductsTable.id,
          homeVisitId: homeVisitProductsTable.homeVisitId,
          productId: productsTable.id,
          productCode: productsTable.code,
          productName: productsTable.name,
          interestLevel: homeVisitProductsTable.interestLevel,
          result: homeVisitProductsTable.result,
          createdAt: homeVisitProductsTable.createdAt,
          updatedAt: homeVisitProductsTable.updatedAt,
        })
        .from(homeVisitProductsTable)
        .innerJoin(
          productsTable,
          eq(homeVisitProductsTable.productId, productsTable.id),
        )
        .where(inArray(homeVisitProductsTable.homeVisitId, visitIds))
        .orderBy(homeVisitProductsTable.id)
    : [];
  const media = visitIds.length
    ? await db
        .select()
        .from(mediaTable)
        .where(inArray(mediaTable.homeVisitId, visitIds))
        .orderBy(mediaTable.createdAt)
    : [];
  const coaching = visitIds.length
    ? await db
        .select({
          id: agentSuggestionsTable.id,
          title: agentSuggestionsTable.title,
          body: agentSuggestionsTable.body,
          data: agentSuggestionsTable.data,
          createdAt: agentSuggestionsTable.createdAt,
        })
        .from(agentSuggestionsTable)
        .where(
          and(
            eq(agentSuggestionsTable.type, "coaching"),
            or(
              ...visitIds.map(
                (visitId) =>
                  sql`${agentSuggestionsTable.data}->>'visitId' = ${String(visitId)}`,
              ),
            ),
          ),
        )
        .orderBy(desc(agentSuggestionsTable.createdAt))
        .limit(10)
    : [];
  const [neighborhood] = appointment.sourceNeighborhoodId
    ? await db
        .select({ id: neighborhoodsTable.id, name: neighborhoodsTable.name })
        .from(neighborhoodsTable)
        .where(eq(neighborhoodsTable.id, appointment.sourceNeighborhoodId))
        .limit(1)
    : [];

  res.json({
    appointment,
    home,
    neighborhood: neighborhood ?? null,
    visits: visitRows.map((visit) => visitForReview(visit, req.userId!)),
    productInterests,
    appointments: appointmentRows,
    tasks,
    media,
    coaching,
  });
});

// --- Handoff Brief -----------------------------------------------------------
// Returns the closer handoff briefing for an appointment's linked visit.
// The coaching runner generates `closer_handoff` rows in agent_suggestions
// when a visit is booked. This endpoint joins to the appointment's visit
// and returns the most recent handoff data, or null if none exists.

router.get("/appointments/:id/handoff", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  // Load the appointment to get the homeVisitId and check access.
  const [appt] = await db
    .select({
      id: appointmentsTable.id,
      homeVisitId: appointmentsTable.homeVisitId,
      closerUserId: appointmentsTable.closerUserId,
      createdByUserId: appointmentsTable.createdByUserId,
    })
    .from(appointmentsTable)
    .where(eq(appointmentsTable.id, id))
    .limit(1);

  if (!appt) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  if (!(await canAccessAppointment(req, id))) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  // Reps can only view handoff for appointments they're closing or created.
  if (!canSeeAllReps(req.userRole) && req.userId) {
    if (
      appt.closerUserId !== req.userId &&
      appt.createdByUserId !== req.userId
    ) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }
  }

  // No linked visit = no handoff possible.
  if (!appt.homeVisitId) {
    res.json(null);
    return;
  }

  // Find the most recent closer_handoff suggestion for this visit.
  // The coaching runner creates rows with dedupeKey = closer-handoff:{visitId}
  // (for the knocker) or closer-handoff:{visitId}:closer:{name} (for the closer).
  // We want the one whose data->visitId matches.
  const [handoff] = await db
    .select({
      id: agentSuggestionsTable.id,
      title: agentSuggestionsTable.title,
      body: agentSuggestionsTable.body,
      data: agentSuggestionsTable.data,
      createdAt: agentSuggestionsTable.createdAt,
    })
    .from(agentSuggestionsTable)
    .where(
      and(
        eq(agentSuggestionsTable.type, "closer_handoff"),
        sql`${agentSuggestionsTable.data}->>'visitId' = ${String(appt.homeVisitId)}`,
      ),
    )
    .orderBy(desc(agentSuggestionsTable.createdAt))
    .limit(1);

  if (!handoff) {
    res.json(null);
    return;
  }

  const d = (handoff.data as Record<string, unknown> | null) ?? {};
  res.json({
    id: handoff.id,
    title: handoff.title,
    body: handoff.body,
    systemSummary: typeof d.systemSummary === "string" ? d.systemSummary : null,
    homeownerPriorities: Array.isArray(d.homeownerPriorities)
      ? (d.homeownerPriorities as string[]).filter((s) => typeof s === "string")
      : [],
    objections: Array.isArray(d.objections)
      ? (d.objections as string[]).filter((s) => typeof s === "string")
      : [],
    recommendedApproach:
      typeof d.recommendedApproach === "string" ? d.recommendedApproach : null,
    visitId: appt.homeVisitId,
    createdAt: handoff.createdAt,
  });
});

// --- Update -----------------------------------------------------------------

const PatchBody = z.object({
  closerUserId: z.number().int().positive().nullable().optional(),
  scheduledAt: z.iso.datetime().optional(),
  durationMinutes: z.number().int().positive().max(480).optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  /**
   * Outcome notes: free text for why lost, why rescheduled, or terms of close.
   * Sent alongside a closer outcome (closed_won / lost / rescheduled).
   */
  outcomeNotes: z.string().trim().max(2000).nullable().optional(),
  /**
   * Reschedule target: when status=rescheduled, this is the new scheduledAt for
   * the auto-created follow-up appointment. If omitted, the original is just
   * marked rescheduled with no follow-up.
   */
  rescheduleTo: z.iso.datetime().optional(),
  /**
   * Deal value in USD cents. Typically set with status=closed_won at close.
   * Frontend sends dollars; api layer converts. 0 = unset/unknown.
   */
  dealValueCents: z.number().int().min(0).optional(),
  appointmentType: z.string().trim().min(1).max(64).optional(),
  calendarKind: z.string().trim().min(1).max(64).optional(),
  assignmentReason: z.string().trim().max(500).nullable().optional(),
  handoffAcceptanceState: z
    .enum([
      "unassigned",
      "assigned_unconfirmed",
      "pending",
      "accepted",
      "declined",
    ])
    .nullable()
    .optional(),
  handoffPreparationState: z
    .enum(["unavailable", "pending", "incomplete", "complete"])
    .nullable()
    .optional(),
});

router.patch("/appointments/:id", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  const parsed = PatchBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const data = parsed.data;
  // All access decisions and effective updates use the row version acquired by
  // this transaction, never an earlier committed snapshot from before a wait.
  const mutation = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({
        ...getTableColumns(appointmentsTable),
        isRealAppointment: sql<boolean>`${realAppointmentCondition}`,
      })
      .from(appointmentsTable)
      .where(eq(appointmentsTable.id, id))
      .for("update");
    if (!locked || !(await canAccessAppointment(req, id, tx)))
      return { denied: { status: 404, error: "Appointment not found" } };
    // Serialize authority revocation with this mutation. Target memberships are
    // included for manager reassignment; stable ordering avoids role-lock cycles.
    const [actor] = await tx
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, req.userId!))
      .for("share");
    const memberships = req.teamId
      ? await tx
          .select()
          .from(teamMembershipsTable)
          .where(
            and(
              eq(teamMembershipsTable.teamId, req.teamId),
              inArray(teamMembershipsTable.userId, [
                req.userId!,
                ...(data.closerUserId ? [data.closerUserId] : []),
              ]),
            ),
          )
          .orderBy(teamMembershipsTable.userId)
          .for("share")
      : [];
    if (
      !actor ||
      actor.deactivatedAt ||
      (req.teamId &&
        !memberships.some(
          (m) => m.userId === req.userId && m.status === "active",
        ))
    )
      return { denied: { status: 404, error: "Appointment not found" } };
    const existing = locked;
    const isManager =
      canSeeAllReps(req.userRole) &&
      (req.teamId
        ? memberships.some(
            (m) =>
              m.userId === req.userId &&
              m.status === "active" &&
              ["manager", "leader"].includes(m.role),
          )
        : actor.role === "manager");
    const isCloser = existing.closerUserId === req.userId;
    const isCreator = existing.createdByUserId === req.userId;

    if (!isManager && !isCloser && !isCreator) {
      return {
        denied: {
          status: 403,
          error: "Not authorized to update this appointment",
        },
      };
    }
    if (
      !isManager &&
      !isCloser &&
      (parsed.data.outcomeNotes !== undefined ||
        parsed.data.dealValueCents !== undefined)
    ) {
      return {
        denied: {
          status: 403,
          error:
            "Only the assigned closer or a manager can update appointment outcome data",
        },
      };
    }

    if (
      !isManager &&
      !isCloser &&
      (parsed.data.status !== undefined ||
        parsed.data.rescheduleTo !== undefined)
    ) {
      return {
        denied: {
          status: 403,
          error:
            "Only the assigned closer or a manager can update appointment outcomes",
        },
      };
    }
    if (
      !existing.isRealAppointment &&
      (parsed.data.rescheduleTo !== undefined ||
        parsed.data.status === "rescheduled" ||
        parsed.data.status === "closed_won")
    ) {
      return {
        denied: {
          status: 409,
          error:
            "Book callbacks through explicit conversion with a real closer",
        },
      };
    }
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (data.notes !== undefined) updates.notes = data.notes;
    if (data.outcomeNotes !== undefined)
      updates.outcomeNotes = data.outcomeNotes;
    if (data.dealValueCents !== undefined)
      updates.dealValueCents = data.dealValueCents;

    if (isManager || isCloser) {
      if (data.status !== undefined) updates.status = data.status;
      if (data.scheduledAt !== undefined)
        updates.scheduledAt = new Date(data.scheduledAt);
      if (data.durationMinutes !== undefined)
        updates.durationMinutes = data.durationMinutes;
      if (data.appointmentType !== undefined || data.calendarKind !== undefined) {
        const requestedType = data.appointmentType ?? data.calendarKind ?? null;
        if (
          requestedType &&
          !isMindVaultAppointmentType(requestedType) &&
          requestedType !== "appointment" &&
          requestedType !== "unmapped" &&
          requestedType !== "callback"
        ) {
          return {
            denied: {
              status: 400,
              error: `Unknown appointmentType '${requestedType}'`,
            },
          };
        }
        updates.calendarKind = calendarKindForAppointmentType(requestedType);
        if (data.durationMinutes === undefined && requestedType) {
          updates.durationMinutes = resolveDurationMinutes({
            appointmentType: requestedType,
            calendarKind: String(updates.calendarKind),
          });
        }
      }
      if (data.handoffAcceptanceState !== undefined)
        updates.handoffAcceptanceState = data.handoffAcceptanceState;
      if (data.handoffPreparationState !== undefined)
        updates.handoffPreparationState = data.handoffPreparationState;
    }
    // Only managers can reassign the closer, and only inside their own team.
    if (isManager && data.closerUserId !== undefined) {
      if (!(await canAssignAppointmentCloser(req, data.closerUserId, tx))) {
        return { denied: { status: 404, error: "Closer not found" } };
      }
      updates.closerUserId = data.closerUserId;
    }

    const nextCloser =
      updates.closerUserId !== undefined
        ? (updates.closerUserId as number | null)
        : existing.closerUserId;
    const nextStart =
      updates.scheduledAt instanceof Date
        ? updates.scheduledAt
        : data.rescheduleTo
          ? new Date(data.rescheduleTo)
          : existing.scheduledAt;
    const nextDuration =
      typeof updates.durationMinutes === "number"
        ? updates.durationMinutes
        : existing.durationMinutes;
    const nextKind =
      typeof updates.calendarKind === "string"
        ? updates.calendarKind
        : existing.calendarKind;
    const scheduleChanged =
      nextStart.getTime() !== existing.scheduledAt.getTime() ||
      nextDuration !== existing.durationMinutes ||
      nextCloser !== existing.closerUserId ||
      !!data.rescheduleTo;
    if (scheduleChanged && nextCloser) {
      const hardBlock = await shouldHardBlockHostCalendar({
        teamId: req.teamId,
        appointmentType: nextKind,
        calendarKind: nextKind,
      });
      if (hardBlock) {
        const conflict = await findHostCalendarConflict({
          hostUserId: nextCloser,
          startsAt: nextStart,
          durationMinutes: nextDuration,
          excludeAppointmentId: existing.id,
        });
        if (conflict) {
          return {
            denied: {
              status: 409,
              error: conflict.error,
              message: conflict.message,
              conflictingAppointment: conflict.conflictingAppointment,
              reason: conflict.reason,
            },
          };
        }
      }
    }

    let successor: { id: number; scheduledAt: Date } | null = null;
    if (updates.status === "rescheduled" && data.rescheduleTo) {
      const target = new Date(data.rescheduleTo);
      if (locked.rescheduledToAppointmentId) {
        const [next] = await tx
          .select()
          .from(appointmentsTable)
          .where(eq(appointmentsTable.id, locked.rescheduledToAppointmentId));
        if (!next || next.scheduledAt.getTime() !== target.getTime())
          return null;
        successor = { id: next.id, scheduledAt: next.scheduledAt };
      } else {
        const [next] = await tx
          .insert(appointmentsTable)
          .values({
            homeVisitId: locked.homeVisitId,
            calendarKind: locked.calendarKind ?? "appointment",
            homeId: locked.homeId,
            closerUserId: locked.closerUserId,
            scheduledAt: target,
            durationMinutes: locked.durationMinutes,
            status: "scheduled",
            locationAddress: locked.locationAddress,
            createdByUserId: locked.createdByUserId,
          })
          .returning();
        await tx.insert(appointmentAssignmentEventsTable).values({
          appointmentId: next.id,
          fromCloserUserId: null,
          toCloserUserId: locked.closerUserId,
          changedByUserId: req.userId,
          reason: "rescheduled_appointment_created",
        });
        updates.rescheduledToAppointmentId = next.id;
        successor = { id: next.id, scheduledAt: next.scheduledAt };
      }
    }
    // Invalidate only live cards, and only for a changed reminder identity.
    // User-dismissed cards are intentionally not marked for reactivation.
    if (
      (updates.scheduledAt instanceof Date &&
        updates.scheduledAt.getTime() !== locked.scheduledAt.getTime()) ||
      (updates.closerUserId !== undefined &&
        updates.closerUserId !== locked.closerUserId) ||
      (updates.status !== undefined && updates.status !== locked.status)
    ) {
      await tx
        .update(agentSuggestionsTable)
        .set({
          status: "dismissed",
          dismissedAt: new Date(),
          data: sql`coalesce(${agentSuggestionsTable.data},'{}'::jsonb) || '{"scheduleInvalidated":true}'::jsonb`,
        })
        .where(
          and(
            eq(agentSuggestionsTable.type, "calendar_reminder"),
            inArray(agentSuggestionsTable.status, ["unread", "read"]),
            sql`${agentSuggestionsTable.data}->>'appointmentId'=${String(id)}`,
          ),
        );
    }
    const [updated] = await tx
      .update(appointmentsTable)
      .set(updates)
      .where(eq(appointmentsTable.id, id))
      .returning();
    return { updated, successor, existing, updates, isManager };
  });
  if (!mutation) {
    res
      .status(409)
      .json({ error: "Appointment already rescheduled; update its successor" });
    return;
  }
  if (mutation.denied) {
    const denied = mutation.denied as {
      status: number;
      error: string;
      message?: string;
      conflictingAppointment?: unknown;
      reason?: string;
    };
    res.status(denied.status).json({
      error: denied.error,
      ...(denied.message ? { message: denied.message } : {}),
      ...(denied.conflictingAppointment !== undefined
        ? { conflictingAppointment: denied.conflictingAppointment }
        : {}),
      ...(denied.reason ? { reason: denied.reason } : {}),
    });
    return;
  }
  const { updated, existing, updates, isManager } = mutation;

  // S68: assigning a closer resolves every pending unassigned-booking alert
  // for this appointment (the flag must come DOWN once handled). Also fires
  // when a booking is cancelled/rescheduled away — any state where it no
  // longer needs a closer assignment.
  const needsAlertResolution =
    (isManager && data.closerUserId != null) ||
    updates.status === "cancelled" ||
    updates.status === "lost";
  if (needsAlertResolution) {
    try {
      await db
        .update(agentSuggestionsTable)
        .set({ status: "acted", actedAt: new Date(), dismissedAt: new Date() })
        .where(
          and(
            eq(agentSuggestionsTable.type, "calendar_alert"),
            sql`${agentSuggestionsTable.data} ->> 'alertType' = 'unassigned_booking'`,
            sql`${agentSuggestionsTable.data} ->> 'appointmentId' = ${String(id)}`,
            sql`${agentSuggestionsTable.status} <> 'acted'`,
          ),
        );
    } catch {
      // Resolution is best-effort; the assignment itself must succeed.
    }
  }

  if (
    isManager &&
    data.closerUserId !== undefined &&
    data.closerUserId !== existing.closerUserId
  ) {
    await recordAppointmentAssignment({
      appointmentId: id,
      fromCloserUserId: existing.closerUserId,
      toCloserUserId: data.closerUserId,
      changedByUserId: req.userId,
      reason: data.assignmentReason ?? "manager_reassignment",
    });
  }

  // --- Closer outcome handling ---------------------------------------------
  // closed_won: auto-create the site_survey job_stage (Part 2). Default
  //   scheduled_at = now + 5 days. The installation stage is NOT created
  //   here -- it spawns when the survey is marked completed (job-stages.ts).
  // lost: terminal. Outcome notes (already saved above) explain why.
  // rescheduled: auto-create a new scheduled appointment row with the
  //   rescheduleTo time, and link this row to it via rescheduledToAppointmentId.
  const rescheduledTo = mutation.successor;
  let createdJobStage: { id: number; scheduledAt: Date } | null = null;

  if (updates.status === "closed_won" && existing.closerUserId) {
    const surveyAt = defaultStageScheduledAt("site_survey", new Date());
    const created = await createJobStageForAppointment({
      appointmentId: id,
      stageType: "site_survey",
      scheduledAt: surveyAt,
      ownerUserId: existing.closerUserId,
      homeId: existing.homeId,
    });
    if (created) {
      createdJobStage = { id: created.id, scheduledAt: surveyAt };
    }
    await ensureDealForClosedWon({
      appointmentId: id,
      // The authenticated actor who submits the close is the actual closer.
      // Keep the appointment assignment as the assigned-closer snapshot, but
      // do not infer the closing actor from that current-state field.
      actualCloserUserId: req.userId,
    });
  }

  // Re-check conflict if closer or time changed.
  let conflict: { available: boolean; reasons: string[] } | null = null;
  const finalCloser =
    updates.closerUserId !== undefined
      ? updates.closerUserId
      : existing.closerUserId;
  const finalTime = updates.scheduledAt ?? null;
  if (finalCloser && finalTime instanceof Date) {
    conflict = await checkCloserAvailability(finalCloser as number, finalTime);
  } else if (finalCloser && finalTime === null) {
    // Re-check at existing time if only closer changed
    conflict = await checkCloserAvailability(
      finalCloser as number,
      existing.scheduledAt,
    );
  }

  res.json({ appointment: updated, conflict, rescheduledTo, createdJobStage });
});

// --- Cancel (soft delete) ---------------------------------------------------

router.delete("/appointments/:id", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  const [existing] = await db
    .select({
      id: appointmentsTable.id,
      closerUserId: appointmentsTable.closerUserId,
      createdByUserId: appointmentsTable.createdByUserId,
    })
    .from(appointmentsTable)
    .where(eq(appointmentsTable.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }
  if (!(await canAccessAppointment(req, id))) {
    res.status(404).json({ error: "Appointment not found" });
    return;
  }

  const isManager = canSeeAllReps(req.userRole);
  const isCloser = existing.closerUserId === req.userId;
  const isCreator = existing.createdByUserId === req.userId;

  if (!isManager && !isCloser && !isCreator) {
    res
      .status(403)
      .json({ error: "Not authorized to cancel this appointment" });
    return;
  }

  await db
    .update(appointmentsTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(appointmentsTable.id, id));

  res.status(204).end();
});

export default router;
