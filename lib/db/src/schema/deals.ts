import {
  bigint,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { homesTable } from "./homes";
import { appointmentsTable } from "./appointments";
import { usersTable } from "./users";

export const dealsTable = pgTable(
  "deals",
  {
    id: serial("id").primaryKey(),
    homeId: integer("home_id").references(() => homesTable.id, {
      onDelete: "set null",
    }),
    originatingVisitId: integer("originating_visit_id"),
    originatingAppointmentId: integer("originating_appointment_id")
      .notNull()
      .references(() => appointmentsTable.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("closed_won"),
    grossValueCents: bigint("gross_value_cents", { mode: "number" })
      .notNull()
      .default(0),
    currency: text("currency").notNull().default("USD"),
    closedAt: timestamp("closed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("deals_originating_appointment_uq").on(
      t.originatingAppointmentId,
    ),
    index("deals_home_idx").on(t.homeId),
    index("deals_status_idx").on(t.status),
  ],
);

export const dealParticipantsTable = pgTable(
  "deal_participants",
  {
    id: serial("id").primaryKey(),
    dealId: integer("deal_id")
      .notNull()
      .references(() => dealsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),
    role: text("role").notNull(),
    /** Only self_gen has an explicit 100%; do not invent split percentages. */
    creditPercent: integer("credit_percent"),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    source: text("source").notNull().default("system"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("deal_participants_deal_user_role_uq").on(
      t.dealId,
      t.userId,
      t.role,
    ),
    index("deal_participants_deal_idx").on(t.dealId, t.role),
    index("deal_participants_user_idx").on(t.userId, t.role),
  ],
);

export const insertDealSchema = createInsertSchema(dealsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertDealParticipantSchema = createInsertSchema(
  dealParticipantsTable,
).omit({ id: true, createdAt: true });
export type InsertDeal = z.infer<typeof insertDealSchema>;
export type InsertDealParticipant = z.infer<typeof insertDealParticipantSchema>;
export type Deal = typeof dealsTable.$inferSelect;
export type DealParticipant = typeof dealParticipantsTable.$inferSelect;
