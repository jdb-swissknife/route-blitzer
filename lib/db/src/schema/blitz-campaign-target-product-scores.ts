import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { blitzCampaignTargetsTable } from "./blitz-campaign-targets";
import { productsTable } from "./products";

export const blitzCampaignTargetProductScoresTable = pgTable(
  "blitz_campaign_target_product_scores",
  {
    id: serial("id").primaryKey(),
    blitzCampaignTargetId: integer("blitz_campaign_target_id")
      .notNull()
      .references(() => blitzCampaignTargetsTable.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => productsTable.id, { onDelete: "restrict" }),
    score: integer("score"),
    scoreTier: text("score_tier"),
    weight: integer("weight").notNull().default(0),
    scoreBreakdown: jsonb("score_breakdown").$type<Record<string, unknown> | null>(),
    sourceReadiness: jsonb("source_readiness").$type<Record<string, unknown> | null>(),
    modelVersion: text("model_version").notNull(),
    calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("blitz_target_product_scores_target_product_model_uq").on(t.blitzCampaignTargetId, t.productId, t.modelVersion),
    index("blitz_target_product_scores_product_idx").on(t.productId),
    check("blitz_target_product_scores_weight_ck", sql`${t.weight} BETWEEN 0 AND 100`),
    check("blitz_target_product_scores_score_ck", sql`${t.score} IS NULL OR ${t.score} BETWEEN 0 AND 100`),
  ],
);

export const insertBlitzCampaignTargetProductScoreSchema = createInsertSchema(blitzCampaignTargetProductScoresTable).omit({
  id: true,
  calculatedAt: true,
});
export type InsertBlitzCampaignTargetProductScore = z.infer<typeof insertBlitzCampaignTargetProductScoreSchema>;
export type BlitzCampaignTargetProductScore = typeof blitzCampaignTargetProductScoresTable.$inferSelect;
