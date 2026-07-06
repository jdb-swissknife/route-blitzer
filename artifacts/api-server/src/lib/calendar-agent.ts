/**
 * Calendar Coordinator Agent
 *
 * Watches the appointments table for issues and posts actionable cards:
 * 1. Unassigned appointments in the next 24h (manager-facing alert)
 * 2. Closer reminders ~2h before appointment (closer-facing)
 * 3. No-show detection for past appointments (manager + closer)
 *
 * Same pattern as coaching-runner.ts: inline DB queries, suggestion cards
 * via agent_suggestions, publishes to suggestionBus for SSE push.
 *
 * Triggered manually by managers or via cron (POST /api/agent/calendar-check).
 */
import { and, eq, gte, lte, isNull, sql, lt } from "drizzle-orm";
import {
  db,
  appointmentsTable,
  homeVisitsTable,
  neighborhoodsTable,
  usersTable,
  agentSuggestionsTable,
  agentRunsTable,
  neighborhoodAssignmentsTable,
  repAvailabilityTable,
  jobStagesTable,
} from "@workspace/db";
import { suggestionBus } from "./suggestion-bus";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface CalendarAgentResult {
  unassignedAlerts: number;
  closerReminders: number;
  noShowAlerts: number;
  stageReminders: number;
  stageOverdueAlerts: number;
  errors: string[];
}

/**
 * Suggest the best-fit closer for an appointment based on:
 * - Territory proximity (neighborhood assignments)
 * - Current workload (scheduled appts this week)
 * - Availability match (rep_availability for that day/window)
 */
async function suggestBestClosers(
  scheduledAt: Date,
  neighborhoodId: number | null,
  excludeUserId?: number,
): Promise<Array<{ userId: number; username: string; firstName: string; lastName: string; reasons: string[] }>> {
  const dayOfWeek = scheduledAt.getDay();
  const hour = scheduledAt.getHours();

  // Determine the time window
  let window: string | null = null;
  if (hour >= 8 && hour < 12) window = "morning";
  else if (hour >= 12 && hour < 17) window = "afternoon";
  else if (hour >= 17 && hour < 20) window = "evening";

  const weekStart = new Date(scheduledAt);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Sunday
  const weekEnd = new Date(weekStart.getTime() + 7 * DAY_MS);

  // Get all active reps (not managers)
  const reps = await db
    .select({
      id: usersTable.id,
      username: usersTable.username,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
    })
    .from(usersTable)
    .where(and(eq(usersTable.role, "rep"), isNull(usersTable.deactivatedAt)));

  const candidates: Array<{
    userId: number;
    username: string;
    firstName: string;
    lastName: string;
    reasons: string[];
    score: number;
  }> = [];

  for (const rep of reps) {
    if (excludeUserId && rep.id === excludeUserId) continue;
    const reasons: string[] = [];
    let score = 0;

    // Territory proximity: is this rep assigned to the neighborhood?
    if (neighborhoodId) {
      const [assignment] = await db
        .select({ id: neighborhoodAssignmentsTable.id })
        .from(neighborhoodAssignmentsTable)
        .where(
          and(
            eq(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodId),
            eq(neighborhoodAssignmentsTable.repUserId, rep.id),
            isNull(neighborhoodAssignmentsTable.revokedAt),
          ),
        )
        .limit(1);

      if (assignment) {
        score += 3;
        reasons.push("assigned to this neighborhood");
      }
    }

    // Availability match
    if (window) {
      const [avail] = await db
        .select({ id: repAvailabilityTable.id })
        .from(repAvailabilityTable)
        .where(
          and(
            eq(repAvailabilityTable.userId, rep.id),
            eq(repAvailabilityTable.dayOfWeek, dayOfWeek),
            eq(repAvailabilityTable.window, window),
          ),
        )
        .limit(1);

      if (avail) {
        score += 2;
        reasons.push(`available ${window}`);
      }
    }

    // Current workload: count scheduled appts this week
    const [workload] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(appointmentsTable)
      .where(
        and(
          eq(appointmentsTable.closerUserId, rep.id),
          eq(appointmentsTable.status, "scheduled"),
          gte(appointmentsTable.scheduledAt, weekStart),
          lte(appointmentsTable.scheduledAt, weekEnd),
        ),
      );

    const apptCount = workload?.count ?? 0;
    if (apptCount < 3) {
      score += 1;
      reasons.push(`${apptCount} appt${apptCount === 1 ? "" : "s"} this week`);
    } else {
      reasons.push(`${apptCount} appts this week (busy)`);
    }

    candidates.push({ userId: rep.id, username: rep.username, firstName: rep.firstName, lastName: rep.lastName, reasons, score });
  }

  // Sort by score descending, return top 3
  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 3).map(({ score: _score, ...rest }) => rest);
}

