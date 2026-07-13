import { pgTable, text, serial, timestamp, integer, real, jsonb, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Agent-written rep-level analysis, advisory only. Compounds across runs so
 * the most recent coaching pattern per (repName, type) is always available.
 * Upsert key: (repName, type).
 */
export const repInsightsTable = pgTable(
  "rep_insights",
  {
    id: serial("id").primaryKey(),
    /** RB rep identifier (session username) */
    repName: text("rep_name").notNull(),
    agentRunId: integer("agent_run_id"),
    /** e.g. cold_streak | hot_streak | low_conversion | low_coverage | daily_debrief */
    type: text("type").notNull(),
    summary: text("summary").notNull(),
    score: real("score"),
    data: jsonb("data"),
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("rep_insights_rep_type_uq").on(t.repName, t.type)],
);

export const insertRepInsightSchema = createInsertSchema(repInsightsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type RepInsight = typeof repInsightsTable.$inferSelect;
export type InsertRepInsight = z.infer<typeof insertRepInsightSchema>;
