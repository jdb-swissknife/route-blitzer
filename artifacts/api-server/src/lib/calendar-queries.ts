import { sql, type SQL } from "drizzle-orm";
import { appointmentsTable, homeVisitsTable } from "@workspace/db";
// Keep the provider ID linked to its original projection. Local reschedules
// inherit ownership through the existing predecessor chain, never by cloning
// or moving the unique provider link. UNION also terminates malformed cycles.
export const importSourceAppointmentId = sql<
  number | null
>`(with recursive lineage(id) as (
  select ${appointmentsTable.id}
  union select parent.id from appointments parent join lineage child on parent.rescheduled_to_appointment_id=child.id
) select i.appointment_id from field_calendar_imports i join lineage on lineage.id=i.appointment_id limit 1)`;
/** Canonical tenant, including inherited imported ownership. NULL is unresolved. */
export const appointmentOwningTeam = sql<
  number | null
>`case when ${importSourceAppointmentId} is not null then
  (select team_id from field_calendar_imports where appointment_id=${importSourceAppointmentId})
  else (select case when v.blitz_campaign_id is not null then
    (select team_id from blitz_campaigns where id=v.blitz_campaign_id)
    else (select t.id from teams t join workspaces w on w.id=t.workspace_id where w.slug='route-erica' and t.slug='route-erica-sales') end
    from (select ${appointmentsTable.homeVisitId} as visit_id) ref left join home_visits v on v.id=ref.visit_id) end`;
/** Shared by team grid, counts, access and reminders. Null stays read-only legacy. */
export const effectiveCalendarKind = sql<string>`coalesce(${appointmentsTable.calendarKind}, (select case when outcome = 'callback' then 'callback' else 'appointment' end from home_visits where id = ${appointmentsTable.homeVisitId}), 'appointment')`;
/** Real closer appointments, including additive MindVault types stored on calendar_kind. */
export const realAppointmentCondition = sql`${effectiveCalendarKind} NOT IN ('callback', 'unmapped')`;
export const callbackCondition = sql`${effectiveCalendarKind} = 'callback'`;
export const setterOwner = sql<number>`coalesce(${homeVisitsTable.repUserId}, ${appointmentsTable.createdByUserId})`;
export const knownSetterUserId = sql<
  number | null
>`coalesce(${homeVisitsTable.repUserId}, (select setter_user_id from field_calendar_imports where appointment_id=${importSourceAppointmentId}))`;
export const importContactName = sql<
  string | null
>`(select payload->'contact'->>'fullName' from field_calendar_imports where appointment_id = ${importSourceAppointmentId})`;
export const importTimezone = sql<
  string | null
>`(select timezone from field_calendar_imports where appointment_id = ${importSourceAppointmentId})`;
export function importedTeam(teamId: number | undefined) {
  return teamId
    ? sql`exists(select 1 from field_calendar_imports where appointment_id=${importSourceAppointmentId} and team_id=${teamId})`
    : sql`false`;
}
export function appointmentTenantScope(
  teamId: number | undefined,
  nativeScope?: SQL,
) {
  return sql`((${importSourceAppointmentId} is null and ${nativeScope ?? sql`true`}) or ${importedTeam(teamId)})`;
}