/**
 * Insert or update a suggestion card (deduped by key).
 */
async function upsertSuggestion(values: {
  type: string;
  title: string;
  body: string;
  repName: string | null;
  priority: string;
  dedupeKey: string;
  agentRunId: number;
  data: Record<string, unknown>;
  actionUrl?: string | null;
}) {
  const [card] = await db
    .insert(agentSuggestionsTable)
    .values({
      type: values.type,
      title: values.title,
      body: values.body,
      repName: values.repName,
      priority: values.priority,
      dedupeKey: values.dedupeKey,
      agentRunId: values.agentRunId,
      source: "agent",
      data: values.data,
      actionUrl: values.actionUrl ?? null,
    })
    .onConflictDoUpdate({
      target: agentSuggestionsTable.dedupeKey,
      set: {
        title: values.title,
        body: values.body,
        agentRunId: values.agentRunId,
        data: values.data,
        actionUrl: values.actionUrl ?? null,
      },
    })
    .returning();

  suggestionBus.publish(card);
  return card;
}

/**
 * Run the calendar coordinator agent.
 * Checks all three behaviors in one pass.
 */
export async function runCalendarAgent(now: Date = new Date()): Promise<CalendarAgentResult> {
  const result: CalendarAgentResult = {
    unassignedAlerts: 0,
    closerReminders: 0,
    noShowAlerts: 0,
    stageReminders: 0,
    stageOverdueAlerts: 0,
    errors: [],
  };

  // Open a run for this calendar check
  const [run] = await db
    .insert(agentRunsTable)
    .values({
      eventType: "calendar_agent",
      eventId: `calendar-agent:${now.toISOString()}`,
      status: "running",
      startedAt: now,
    })
    .returning();

  try {
    // --- 1. Unassigned appointments in next 24h ---
    const lookAhead = new Date(now.getTime() + 24 * HOUR_MS);
    const unassignedAppts = await db
      .select({
        id: appointmentsTable.id,
        scheduledAt: appointmentsTable.scheduledAt,
        locationAddress: appointmentsTable.locationAddress,
        homeVisitId: appointmentsTable.homeVisitId,
        homeId: appointmentsTable.homeId,
        contactName: homeVisitsTable.contactName,
        neighborhoodId: homeVisitsTable.neighborhoodId,
        neighborhoodName: neighborhoodsTable.name,
      })
      .from(appointmentsTable)
      .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
      .where(
        and(
          isNull(appointmentsTable.closerUserId),
          eq(appointmentsTable.status, "scheduled"),
          gte(appointmentsTable.scheduledAt, now),
          lte(appointmentsTable.scheduledAt, lookAhead),
        ),
      )
      .orderBy(appointmentsTable.scheduledAt);

    for (const appt of unassignedAppts) {
      try {
        const suggestions = await suggestBestClosers(appt.scheduledAt, appt.neighborhoodId);

        const timeStr = appt.scheduledAt.toLocaleString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });

        const addr = appt.locationAddress ?? "Unknown address";
        let body = `Appointment at ${addr} on ${timeStr} has no closer assigned.`;
        if (appt.contactName) body += `\nHomeowner: ${appt.contactName}`;

        if (suggestions.length > 0) {
          body += "\n\nSuggested closers:";
          for (const s of suggestions) {
            body += `\n  - ${s.firstName} ${s.lastName[0]}. (${s.reasons.join(", ")})`;
          }
        }

        // Find a manager to route to (first manager)
        const [manager] = await db
          .select({ username: usersTable.username })
          .from(usersTable)
          .where(and(eq(usersTable.role, "manager"), isNull(usersTable.deactivatedAt)))
          .limit(1);

        await upsertSuggestion({
          type: "calendar_alert",
          title: `Unassigned: ${addr}`,
          body,
          repName: manager?.username ?? null,
          priority: "high",
          dedupeKey: `calendar-unassigned:${appt.id}`,
          agentRunId: run.id,
          data: {
            appointmentId: appt.id,
            scheduledAt: appt.scheduledAt.toISOString(),
            address: addr,
            contactName: appt.contactName,
            neighborhoodName: appt.neighborhoodName,
            suggestedClosers: suggestions.map((s) => ({
              username: s.username,
              firstName: s.firstName,
              lastName: s.lastName,
              reasons: s.reasons,
            })),
            alertType: "unassigned",
          },
        });
        result.unassignedAlerts++;
      } catch (err) {
        result.errors.push(`Unassigned appt ${appt.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // --- 2. Closer reminders (appointments starting in ~2h) ---
    const reminderStart = now;
    const reminderEnd = new Date(now.getTime() + 2 * HOUR_MS);
    const upcomingAppts = await db
      .select({
        id: appointmentsTable.id,
        scheduledAt: appointmentsTable.scheduledAt,
        locationAddress: appointmentsTable.locationAddress,
        closerUsername: usersTable.username,
        contactName: homeVisitsTable.contactName,
        hvacAge: homeVisitsTable.hvacAge,
        hvacBrand: homeVisitsTable.hvacBrand,
        hvacCondition: homeVisitsTable.hvacCondition,
        notes: homeVisitsTable.notes,
        neighborhoodName: neighborhoodsTable.name,
      })
      .from(appointmentsTable)
      .innerJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
      .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
      .where(
        and(
          eq(appointmentsTable.status, "scheduled"),
          gte(appointmentsTable.scheduledAt, reminderStart),
          lte(appointmentsTable.scheduledAt, reminderEnd),
        ),
      )
      .orderBy(appointmentsTable.scheduledAt);

    for (const appt of upcomingAppts) {
      if (!appt.closerUsername) continue;
      try {
        const timeStr = appt.scheduledAt.toLocaleString("en-US", {
          hour: "numeric",
          minute: "2-digit",
        });

        const addr = appt.locationAddress ?? "Unknown address";
        let body = `Your appointment at ${addr} starts at ${timeStr}.`;
        if (appt.contactName) body += `\nHomeowner: ${appt.contactName}`;

        // System summary from HVAC findings
        const hvacParts: string[] = [];
        if (appt.hvacAge) hvacParts.push(`${appt.hvacAge}yr old`);
        if (appt.hvacBrand) hvacParts.push(appt.hvacBrand);
        if (appt.hvacCondition) hvacParts.push(appt.hvacCondition);
        if (hvacParts.length > 0) body += `\nSystem: ${hvacParts.join(", ")}`;

        if (appt.notes) {
          const excerpt = appt.notes.length > 200 ? appt.notes.slice(0, 200) + "..." : appt.notes;
          body += `\n\nDoor notes: ${excerpt}`;
        }

        const dayKey = appt.scheduledAt.toISOString().slice(0, 10);
        await upsertSuggestion({
          type: "calendar_reminder",
          title: `Appt at ${timeStr}: ${appt.contactName ?? addr}`,
          body,
          repName: appt.closerUsername,
          priority: "high",
          dedupeKey: `calendar-reminder:${appt.id}:${dayKey}`,
          agentRunId: run.id,
          data: {
            appointmentId: appt.id,
            scheduledAt: appt.scheduledAt.toISOString(),
            address: addr,
            contactName: appt.contactName,
            hvacAge: appt.hvacAge,
            hvacBrand: appt.hvacBrand,
            hvacCondition: appt.hvacCondition,
            neighborhoodName: appt.neighborhoodName,
            reminderType: "2h_before",
          },
        });
        result.closerReminders++;
      } catch (err) {
        result.errors.push(`Reminder appt ${appt.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // --- 3. No-show detection (past scheduled_at + 2h, still 'scheduled') ---
    const noShowThreshold = new Date(now.getTime() - 2 * HOUR_MS);
    const noShowAppts = await db
      .select({
        id: appointmentsTable.id,
        scheduledAt: appointmentsTable.scheduledAt,
        locationAddress: appointmentsTable.locationAddress,
        closerUsername: usersTable.username,
        contactName: homeVisitsTable.contactName,
      })
      .from(appointmentsTable)
      .leftJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
      .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .where(
        and(
          eq(appointmentsTable.status, "scheduled"),
          lte(appointmentsTable.scheduledAt, noShowThreshold),
          gte(appointmentsTable.scheduledAt, new Date(now.getTime() - DAY_MS)), // only last 24h
        ),
      )
      .orderBy(appointmentsTable.scheduledAt);

    for (const appt of noShowAppts) {
      try {
        const timeStr = appt.scheduledAt.toLocaleString("en-US", {
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
        });
        const addr = appt.locationAddress ?? "Unknown address";
        const body = `Appointment at ${addr} was scheduled for ${timeStr} (over 2h ago) and is still marked "scheduled". Did it happen?`;

        // Find manager
        const [manager] = await db
          .select({ username: usersTable.username })
          .from(usersTable)
          .where(and(eq(usersTable.role, "manager"), isNull(usersTable.deactivatedAt)))
          .limit(1);

        // Card to manager
        await upsertSuggestion({
          type: "calendar_alert",
          title: `No-show check: ${addr}`,
          body,
          repName: manager?.username ?? null,
          priority: "high",
          dedupeKey: `calendar-noshow:${appt.id}`,
          agentRunId: run.id,
          data: {
            appointmentId: appt.id,
            scheduledAt: appt.scheduledAt.toISOString(),
            address: addr,
            contactName: appt.contactName,
            alertType: "noshow",
          },
        });

        // Card to closer if assigned
        if (appt.closerUsername) {
          await upsertSuggestion({
            type: "calendar_alert",
            title: `Did this happen? ${addr}`,
            body,
            repName: appt.closerUsername,
            priority: "normal",
            dedupeKey: `calendar-noshow:${appt.id}:closer`,
            agentRunId: run.id,
            data: {
              appointmentId: appt.id,
              scheduledAt: appt.scheduledAt.toISOString(),
              address: addr,
              contactName: appt.contactName,
              alertType: "noshow",
            },
          });
        }
        result.noShowAlerts++;
      } catch (err) {
        result.errors.push(`No-show appt ${appt.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // --- 4. Job stage reminders (site_survey / installation in next 24h) ---
    // Remind the owning closer about upcoming survey/install appointments.
    const stageReminderEnd = new Date(now.getTime() + DAY_MS);
    const upcomingStages = await db
      .select({
        id: jobStagesTable.id,
        appointmentId: jobStagesTable.appointmentId,
        stageType: jobStagesTable.stageType,
        scheduledAt: jobStagesTable.scheduledAt,
        locationAddress: appointmentsTable.locationAddress,
        contactName: homeVisitsTable.contactName,
        ownerUsername: usersTable.username,
        ownerFirstName: usersTable.firstName,
        ownerLastName: usersTable.lastName,
      })
      .from(jobStagesTable)
      .innerJoin(appointmentsTable, eq(jobStagesTable.appointmentId, appointmentsTable.id))
      .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .innerJoin(usersTable, eq(jobStagesTable.ownerUserId, usersTable.id))
      .where(
        and(
          eq(jobStagesTable.status, "scheduled"),
          gte(jobStagesTable.scheduledAt, now),
          lte(jobStagesTable.scheduledAt, stageReminderEnd),
        ),
      )
      .orderBy(jobStagesTable.scheduledAt);

    const STAGE_LABEL: Record<string, string> = {
      site_survey: "Site Survey",
      installation: "Installation",
    };

    for (const st of upcomingStages) {
      if (!st.ownerUsername) continue;
      try {
        const timeStr = st.scheduledAt.toLocaleString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
        const addr = st.locationAddress ?? "Unknown address";
        const label = STAGE_LABEL[st.stageType] ?? st.stageType;
        const ownerName = `${st.ownerFirstName} ${st.ownerLastName?.[0] ?? ""}.`;
        let body = `${label} at ${addr} is scheduled for ${timeStr}.`;
        if (st.contactName) body += `\nHomeowner: ${st.contactName}`;
        body += `\nOwner: ${ownerName}`;

        await upsertSuggestion({
          type: "stage_reminder",
          title: `${label}: ${st.contactName ?? addr}`,
          body,
          repName: st.ownerUsername,
          priority: "normal",
          dedupeKey: `stage-reminder:${st.id}`,
          agentRunId: run.id,
          actionUrl: "/jobs",
          data: {
            stageId: st.id,
            appointmentId: st.appointmentId,
            stageType: st.stageType,
            scheduledAt: st.scheduledAt.toISOString(),
            address: addr,
            contactName: st.contactName,
            actionUrl: "/jobs",
            alertType: "stage_reminder",
          },
        });
        result.stageReminders++;
      } catch (err) {
        result.errors.push(`Stage reminder ${st.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // --- 5. Job stage overdue (scheduled past + 2h, not completed) ---
    // Rep gets a reminder. Manager gets a high-priority alert if overdue > 24h.
    const overdueThreshold = new Date(now.getTime() - 2 * HOUR_MS);
    const managerAlertThreshold = new Date(now.getTime() - DAY_MS);
    const overdueStages = await db
      .select({
        id: jobStagesTable.id,
        appointmentId: jobStagesTable.appointmentId,
        stageType: jobStagesTable.stageType,
        scheduledAt: jobStagesTable.scheduledAt,
        locationAddress: appointmentsTable.locationAddress,
        contactName: homeVisitsTable.contactName,
        ownerUsername: usersTable.username,
      })
      .from(jobStagesTable)
      .innerJoin(appointmentsTable, eq(jobStagesTable.appointmentId, appointmentsTable.id))
      .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .innerJoin(usersTable, eq(jobStagesTable.ownerUserId, usersTable.id))
      .where(
        and(
          eq(jobStagesTable.status, "scheduled"),
          lt(jobStagesTable.scheduledAt, overdueThreshold),
        ),
      )
      .orderBy(jobStagesTable.scheduledAt);

    const [stageManager] = await db
      .select({ username: usersTable.username })
      .from(usersTable)
      .where(and(eq(usersTable.role, "manager"), isNull(usersTable.deactivatedAt)))
      .limit(1);

    for (const st of overdueStages) {
      try {
        const timeStr = st.scheduledAt.toLocaleString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
        const addr = st.locationAddress ?? "Unknown address";
        const label = STAGE_LABEL[st.stageType] ?? st.stageType;
        const isSeverelyOverdue = st.scheduledAt < managerAlertThreshold;

        // Reminder to the owning rep (normal priority)
        if (st.ownerUsername) {
          let repBody = `Your ${label} at ${addr} was scheduled for ${timeStr} and hasn't been marked complete.`;
          if (st.contactName) repBody += `\nHomeowner: ${st.contactName}`;
          await upsertSuggestion({
            type: "stage_overdue",
            title: `Overdue: ${label} — ${st.contactName ?? addr}`,
            body: repBody,
            repName: st.ownerUsername,
            priority: "normal",
            dedupeKey: `stage-overdue:${st.id}:rep`,
            agentRunId: run.id,
            actionUrl: "/jobs",
            data: {
              stageId: st.id,
              appointmentId: st.appointmentId,
              stageType: st.stageType,
              scheduledAt: st.scheduledAt.toISOString(),
              address: addr,
              contactName: st.contactName,
              actionUrl: "/jobs",
              alertType: "stage_overdue",
            },
          });
        }

        // High-priority manager alert only if severely overdue (> 24h past)
        if (isSeverelyOverdue && stageManager) {
          let mgrBody = `${label} at ${addr} was scheduled for ${timeStr} — over 24h overdue and still not complete.`;
          if (st.contactName) mgrBody += `\nHomeowner: ${st.contactName}`;
          await upsertSuggestion({
            type: "stage_overdue",
            title: `OVERDUE ${label}: ${st.contactName ?? addr}`,
            body: mgrBody,
            repName: stageManager.username,
            priority: "high",
            dedupeKey: `stage-overdue:${st.id}:mgr`,
            agentRunId: run.id,
            actionUrl: "/jobs",
            data: {
              stageId: st.id,
              appointmentId: st.appointmentId,
              stageType: st.stageType,
              scheduledAt: st.scheduledAt.toISOString(),
              address: addr,
              contactName: st.contactName,
              actionUrl: "/jobs",
              alertType: "stage_overdue",
            },
          });
        }
        result.stageOverdueAlerts++;
      } catch (err) {
        result.errors.push(`Stage overdue ${st.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    await db
      .update(agentRunsTable)
      .set({
        status: "completed",
        finishedAt: new Date(),
        output: {
          unassignedAlerts: result.unassignedAlerts,
          closerReminders: result.closerReminders,
          noShowAlerts: result.noShowAlerts,
          stageReminders: result.stageReminders,
          stageOverdueAlerts: result.stageOverdueAlerts,
          errors: result.errors,
        },
      })
      .where(eq(agentRunsTable.id, run.id));
  } catch (err) {
    await db
      .update(agentRunsTable)
      .set({
        status: "failed",
        finishedAt: new Date(),
        error: err instanceof Error ? err.message : String(err),
      })
      .where(eq(agentRunsTable.id, run.id));
    result.errors.push(err instanceof Error ? err.message : String(err));
  }

  return result;
}

/**
 * Weekly load balancing summary (Monday cron only).
 * Posts a summary card to the manager with each rep's appointment count.
 */
export async function runWeeklyLoadBalance(now: Date = new Date()): Promise<{
  reps: Array<{ username: string; firstName: string; lastName: string; apptCount: number; status: string }>;
  summary: string;
}> {
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay());
  const weekEnd = new Date(weekStart.getTime() + 7 * DAY_MS);

  const reps = await db
    .select({
      id: usersTable.id,
      username: usersTable.username,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
    })
    .from(usersTable)
    .where(and(eq(usersTable.role, "rep"), isNull(usersTable.deactivatedAt)));

  const repStats: Array<{
    username: string;
    firstName: string;
    lastName: string;
    apptCount: number;
    availWindows: number;
    status: string;
  }> = [];

  for (const rep of reps) {
    const [count] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(appointmentsTable)
      .where(
        and(
          eq(appointmentsTable.closerUserId, rep.id),
          eq(appointmentsTable.status, "scheduled"),
          gte(appointmentsTable.scheduledAt, weekStart),
          lte(appointmentsTable.scheduledAt, weekEnd),
        ),
      );

    const availCount = await db
      .select({ id: repAvailabilityTable.id })
      .from(repAvailabilityTable)
      .where(
        and(
          eq(repAvailabilityTable.userId, rep.id),
          gte(repAvailabilityTable.dayOfWeek, weekStart.getDay()),
        ),
      );

    const apptCount = count?.count ?? 0;
    const availWindows = availCount.length;
    let status = "balanced";
    if (apptCount > availWindows * 2 && availWindows > 0) status = "overbooked";
    else if (apptCount === 0) status = "underbooked";

    repStats.push({ ...rep, apptCount, availWindows, status });
  }

  const [manager] = await db
    .select({ username: usersTable.username })
    .from(usersTable)
    .where(and(eq(usersTable.role, "manager"), isNull(usersTable.deactivatedAt)))
    .limit(1);

  const [run] = await db
    .insert(agentRunsTable)
    .values({
      eventType: "calendar_weekly_balance",
      eventId: `calendar-weekly:${now.toISOString()}`,
      status: "completed",
      startedAt: now,
      finishedAt: new Date(),
    })
    .returning();

  let summary = `Weekly load balance (${weekStart.toLocaleDateString()} - ${weekEnd.toLocaleDateString()}):\n`;
  for (const rep of repStats) {
    summary += `  ${rep.firstName} ${rep.lastName[0]}.: ${rep.apptCount} appts (${rep.status})\n`;
  }

  if (manager) {
    await upsertSuggestion({
      type: "calendar_alert",
      title: "Weekly Load Balance",
      body: summary,
      repName: manager.username,
      priority: "normal",
      dedupeKey: `calendar-weekly:${weekStart.toISOString().slice(0, 10)}`,
      agentRunId: run.id,
      data: {
        weekStart: weekStart.toISOString(),
        weekEnd: weekEnd.toISOString(),
        reps: repStats,
        alertType: "weekly_balance",
      },
    });
  }

  return { reps: repStats, summary };
}
