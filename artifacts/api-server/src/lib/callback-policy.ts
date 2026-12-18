export function creditFor(
  setterUserId: number | null,
  closerUserId: number | null,
) {
  if (setterUserId && setterUserId === closerUserId)
    return [{ userId: setterUserId, role: "self_gen", creditPercent: 100 }];
  return [
    setterUserId
      ? { userId: setterUserId, role: "setter", creditPercent: null }
      : null,
    closerUserId
      ? { userId: closerUserId, role: "closer", creditPercent: null }
      : null,
  ].filter((r): r is NonNullable<typeof r> => !!r);
}
export function reminderPlan(
  row: {
    kind: CalendarKind;
    setterUserId: number | null;
    closerUserId: number | null;
    status: string;
    scheduledAt: Date;
  },
  leadMinutes = 30,
) {
  if (row.status !== "scheduled" || row.kind === "unmapped") return null;
  const userId = row.kind === "callback" ? row.setterUserId : row.closerUserId;
  return userId
    ? {
        userId,
        role: row.kind === "callback" ? "setter" : "closer",
        dueAt: new Date(row.scheduledAt.getTime() - leadMinutes * 60_000),
      }
    : null;
}
export type CalendarKind = "callback" | "appointment" | "unmapped";
/** Null is deliberately a read-time legacy projection, never a backfill. */
export function calendarKind(
  kind: string | null,
  visitOutcome?: string | null,
): CalendarKind {
  if (kind === "callback" || kind === "unmapped" || kind === "appointment") {
    return kind;
  }
  // Additive MindVault types occupy the closer calendar like appointments.
  if (
    kind === "discovery_15m" ||
    kind === "paid_audit_60m" ||
    kind === "audit_followup_30m"
  ) {
    return "appointment";
  }
  return visitOutcome === "callback" ? "callback" : "appointment";
}
export function callbackOwner(row: {
  setterUserId: number | null;
  createdByUserId: number;
}): number {
  return row.setterUserId ?? row.createdByUserId;
}
