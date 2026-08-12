import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { blitzCampaignsTable } from "./blitz-campaigns";

export const blitzCampaignRegionsTable = pgTable(
  "blitz_campaign_regions",
  {
    id: serial("id").primaryKey(),
    blitzCampaignId: integer("blitz_campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "cascade" }),
    regionType: text("region_type").notNull().default("zip"),
    regionValue: text("region_value").notNull(),
    stateCode: text("state_code"),
    countryCode: text("country_code").notNull().default("US"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("blitz_campaign_regions_campaign_type_value_uq").on(t.blitzCampaignId, t.regionType, t.regionValue),
    index("blitz_campaign_regions_type_value_idx").on(t.regionType, t.regionValue),
    check("blitz_campaign_regions_type_ck", sql`${t.regionType} = 'zip'`),
    check("blitz_campaign_regions_zip_ck", sql`${t.regionValue} ~ '^[0-9]{5}$'`),
    check("blitz_campaign_regions_country_ck", sql`${t.countryCode} = 'US'`),
  ],
);

export const insertBlitzCampaignRegionSchema = createInsertSchema(blitzCampaignRegionsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertBlitzCampaignRegion = z.infer<typeof insertBlitzCampaignRegionSchema>;
export type BlitzCampaignRegion = typeof blitzCampaignRegionsTable.$inferSelect;
