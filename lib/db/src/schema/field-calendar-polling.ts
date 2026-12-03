import {
  pgTable,
  integer,
  text,
  jsonb,
  timestamp,
  boolean,
} from "drizzle-orm/pg-core";
import { appointmentsTable } from "./appointments";
import { usersTable } from "./users";
import { teamsTable } from "./teams";
/** Field-owned polling projection. Does not alter the separate intake schema. */
export const fieldCalendarImportsTable = pgTable("field_calendar_imports", {
  repcardId: integer("repcard_id").primaryKey(),
  appointmentId: integer("appointment_id").references(
    () => appointmentsTable.id,
    { onDelete: "set null" },
  ),
  teamId: integer("team_id").references(() => teamsTable.id, {
    onDelete: "set null",
  }),
  setterUserId: integer("setter_user_id").references(() => usersTable.id, {
    onDelete: "set null",
  }),
  closerUserId: integer("closer_user_id").references(() => usersTable.id, {
    onDelete: "set null",
  }),
  calendarId: integer("calendar_id").notNull(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").notNull(),
  fingerprint: text("fingerprint").notNull(),
  timezone: text("timezone").notNull(),
  flags: jsonb("flags").notNull().default([]),
  locallyBooked: boolean("locally_booked").notNull().default(false),
  missingPolls: integer("missing_polls").notNull().default(0),
  needsReview: boolean("needs_review").notNull().default(false),
  providerUpdatedAt: timestamp("provider_updated_at", { withTimezone: true }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const fieldCalendarPollStateTable = pgTable(
  "field_calendar_poll_state",
  {
    id: text("id").primaryKey(),
    state: jsonb("state").notNull(),
  },
);
