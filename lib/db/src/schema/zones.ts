import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { neighborhoodsTable } from "./neighborhoods";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { homesTable } from "./homes";
import { usersTable } from "./users";

export const zonesTable = pgTable(
  "zones",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    ownerRepUserId: integer("owner_rep_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    // Legacy zones remain null-scoped. Campaign APIs must use this explicit
    // relation and never authorize from planningScopeKey.
    blitzCampaignId: integer("blitz_campaign_id").references(() => blitzCampaignsTable.id, { onDelete: "restrict" }),
    planningScopeKey: text("planning_scope_key").notNull(),
    status: text("status").notNull().default("active"),
    sortOrder: integer("sort_order").notNull(),
    // GeoJSON-style polygon ring [lng, lat][] (unclosed, repo convention).
    // Null for zones without a drawn boundary (legacy / campaign-derived).
    boundary: jsonb("boundary").$type<number[][]>(),
    createdByUserId: integer("created_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("zones_scope_sort_order_uq").on(t.planningScopeKey, t.sortOrder),
    uniqueIndex("zones_scope_name_uq").on(t.planningScopeKey, t.name),
    index("zones_owner_rep_idx").on(t.ownerRepUserId),
    unique("zones_id_campaign_uq").on(t.id, t.blitzCampaignId),
    index("zones_campaign_status_idx").on(t.blitzCampaignId, t.status),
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
    blitzCampaignId: integer("blitz_campaign_id").references(() => blitzCampaignsTable.id, { onDelete: "restrict" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("zone_neighborhoods_zone_membership_uq")
      .on(t.zoneId, t.neighborhoodId)
      .where(sql`${t.revokedAt} IS NULL`),
    uniqueIndex("zone_neighborhoods_campaign_neighborhood_uq")
      .on(t.blitzCampaignId, t.neighborhoodId)
      .where(sql`${t.blitzCampaignId} IS NOT NULL AND ${t.revokedAt} IS NULL`),
    index("zone_neighborhoods_neighborhood_idx").on(t.neighborhoodId),
    index("zone_neighborhoods_campaign_idx").on(t.blitzCampaignId, t.revokedAt),
  ],
);

export const insertZoneNeighborhoodSchema = createInsertSchema(zoneNeighborhoodsTable).omit({
  id: true,
  createdAt: true,
  revokedAt: true,
});
export type InsertZoneNeighborhood = z.infer<typeof insertZoneNeighborhoodSchema>;
export type ZoneNeighborhood = typeof zoneNeighborhoodsTable.$inferSelect;

export function isActiveZoneStatus(value: string | null | undefined): boolean {
  return (value ?? "active") !== "archived";
}

export function buildActiveZoneStatusSql() {
  return sql`${zonesTable.status} <> 'archived'`;
}

/**
 * S67 campaign zone home slicing (Design B). Operational home membership for
 * drawn campaign zones: a zone with active zone_homes rows scopes its owner
 * rep to exactly those homes (rep map, home lists, visit attribution). Zones
 * without zone_homes rows keep whole-neighborhood behavior.
 *
 * Overlap rule: a home belongs to at most one ACTIVE campaign zone at a time
 * (enforced at draw time by campaign-zone-territory conflict checks; see
 * .hermes/campaign-zone-planner-2026-09-03.md).
 */
export const zoneHomesTable = pgTable(
  "zone_homes",
  {
    id: serial("id").primaryKey(),
    zoneId: integer("zone_id")
      .notNull()
      .references(() => zonesTable.id, { onDelete: "cascade" }),
    homeId: integer("home_id")
      .notNull()
      .references(() => homesTable.id, { onDelete: "cascade" }),
    blitzCampaignId: integer("blitz_campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "restrict" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("zone_homes_zone_home_uq")
      .on(t.zoneId, t.homeId)
      .where(sql`${t.revokedAt} IS NULL`),
    index("zone_homes_home_active_idx").on(t.homeId).where(sql`${t.revokedAt} IS NULL`),
    index("zone_homes_campaign_idx").on(t.blitzCampaignId, t.revokedAt),
  ],
);

export type InsertZoneHome = typeof zoneHomesTable.$inferInsert;
export type ZoneHome = typeof zoneHomesTable.$inferSelect;
