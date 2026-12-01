import { and, eq, sql, inArray } from "drizzle-orm";
import {
  db,
  appointmentsTable as a,
  homeVisitsTable as v,
  usersTable as u,
  agentSuggestionsTable as s,
} from "@workspace/db";
import { calendarKind, callbackOwner, reminderPlan } from "./callback-policy";
import { suggestionBus } from "./suggestion-bus";
import { importContactName, importTimezone } from "./calendar-queries";

export function reminderLeadMinutes(): number {
  const value = Number(process.env.FIELD_REMINDER_LEAD_MINUTES ?? 30);
  return Number.isFinite(value) && value >= 0 && value <= 1440 ? value : 30;
}
/** Persistent dedupe includes instant, recipient and role. Identical polls/checks never publish twice. */
export async function runScheduleReminders(
  runId: number,
  now: Date,
): Promise<number> {
  const appointments = await db
    .select({
      id: a.id,
      visitId: v.id,
      kind: a.calendarKind,
      outcome: v.outcome,
      setterUserId: v.repUserId,
      createdByUserId: a.createdByUserId,
      closerUserId: a.closerUserId,
      status: a.status,
      scheduledAt: a.scheduledAt,
      address: a.locationAddress,
      contactName: sql<
        string | null
      >`coalesce(${v.contactName},${importContactName})`,
      notes: sql<string | null>`coalesce(${v.notes},${a.notes})`,
      timezone: importTimezone,
    })
    .from(a)
    .leftJoin(v, eq(a.homeVisitId, v.id));
  const visits = await db
    .select()
    .from(v)
    .where(
      and(
        eq(v.outcome, "callback"),
        sql`${v.nextActionDate} is not null`,
        sql`not exists(select 1 from appointments where home_visit_id = ${v.id})`,
      ),
    );
  const rows = [
    ...appointments.map((row) => ({
      ...row,
      kind: calendarKind(row.kind, row.outcome),
      setterUserId: callbackOwner(row),
    })),
    ...visits.map((row) => ({
      id: null,
      visitId: row.id,
      kind: "callback" as const,
      setterUserId: row.repUserId,
      closerUserId: null,
      status: "scheduled",
      scheduledAt: row.nextActionDate!,
      address: row.streetAddress,
      contactName: row.contactName,
      notes: row.notes,
      timezone: "UTC",
    })),
  ];
  const plans = rows.flatMap((row) => {
    const plan = reminderPlan(row, reminderLeadMinutes());
    if (!plan) return [];
    return [
      {
        row,
        plan,
        key: `field-reminder:${row.id ? "a" + row.id : "v" + row.visitId}:${row.scheduledAt.toISOString()}:${plan.userId}:${plan.role}`,
      },
    ];
  });
  const valid = new Set(
    plans.filter((p) => now < p.row.scheduledAt).map((p) => p.key),
  );
  const stale = (
    await db
      .select({ id: s.id, dedupeKey: s.dedupeKey, data: s.data })
      .from(s)
      .where(
        and(
          eq(s.type, "calendar_reminder"),
          inArray(s.status, ["unread", "read"]),
        ),
      )
  ).filter((card) => {
    const d = card.data as Record<string, unknown> | null;
    if (d?.managedSchedule === true) return !valid.has(card.dedupeKey ?? "");
    // Guard old callback-as-closer cards and legacy time/role changes too.
    if (typeof d?.appointmentId === "number") {
      const row = rows.find((r) => r.id === d.appointmentId);
      return (
        !row ||
        row.kind !== "appointment" ||
        row.status !== "scheduled" ||
        d.scheduledAt !== row.scheduledAt.toISOString()
      );
    }
    return false;
  });
  if (stale.length)
    await db
      .update(s)
      .set({
        status: "dismissed",
        dismissedAt: now,
        data: sql`coalesce(${s.data},'{}'::jsonb) || '{"scheduleInvalidated":true}'::jsonb`,
      })
      .where(
        inArray(
          s.id,
          stale.map((r) => r.id),
        ),
      );
  let count = 0;
  for (const { row, plan, key } of plans) {
    if (now < plan.dueAt || now >= row.scheduledAt) continue;
    const [user] = await db
      .select({ username: u.username })
      .from(u)
      .where(and(eq(u.id, plan.userId), sql`${u.deactivatedAt} is null`))
      .limit(1);
    if (!user) continue;
    const [card] = await db
      .insert(s)
      .values({
        type: "calendar_reminder",
        title:
          row.kind === "callback"
            ? "Callback reminder"
            : "Appointment reminder",
        body: [
          row.contactName,
          row.address,
          row.scheduledAt.toLocaleString("en-US", {
            timeZone: row.timezone ?? "UTC",
            timeZoneName: "short",
          }) +
            " · " +
            (row.timezone ?? "UTC"),
          row.notes,
        ]
          .filter(Boolean)
          .join("\n"),
        repName: user.username,
        priority: "high",
        dedupeKey: key,
        agentRunId: runId,
        source: "agent",
        actionUrl: "/calendar",
        data: {
          managedSchedule: true,
          callbackOnly: row.kind === "callback",
          appointmentId: row.id,
          callbackVisitId: row.kind === "callback" ? row.visitId : null,
          scheduledAt: row.scheduledAt.toISOString(),
          recipientUserId: plan.userId,
          role: plan.role,
          leadMinutes: reminderLeadMinutes(),
        },
      })
      .onConflictDoUpdate({
        target: s.dedupeKey,
        set: {
          status: "unread",
          dismissedAt: null,
          data: sql`excluded.data`,
          agentRunId: runId,
        },
        setWhere: sql`${s.status}='dismissed' and ${s.data}->>'scheduleInvalidated'='true'`,
      })
      .returning();
    if (card) {
      suggestionBus.publish(card);
      count++;
    }
  }
  return count;
}
