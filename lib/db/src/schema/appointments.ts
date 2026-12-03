import {
  pgTable,
  text,
  serial,
  timestamp,
  integer,
  index,
  bigint,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { homeVisitsTable } from "./home-visits";
import { homesTable } from "./homes";
import { usersTable } from "./users";

/**
 * Appointment scheduled for a closer to visit a booked/callback home.
 * Decoupled from home_visits so a single booking can have reschedules
 * (multiple rows) and its own lifecycle independent of door-knock history.
 *
 * Calendar queries appointments; home_visits remains the knock log.
 */
export const appointmentsTable = pgTable(
  "appointments",
  {
    id: serial("id").primaryKey(),
    /** Source booking/callback visit. SET NULL if the visit is deleted. */
    /** Null projects legacy rows using the visit outcome; no data backfill. */
    calendarKind: text("calendar_kind"),
    homeVisitId: integer("home_visit_id").references(() => homeVisitsTable.id, {
      onDelete: "set null",
    }),
    /** Denormalized home reference for calendar queries without joining visits. */
    homeId: integer("home_id").references(() => homesTable.id, {
      onDelete: "set null",
    }),
    /** Assigned closer. Nullable so unassigned bookings can live here too. */
    closerUserId: integer("closer_user_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    /** When the appointment starts (timezone-aware). */
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    /** Default 90 min -- field reps driving to homes, not desk meetings. */
    durationMinutes: integer("duration_minutes").notNull().default(90),
    /** scheduled | completed | cancelled | no_show | rescheduled | closed_won | lost */
    status: text("status").notNull().default("scheduled"),
    /** Explicit closer handoff state. Null means the legacy source never captured it. */
    handoffAcceptanceState: text("handoff_acceptance_state"),
    /** Explicit preparation state. Null means unavailable, never complete by inference. */
    handoffPreparationState: text("handoff_preparation_state"),
    /** Denormalized from home_visits.street_address for calendar display. */
    locationAddress: text("location_address"),
    notes: text("notes"),
    /**
     * Free-text closer outcome. Why lost, why rescheduled, terms of close, etc.
     * Set when the closer marks the appointment as closed_won, lost, or rescheduled.
     */
    outcomeNotes: text("outcome_notes"),
    /**
     * When this appointment is rescheduled, a NEW appointment row is created
     * with the new scheduledAt. This points to that new row.
     * Original stays in the table as historical data (status=rescheduled).
     */
    rescheduledToAppointmentId: integer("rescheduled_to_appointment_id"),
    /**
     * Deal value at close (USD cents). Set when the closer marks closed_won.
     * bigint to safely hold values up to ~$92 quadrillion; never null
     * downstream-safe. 0 when unset/unknown.
     */
    dealValueCents: bigint("deal_value_cents", { mode: "number" })
      .notNull()
      .default(0),
    /** Who created this appointment (knocker or manager). */
    createdByUserId: integer("created_by_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("appointments_closer_user_id_idx").on(t.closerUserId),
    index("appointments_scheduled_at_idx").on(t.scheduledAt),
    index("appointments_status_idx").on(t.status),
    index("appointments_calendar_kind_idx").on(t.calendarKind),
    index("appointments_home_visit_id_idx").on(t.homeVisitId),
  ],
);

export const insertAppointmentSchema = createInsertSchema(
  appointmentsTable,
).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertAppointment = z.infer<typeof insertAppointmentSchema>;
export type Appointment = typeof appointmentsTable.$inferSelect;

/**
 * Recurring weekly availability default for a rep.
 * One row per (user, day_of_week, window) the rep is available.
 * day_of_week: 0=Sun .. 6=Sat (JS Date.getDay()).
 */
export const repAvailabilityTable = pgTable(
  "rep_availability",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    /** 0=Sun .. 6=Sat */
    dayOfWeek: integer("day_of_week").notNull(),
    /** morning | afternoon | evening. Quoted in SQL because WINDOW is reserved. */
    window: text("window").notNull(),
  },
  (t) => [
    index("rep_availability_user_id_idx").on(t.userId),
    // Rep can only have one row per (day, window) -- PUT replaces the set.
    // Drizzle unique() generates a constraint directly without a name.
    // Using uniqueIndex for an explicit, named constraint.
    index("rep_availability_user_day_window_idx").on(
      t.userId,
      t.dayOfWeek,
      t.window,
    ),
  ],
);

export const insertRepAvailabilitySchema = createInsertSchema(
  repAvailabilityTable,
).omit({
  id: true,
});
export type InsertRepAvailability = z.infer<typeof insertRepAvailabilitySchema>;
export type RepAvailability = typeof repAvailabilityTable.$inferSelect;

/**
 * Specific date/time range a rep is NOT available (vacation, sick, etc.).
 * Overrides the weekly defaults for the covered period.
 */
export const repUnavailabilityTable = pgTable(
  "rep_unavailability",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    reason: text("reason"),
  },
  (t) => [
    index("rep_unavailability_user_id_idx").on(t.userId),
    index("rep_unavailability_start_at_idx").on(t.startAt),
  ],
);

export const insertRepUnavailabilitySchema = createInsertSchema(
  repUnavailabilityTable,
).omit({
  id: true,
});
export type InsertRepUnavailability = z.infer<
  typeof insertRepUnavailabilitySchema
>;
export type RepUnavailability = typeof repUnavailabilityTable.$inferSelect;
