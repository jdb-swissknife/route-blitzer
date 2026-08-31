import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { homesTable } from "./homes";
import { usersTable } from "./users";

/** Immutable audit record for manager corrections to the team-visible home pin state. */
export const homeStatusOverridesTable = pgTable(
  "home_status_overrides",
  {
    id: serial("id").primaryKey(),
    homeId: integer("home_id").notNull().references(() => homesTable.id, { onDelete: "cascade" }),
    previousStatus: text("previous_status"),
    newStatus: text("new_status"),
    reason: text("reason").notNull(),
    changedByUserId: integer("changed_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("home_status_overrides_home_idx").on(t.homeId, t.createdAt),
  ],
);

export const insertHomeStatusOverrideSchema = createInsertSchema(homeStatusOverridesTable).omit({ id: true, createdAt: true });
export type InsertHomeStatusOverride = z.infer<typeof insertHomeStatusOverrideSchema>;
export type HomeStatusOverride = typeof homeStatusOverridesTable.$inferSelect;
