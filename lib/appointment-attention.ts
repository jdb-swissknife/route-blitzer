// Derived attention, never a lifecycle/status mutation or a no-show assertion.
export interface AppointmentTiming {
  scheduledAt: string | Date;
  durationMinutes: number;
  status: string;
  closerUserId: number | null;
}
export type AppointmentAttentionState = 'upcoming' | 'due_soon' | 'late' | 'overdue' | 'invalid_time';
export interface AppointmentAttention {
  state: AppointmentAttentionState;
  label: string;
  needsAttention: boolean;
  unassigned: boolean;
  scheduledEndAt: string | null;
}
export function appointmentAttention(a: AppointmentTiming, now = Date.now()): AppointmentAttention | null {
  if (a.status !== 'scheduled') return null;
  const start = new Date(a.scheduledAt).getTime();
  const duration = Number.isFinite(a.durationMinutes) && a.durationMinutes > 0 && a.durationMinutes <= 480 ? a.durationMinutes : 90;
  const end = start + duration * 60_000;
  const unassigned = a.closerUserId === null;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { state:'invalid_time', label:'Check scheduled time', needsAttention:true, unassigned, scheduledEndAt:null };
  const state = now >= end ? 'overdue' : now >= start ? 'late' : start - now <= 2 * 3_600_000 ? 'due_soon' : 'upcoming';
  return { state, label: state === 'overdue' ? 'Overdue — outcome not recorded' : state === 'late' ? 'Late — start time has passed' : state === 'due_soon' ? 'Starting within 2 hours' : 'Upcoming',
    needsAttention: state === 'overdue' || state === 'late' || unassigned, unassigned, scheduledEndAt:new Date(end).toISOString() };
}
export function appointmentAttentionCounts(rows: AppointmentTiming[], now = Date.now()) {
  const result = { overdue:0, late:0, dueSoon:0, unassigned:0, needsAttention:0, invalidTime:0, asOf:new Date(now).toISOString() };
  for (const row of rows) {
    const a = appointmentAttention(row, now); if (!a) continue;
    if (a.state === 'overdue') result.overdue++;
    if (a.state === 'late') result.late++;
    if (a.state === 'due_soon') result.dueSoon++;
    if (a.state === 'invalid_time') result.invalidTime++;
    if (a.unassigned) result.unassigned++;
    if (a.needsAttention) result.needsAttention++;
  }
  return result;
}
