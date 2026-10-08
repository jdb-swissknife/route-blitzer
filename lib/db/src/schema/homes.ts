import { pgTable, text, serial, timestamp, integer, real, boolean, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { sql } from "drizzle-orm";
import { neighborhoodsTable } from "./neighborhoods";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { usersTable } from "./users";

export const homesTable = pgTable(
  "homes",
  {
    id: serial("id").primaryKey(),
    neighborhoodId: integer("neighborhood_id").notNull().references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
    blitzCampaignId: integer("blitz_campaign_id").references(() => blitzCampaignsTable.id, { onDelete: "set null" }),
    parcelId: text("parcel_id"),
    /** Restricted pilot identity only: no county owner on team-shared pins. */
    parcelIdentity: text("parcel_identity"),
    parcelBoundary: jsonb("parcel_boundary").$type<number[][][] | null>(),
    buildingBoundary: jsonb("building_boundary").$type<{
      type: "Polygon" | "MultiPolygon";
      coordinates: number[][][] | number[][][][];
    } | null>(),
    buildingSourceLabel: text("building_source_label"),
    buildingSourceVersion: text("building_source_version"),
    buildingMatchMethod: text("building_match_method"),
    buildingMatchDistanceMeters: real("building_match_distance_meters"),
    buildingMatchConfidence: real("building_match_confidence"),
    buildingMatchStatus: text("building_match_status"),
    externalHomeKey: text("external_home_key"),
    displayAddress: text("display_address").notNull(),
    normalizedAddress: text("normalized_address").notNull(),
    latitude: real("latitude"),
    longitude: real("longitude"),
    ownerName: text("owner_name"),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    currentStatus: text("current_status").notNull().default("to_knock"),
    currentStatusUpdatedAt: timestamp("current_status_updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Effective map status can be temporarily corrected by a manager. */
    statusOverride: text("status_override"),
    statusOverrideAt: timestamp("status_override_at", { withTimezone: true }),
    statusOverrideByUserId: integer("status_override_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    statusOverrideReason: text("status_override_reason"),
    lastVisitedAt: timestamp("last_visited_at", { withTimezone: true }),
    lastOutcome: text("last_outcome"),
    bookedForAt: timestamp("booked_for_at", { withTimezone: true }),
    lastRepName: text("last_rep_name"),
    lastRepUserId: integer("last_rep_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    heareEligible: text("heare_eligible"),
    hasGas: boolean("has_gas"),
    hvacAge: text("hvac_age"),
    productContext: text("product_context"),
    solarDisposition: text("solar_disposition"),
    doorContactObservation: text("door_contact_observation"),
    solarPitchStatus: text("solar_pitch_status"),
    homeownerStatus: text("homeowner_status"),
    hoaStatus: text("hoa_status"),
    financingReadiness: text("financing_readiness"),
    shadeConcern: text("shade_concern"),
    propertyType: text("property_type"),
    suppressedReason: text("suppressed_reason"),
    notesSummary: text("notes_summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("homes_neighborhood_normalized_address_uq").on(t.neighborhoodId, t.normalizedAddress),
    uniqueIndex("homes_pilot_parcel_identity_uq").on(t.neighborhoodId, t.parcelIdentity).where(sql`${t.parcelIdentity} IS NOT NULL`),
    index("homes_status_booked_idx").on(t.currentStatus, t.bookedForAt),
    index("homes_neighborhood_status_idx").on(t.neighborhoodId, t.currentStatus),
  ],
);

export const insertHomeSchema = createInsertSchema(homesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertHome = z.infer<typeof insertHomeSchema>;
export type Home = typeof homesTable.$inferSelect;
