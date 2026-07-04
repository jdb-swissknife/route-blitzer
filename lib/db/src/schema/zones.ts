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

export const zonesTable = pgTable(
  "zones",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    ownerRepUserId: integer("owner_rep_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    planningScopeKey: text("planning_scope_key").notNull(),
    status: text("status").notNull().default("active"),
    sortOrder: integer("sort_order").notNull(),
    createdByUserId: integer("created_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("zones_scope_sort_order_uq").on(t.planningScopeKey, t.sortOrder),
    uniqueIndex("zones_scope_name_uq").on(t.planningScopeKey, t.name),
    index("zones_owner_rep_idx").on(t.ownerRepUserId),
  ],
);

export const insertZoneSchema = createInsertSchema(zonesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertZone = z.infer<typeof insertZoneSchema>;
export type Zone = typeof zonesTable.$inferSelect;

export const zoneNeighborhoodsTable = pgTable(
  "zone_neighborhoods",
  {
    id: serial("id").primaryKey(),
    zoneId: integer("zone_id")
      .notNull()
      .references(() => zonesTable.id, { onDelete: "cascade" }),
    neighborhoodId: integer("neighborhood_id")
      .notNull()
      .references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("zone_neighborhoods_zone_membership_uq").on(t.zoneId, t.neighborhoodId),
    uniqueIndex("zone_neighborhoods_neighborhood_uq").on(t.neighborhoodId),
    index("zone_neighborhoods_neighborhood_idx").on(t.neighborhoodId),
  ],
);

export const insertZoneNeighborhoodSchema = createInsertSchema(zoneNeighborhoodsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertZoneNeighborhood = z.infer<typeof insertZoneNeighborhoodSchema>;
export type ZoneNeighborhood = typeof zoneNeighborhoodsTable.$inferSelect;

export function isActiveZoneStatus(value: string | null | undefined): boolean {
  return (value ?? "active") !== "archived";
}

export function buildActiveZoneStatusSql() {
  return sql`${zonesTable.status} <> 'archived'`;
}
