import { integer, jsonb, pgTable, real, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { neighborhoodsTable } from "./neighborhoods";

export const blitzCampaignParcelsTable = pgTable(
  "blitz_campaign_parcels",
  {
    id: serial("id").primaryKey(),
    blitzCampaignId: integer("blitz_campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "cascade" }),
    neighborhoodId: integer("neighborhood_id")
      .notNull()
      .references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
    parcelId: text("parcel_id").notNull(),
    propertyType: text("property_type"),
    landUseCode: integer("land_use_code"),
    situsAddress: text("situs_address"),
    latitude: real("latitude"),
    longitude: real("longitude"),
    boundary: jsonb("boundary").$type<number[][][]>().notNull(),
    isQualified: integer("is_qualified").notNull().default(0),
    sourceLabel: text("source_label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("blitz_campaign_parcels_campaign_parcel_uq").on(t.blitzCampaignId, t.parcelId),
  ],
);

export type BlitzCampaignParcel = typeof blitzCampaignParcelsTable.$inferSelect;
