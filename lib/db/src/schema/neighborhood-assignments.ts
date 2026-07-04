import { sql } from "drizzle-orm";
import {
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
import { neighborhoodsTable } from "./neighborhoods";
import { usersTable } from "./users";

export const neighborhoodAssignmentsTable = pgTable(
  "neighborhood_assignments",
  {
    id: serial("id").primaryKey(),
    neighborhoodId: integer("neighborhood_id")
      .notNull()
      .references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
    repUserId: integer("rep_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    assignmentType: text("assignment_type").notNull(), // primary | shared
    assignedByUserId: integer("assigned_by_user_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("neighborhood_assignments_active_rep_uq")
      .on(t.neighborhoodId, t.repUserId)
      .where(sql`${t.revokedAt} IS NULL`),
    uniqueIndex("neighborhood_assignments_active_primary_uq")
      .on(t.neighborhoodId)
      .where(sql`${t.assignmentType} = 'primary' AND ${t.revokedAt} IS NULL`),
    index("neighborhood_assignments_rep_idx").on(t.repUserId),
  ],
);

export const insertNeighborhoodAssignmentSchema = createInsertSchema(neighborhoodAssignmentsTable).omit({
  id: true,
  assignedAt: true,
});
export type InsertNeighborhoodAssignment = z.infer<typeof insertNeighborhoodAssignmentSchema>;
export type NeighborhoodAssignment = typeof neighborhoodAssignmentsTable.$inferSelect;

export const neighborhoodAccessRequestsTable = pgTable(
  "neighborhood_access_requests",
  {
    id: serial("id").primaryKey(),
    neighborhoodId: integer("neighborhood_id")
      .notNull()
      .references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
    requestedByUserId: integer("requested_by_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"), // pending | approved | denied | cancelled
    note: text("note"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedByUserId: integer("reviewed_by_user_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    uniqueIndex("neighborhood_access_requests_pending_uq")
      .on(t.neighborhoodId, t.requestedByUserId)
      .where(sql`${t.status} = 'pending'`),
    index("neighborhood_access_requests_requester_idx").on(t.requestedByUserId),
  ],
);

export const insertNeighborhoodAccessRequestSchema = createInsertSchema(neighborhoodAccessRequestsTable).omit({
  id: true,
  requestedAt: true,
  reviewedAt: true,
});
export type InsertNeighborhoodAccessRequest = z.infer<typeof insertNeighborhoodAccessRequestSchema>;
export type NeighborhoodAccessRequest = typeof neighborhoodAccessRequestsTable.$inferSelect;
