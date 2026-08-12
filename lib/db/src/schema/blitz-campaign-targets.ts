import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { neighborhoodsTable } from "./neighborhoods";

export const blitzCampaignTargetsTable = pgTable(
  "blitz_campaign_targets",
  {
    id: serial("id").primaryKey(),
    blitzCampaignId: integer("blitz_campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "cascade" }),
    neighborhoodId: integer("neighborhood_id")
      .notNull()
      .references(() => neighborhoodsTable.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("eligible"), // eligible | selected | excluded | completed | stale
    combinedScore: integer("combined_score"),
    scoreTier: text("score_tier"),
    scoreModelVersion: text("score_model_version"),
    scoreBreakdown: jsonb("score_breakdown").$type<Record<string, unknown> | null>(),
    sourceReadiness: jsonb("source_readiness").$type<Record<string, unknown> | null>(),
    includedAt: timestamp("included_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("blitz_campaign_targets_campaign_neighborhood_uq").on(t.blitzCampaignId, t.neighborhoodId),
    index("blitz_campaign_targets_campaign_score_idx").on(t.blitzCampaignId, t.combinedScore),
    check("blitz_campaign_targets_status_ck", sql`${t.status} IN ('eligible', 'selected', 'excluded', 'completed', 'stale')`),
    check("blitz_campaign_targets_score_ck", sql`${t.combinedScore} IS NULL OR ${t.combinedScore} BETWEEN 0 AND 100`),
  ],
);

export const insertBlitzCampaignTargetSchema = createInsertSchema(blitzCampaignTargetsTable).omit({
  id: true,
  includedAt: true,
  updatedAt: true,
});
export type InsertBlitzCampaignTarget = z.infer<typeof insertBlitzCampaignTargetSchema>;
export type BlitzCampaignTarget = typeof blitzCampaignTargetsTable.$inferSelect;
