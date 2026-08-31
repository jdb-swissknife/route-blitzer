import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { appointmentsTable } from "./appointments";
import { usersTable } from "./users";

/**
 * Append-only closer assignment events. The appointment's closer_user_id is
 * the current state; this table preserves every manager assignment change.
 */
export const appointmentAssignmentEventsTable = pgTable(
  "appointment_assignment_events",
  {
    id: serial("id").primaryKey(),
    appointmentId: integer("appointment_id")
      .notNull()
      .references(() => appointmentsTable.id, { onDelete: "cascade" }),
    fromCloserUserId: integer("from_closer_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    toCloserUserId: integer("to_closer_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    changedByUserId: integer("changed_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("appointment_assignment_events_appointment_idx").on(t.appointmentId, t.createdAt),
    index("appointment_assignment_events_actor_idx").on(t.changedByUserId),
  ],
);

export const insertAppointmentAssignmentEventSchema = createInsertSchema(appointmentAssignmentEventsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertAppointmentAssignmentEvent = z.infer<typeof insertAppointmentAssignmentEventSchema>;
export type AppointmentAssignmentEvent = typeof appointmentAssignmentEventsTable.$inferSelect;
