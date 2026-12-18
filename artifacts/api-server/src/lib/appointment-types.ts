/**
 * MindVault / Pulsia Field appointment types.
 *
 * HomeRun Network keeps the legacy calendar_kind values (`appointment`,
 * `callback`, `unmapped`) and the historical 90-minute default. The four
 * MindVault types below are additive and only change duration when the
 * client asks for them (or stores them on calendar_kind).
 */

export const LEGACY_APPOINTMENT_DURATION_MINUTES = 90;

export const MINDVAULT_APPOINTMENT_TYPES = [
  "discovery_15m",
  "paid_audit_60m",
  "audit_followup_30m",
  "callback",
] as const;

export type MindVaultAppointmentType =
  (typeof MINDVAULT_APPOINTMENT_TYPES)[number];

export const MINDVAULT_APPOINTMENT_TYPE_DURATION: Record<
  MindVaultAppointmentType,
  number
> = {
  discovery_15m: 15,
  paid_audit_60m: 60,
  audit_followup_30m: 30,
  callback: 15,
};

export const MINDVAULT_APPOINTMENT_TYPE_LABEL: Record<
  MindVaultAppointmentType,
  string
> = {
  discovery_15m: "15-min Discovery Call",
  paid_audit_60m: "1-hr $1,000 Paid Audit (Zoom)",
  audit_followup_30m: "Audit Report Follow-up Call",
  callback: "Door Callback",
};

export const LEGACY_CALENDAR_KINDS = [
  "appointment",
  "callback",
  "unmapped",
] as const;

export function isMindVaultAppointmentType(
  value: string | null | undefined,
): value is MindVaultAppointmentType {
  return (
    !!value &&
    (MINDVAULT_APPOINTMENT_TYPES as readonly string[]).includes(value)
  );
}

export function isLegacyCalendarKind(
  value: string | null | undefined,
): boolean {
  return (
    !!value && (LEGACY_CALENDAR_KINDS as readonly string[]).includes(value)
  );
}

/** Stored calendar_kind for a requested type, preserving HRN values. */
export function calendarKindForAppointmentType(
  appointmentType: string | null | undefined,
  visitOutcome?: string | null,
): string {
  if (appointmentType === "callback") return "callback";
  if (
    isMindVaultAppointmentType(appointmentType) &&
    appointmentType !== "callback"
  ) {
    return appointmentType;
  }
  if (appointmentType === "appointment" || appointmentType === "unmapped") {
    return appointmentType;
  }
  return visitOutcome === "callback" ? "callback" : "appointment";
}

export function appointmentTypeFromStored(input: {
  calendarKind?: string | null;
  visitOutcome?: string | null;
}): string {
  if (isMindVaultAppointmentType(input.calendarKind)) return input.calendarKind;
  if (input.calendarKind === "appointment") return "appointment";
  if (input.calendarKind === "callback" || input.visitOutcome === "callback") {
    return "callback";
  }
  return input.calendarKind && input.calendarKind !== "unmapped"
    ? input.calendarKind
    : "appointment";
}

export function resolveDurationMinutes(input: {
  durationMinutes?: number | null;
  appointmentType?: string | null;
  calendarKind?: string | null;
  visitOutcome?: string | null;
}): number {
  if (
    typeof input.durationMinutes === "number" &&
    Number.isFinite(input.durationMinutes) &&
    input.durationMinutes > 0
  ) {
    return input.durationMinutes;
  }
  if (isMindVaultAppointmentType(input.appointmentType)) {
    return MINDVAULT_APPOINTMENT_TYPE_DURATION[input.appointmentType];
  }
  if (
    isMindVaultAppointmentType(input.calendarKind) &&
    input.calendarKind !== "callback"
  ) {
    return MINDVAULT_APPOINTMENT_TYPE_DURATION[input.calendarKind];
  }
  // Legacy HRN callback/appointment rows keep the historical 90-minute default
  // unless the client sent durationMinutes or a MindVault appointmentType.
  return LEGACY_APPOINTMENT_DURATION_MINUTES;
}

export function appointmentEndsAt(
  startsAt: Date,
  durationMinutes: number,
): Date {
  return new Date(startsAt.getTime() + durationMinutes * 60_000);
}

/** Half-open overlap: touching endpoints (back-to-back) do not conflict. */
export function windowsOverlap(
  existingStart: Date,
  existingEnd: Date,
  newStart: Date,
  newEnd: Date,
): boolean {
  return existingStart < newEnd && existingEnd > newStart;
}
