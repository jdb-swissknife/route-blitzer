import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { productsTable } from "./products";

export const blitzCampaignProductsTable = pgTable(
  "blitz_campaign_products",
  {
    id: serial("id").primaryKey(),
    blitzCampaignId: integer("blitz_campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => productsTable.id, { onDelete: "restrict" }),
    role: text("role").notNull(), // targeting | offer_only
    weight: integer("weight").notNull().default(0),
    scoreProfileKey: text("score_profile_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("blitz_campaign_products_campaign_product_uq").on(t.blitzCampaignId, t.productId),
    index("blitz_campaign_products_campaign_idx").on(t.blitzCampaignId),
    check("blitz_campaign_products_role_ck", sql`${t.role} IN ('targeting', 'offer_only')`),
    check("blitz_campaign_products_weight_ck", sql`${t.weight} BETWEEN 0 AND 100`),
    check("blitz_campaign_products_offer_weight_ck", sql`${t.role} <> 'offer_only' OR ${t.weight} = 0`),
  ],
);

export const insertBlitzCampaignProductSchema = createInsertSchema(blitzCampaignProductsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertBlitzCampaignProduct = z.infer<typeof insertBlitzCampaignProductSchema>;
export type BlitzCampaignProduct = typeof blitzCampaignProductsTable.$inferSelect;
