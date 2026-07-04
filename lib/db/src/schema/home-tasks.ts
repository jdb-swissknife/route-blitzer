import { pgTable, text, serial, timestamp, integer, jsonb, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { homesTable } from "./homes";
import { homeVisitsTable } from "./home-visits";
import { usersTable } from "./users";

export const homeTasksTable = pgTable(
  "home_tasks",
  {
    id: serial("id").primaryKey(),
    homeId: integer("home_id").notNull().references(() => homesTable.id, { onDelete: "cascade" }),
    sourceVisitId: integer("source_visit_id").references(() => homeVisitsTable.id, { onDelete: "set null" }),
    repName: text("rep_name"),
    repUserId: integer("rep_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    taskType: text("task_type").notNull(),
    status: text("status").notNull().default("open"),
    title: text("title").notNull(),
    details: text("details"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    assignedBy: text("assigned_by").notNull().default("system"),
    taskData: jsonb("task_data"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    index("home_tasks_home_status_idx").on(t.homeId, t.status),
    index("home_tasks_due_status_idx").on(t.dueAt, t.status),
  ],
);

export const insertHomeTaskSchema = createInsertSchema(homeTasksTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertHomeTask = z.infer<typeof insertHomeTaskSchema>;
export type HomeTask = typeof homeTasksTable.$inferSelect;
