import { integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { homeVisitsTable } from "./home-visits";
import { usersTable } from "./users";

export const visitRevisionsTable = pgTable("visit_revisions", {
  id: serial("id").primaryKey(),
  homeVisitId: integer("home_visit_id")
    .notNull()
    .references(() => homeVisitsTable.id, { onDelete: "cascade" }),
  revisedByUserId: integer("revised_by_user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "restrict" }),
  revisedAt: timestamp("revised_at", { withTimezone: true }).notNull().defaultNow(),
  reason: text("reason"),
  previousValues: jsonb("previous_values").notNull(),
  changedFields: jsonb("changed_fields").notNull(),
});

export type VisitRevision = typeof visitRevisionsTable.$inferSelect;
