import { pgTable, text, serial, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * One row per agent processing run. Behaviors create a run at start, report
 * status (running/completed/failed/skipped) as they work, and suggestions/
 * insights they write reference agentRunId. RB behaviors are cron-driven
 * (no inbound webhook ingest like SVL); runs are opened via POST /api/agent/runs.
 */
export const agentRunsTable = pgTable(
  "agent_runs",
  {
    id: serial("id").primaryKey(),
    /** Stable identifier for the trigger (eventType + timestamp) */
    eventId: text("event_id").notNull(),
    /** Behavior name: coaching | debrief | llm_coaching | custom */
    eventType: text("event_type").notNull(),
    /** Hermes's own run identifier, if reported */
    externalRunId: text("external_run_id"),
    /** queued | running | completed | failed | skipped */
    status: text("status").notNull().default("queued"),
    correlationId: text("correlation_id"),
    error: text("error"),
    /** Run summary/output */
    output: jsonb("output"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("agent_runs_event_id_idx").on(t.eventId),
    index("agent_runs_status_idx").on(t.status),
  ],
);

export const insertAgentRunSchema = createInsertSchema(agentRunsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertAgentRun = z.infer<typeof insertAgentRunSchema>;
export type AgentRun = typeof agentRunsTable.$inferSelect;
