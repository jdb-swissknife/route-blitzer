import { pool } from "@workspace/db";
import type { PoolClient } from "pg";
import {
  fingerprint,
  initialPollState,
  type ImportedAppointment,
  type PollState,
  type PollStore,
} from "./repcard-polling";
export type FieldIdentity = { userId: number; teamId: number };
type MappingOptions = {
  /** Bind to the existing intake Field identity resolver when authorized; never guess names. */
  resolveUser: (identity: {
    id: number;
    email?: string | null;
  }) => Promise<FieldIdentity | null>;
  /** Bind ONLY empirically confirmed status values. Unknown/null must return unknown. */
  mapStatus: (value: unknown) => string;
  missingAfter?: number;
};
/** Field-owned projection, inbound-only. No visits/homes/contact-status writes. */
export class PostgresCalendarPollStore implements PollStore {
  private client: PoolClient | null = null;
  private busy = false;
  constructor(private mapping: MappingOptions) {}
  async exclusive<T>(fn: () => Promise<T>): Promise<T | null> {
    if (this.busy) return null;
    this.busy = true;
    let client: PoolClient | undefined;
    let locked = false;
    try {
      client = await pool.connect();
      locked = (
        await client.query(
          "select pg_try_advisory_lock(20261130,907246) as locked",
        )
      ).rows[0].locked;
      if (!locked) return null;
      this.client = client;
      return await fn();
    } finally {
      this.client = null;
      try {
        if (locked && client)
          await client.query("select pg_advisory_unlock(20261130,907246)");
      } finally {
        client?.release();
        this.busy = false;
      }
    }
  }
  async load(): Promise<PollState> {
    const r = await (this.client ?? pool).query(
      `select state from field_calendar_poll_state where id='appointments'`,
    );
    return r.rows[0]?.state ?? initialPollState();
  }
  async save(state: PollState) {
    await (this.client ?? pool).query(
      `insert into field_calendar_poll_state(id,state)values('appointments',$1::jsonb)on conflict(id)do update set state=excluded.state`,
      [JSON.stringify(state)],
    );
  }
  private async active(
    identity: FieldIdentity | null,
  ): Promise<FieldIdentity | null> {
    if (!identity) return null;
    const r = await this.client!.query(
      `select 1 from team_memberships m join users u on u.id=m.user_id where m.team_id=$1 and m.user_id=$2 and m.status='active' and u.deactivated_at is null`,
      [identity.teamId, identity.userId],
    );
    return r.rowCount ? identity : null;
  }
  async commit(
    rows: ImportedAppointment[],
    state: PollState,
    covering: boolean,
  ) {
    const c = this.client;
    if (!c) throw new Error("Poll lease required");
    await c.query("begin");
    try {
      for (const row of rows) {
        const previous = (
          await c.query(
            "select * from field_calendar_imports where repcard_id=$1 for update",
            [row.id],
          )
        ).rows[0];
        if (
          previous?.provider_updated_at &&
          row.updatedAt &&
          new Date(previous.provider_updated_at).getTime() >
            Date.parse(row.updatedAt)
        ) {
          await c.query(
            "update field_calendar_imports set missing_polls=0,needs_review=false,last_seen_at=now() where repcard_id=$1",
            [row.id],
          );
          continue;
        }
        const setter = await this.active(
          row.setter ? await this.mapping.resolveUser(row.setter) : null,
        );
        let closer = await this.active(
          row.closer ? await this.mapping.resolveUser(row.closer) : null,
        );
        const flags: string[] = [];
        if (!setter) flags.push("unmapped_setter");
        if (!closer) flags.push("unmapped_closer");
        if (setter && closer && setter.teamId !== closer.teamId) {
          flags.push("closer_team_mismatch");
          closer = null;
        }
        if (row.kind === "unmapped") flags.push("unmapped_calendar");
        if (
          previous?.setter_user_id &&
          setter &&
          previous.setter_user_id !== setter.userId
        )
          flags.push("setter_changed_review");
        if (previous?.team_id && setter && previous.team_id !== setter.teamId)
          flags.push("setter_team_changed_review");
        const mappedStatus = this.mapping.mapStatus(row.status);
        const status = [
          "scheduled",
          "cancelled",
          "completed",
          "no_show",
          "rescheduled",
          "closed_won",
          "lost",
        ].includes(mappedStatus)
          ? mappedStatus
          : "unknown";
        if (status === "unknown") flags.push("unmapped_status");
        const hash = fingerprint({ row, setter, closer, status, flags });
        let appointmentId = previous?.appointment_id ?? null;
        const originalSetter =
          previous?.setter_user_id ?? setter?.userId ?? null;
        const team = previous?.team_id ?? setter?.teamId ?? null;
        if (previous?.fingerprint !== hash) {
          const kind =
            flags.includes("setter_changed_review") ||
            flags.includes("setter_team_changed_review") ||
            !setter
              ? "unmapped"
              : row.kind;

          const address =
            typeof row.payload.appointmentLocation === "string"
              ? row.payload.appointmentLocation
              : null;
          const notes =
            typeof row.payload.notes === "string" ? row.payload.notes : null;
          if (appointmentId) {
            const old =
              // Import -> appointment is also the callback-conversion lock order.
              // Read local lifecycle state only after acquiring this row lock:
              // a waiting UPDATE must not apply a pre-reschedule snapshot.
              (
                await c.query(
                  "select * from appointments where id=$1 for update",
                  [appointmentId],
                )
              ).rows[0];
            const priorPayload = previous.payload as Record<string, unknown>;
            const same = (key: string) =>
              fingerprint(priorPayload[key] ?? null) ===
              fingerprint(row.payload[key] ?? null);
            // A local conversion is not reverted by an unchanged callback poll.
            // Real source changes still update their corresponding fields.
            const local = previous.locally_booked && old;
            const finalKind =
              local &&
              kind === "callback" &&
              previous.calendar_id === row.calendarId
                ? "appointment"
                : kind;
            const finalStart =
              local && same("startAt")
                ? new Date(old.scheduled_at).toISOString()
                : row.startAt;
            const finalCloser =
              local && same("closer") && same("closerId")
                ? old.closer_user_id
                : (closer?.userId ?? null);
            // The provider keeps its unique original projection. A locally
            // superseded appointment is history, not a second active booking;
            // subsequent provider edits are retained there, never re-activate it
            // or silently overwrite the separately scheduled local successor.
            const finalStatus = old?.rescheduled_to_appointment_id
              ? "rescheduled"
              : local && same("status")
                ? old.status
                : status;
            const finalDuration =
              local && same("durationTime") && same("startAt") && same("endAt")
                ? old.duration_minutes
                : row.durationMinutes;
            const reminderChanged =
              !old ||
              new Date(old.scheduled_at).toISOString() !== finalStart ||
              old.closer_user_id !== finalCloser ||
              old.calendar_kind !== finalKind ||
              old.status !== finalStatus ||
              previous.calendar_id !== row.calendarId;
            await c.query(
              "update appointments set calendar_kind=$2,closer_user_id=$3,scheduled_at=$4,duration_minutes=$5,status=$6,location_address=$7,notes=$8,outcome_notes=$9,updated_at=now() where id=$1",
              [
                appointmentId,
                finalKind,
                finalCloser,
                finalStart,
                finalDuration,
                finalStatus,
                address,
                notes,
                typeof row.outcome === "string" ? row.outcome : null,
              ],
            );
            if (reminderChanged)
              await c.query(
                `update agent_suggestions set status='dismissed',dismissed_at=now(),data=coalesce(data,'{}'::jsonb)||'{"scheduleInvalidated":true}'::jsonb where type='calendar_reminder' and status in ('unread','read') and data->>'appointmentId'=$1`,
                [String(appointmentId)],
              );
          } else if (setter && kind !== "unmapped") {
            const result = await c.query(
              "insert into appointments(calendar_kind,closer_user_id,scheduled_at,duration_minutes,status,location_address,notes,outcome_notes,created_by_user_id)values($1,$2,$3,$4,$5,$6,$7,$8,$9)returning id",
              [
                kind,
                closer?.userId ?? null,
                row.startAt,
                row.durationMinutes,
                status,
                address,
                notes,
                typeof row.outcome === "string" ? row.outcome : null,
                originalSetter,
              ],
            );
            appointmentId = result.rows[0].id;
          }
          await c.query(
            `insert into field_calendar_imports(repcard_id,appointment_id,team_id,setter_user_id,closer_user_id,calendar_id,kind,payload,fingerprint,timezone,flags,provider_updated_at)values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11::jsonb,$12)on conflict(repcard_id)do update set appointment_id=excluded.appointment_id,team_id=excluded.team_id,setter_user_id=excluded.setter_user_id,closer_user_id=excluded.closer_user_id,calendar_id=excluded.calendar_id,kind=excluded.kind,payload=excluded.payload,fingerprint=excluded.fingerprint,timezone=excluded.timezone,flags=excluded.flags,provider_updated_at=excluded.provider_updated_at,missing_polls=0,needs_review=false,last_seen_at=now()`,
            [
              row.id,
              appointmentId,
              team,
              originalSetter,
              closer?.userId ?? null,
              row.calendarId,
              row.kind,
              JSON.stringify(row.payload),
              hash,
              row.timezone,
              JSON.stringify(flags),
              row.updatedAt,
            ],
          );
        } else
          await c.query(
            "update field_calendar_imports set missing_polls=0,needs_review=false,last_seen_at=now() where repcard_id=$1",
            [row.id],
          );
      }
      // Absence is not deletion. The poller permits this ONLY after complete successful
      // covering rescans, never capped pages, incremental windows or failed requests.
      if (covering)
        await c.query(
          `update field_calendar_imports set missing_polls=missing_polls+1,needs_review=(missing_polls+1 >= $2)where not(repcard_id=any($1::int[]))`,
          [rows.map((r) => r.id), Math.max(1, this.mapping.missingAfter ?? 3)],
        );
      await this.save(state);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback");
      throw e;
    }
  }
}
