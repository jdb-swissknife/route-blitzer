import { pgTable, text, serial, timestamp, integer, real, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Coaching suggestion cards written by the agent (POST /api/agent/suggestions,
 * API-key auth) and shown to reps in the RB app (GET /api/suggestions,
 * session auth). Uses repName as the rep identifier (RB's convention).
 *
 * The agent is advisory only -- rows here never trigger app-side automation.
 */
export const agentSuggestionsTable = pgTable(
  "agent_suggestions",
  {
    id: serial("id").primaryKey(),
    /** Agent's own identifier for this suggestion */
    externalId: text("external_id"),
    /** References agent_runs.id when from a tracked run */
    agentRunId: integer("agent_run_id"),
    /** callback_reminder | coaching | debrief | closer_handoff | nearby_prospect | other */
    type: text("type").notNull().default("other"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** RB rep identifier (the session username), not repId */
    repName: text("rep_name"),
    /** low | normal | high | urgent */
    priority: text("priority").notNull().default("normal"),
    priorityScore: real("priority_score"),
    /** unread | read | acted | dismissed */
    status: text("status").notNull().default("unread"),
    /** Same key => upsert instead of stacking duplicates */
    dedupeKey: text("dedupe_key"),
    /** Optional CTA label, e.g. "Open territory" */
    actionLabel: text("action_label"),
    actionUrl: text("action_url"),
    /** Free-form context (pattern, period, scores, etc.) */
    data: jsonb("data"),
    /** Who produced it -- "agent" for the coaching agent */
    source: text("source").notNull().default("agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    actedAt: timestamp("acted_at", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  },
  (t) => [
    index("agent_suggestions_status_idx").on(t.status),
    index("agent_suggestions_created_at_idx").on(t.createdAt),
    index("agent_suggestions_rep_name_idx").on(t.repName),
    uniqueIndex("agent_suggestions_dedupe_key_uq").on(t.dedupeKey),
  ],
);

export const insertAgentSuggestionSchema = createInsertSchema(agentSuggestionsTable).omit({
  id: true,
  createdAt: true,
  readAt: true,
  actedAt: true,
  dismissedAt: true,
});
export type InsertAgentSuggestion = z.infer<typeof insertAgentSuggestionSchema>;
export type AgentSuggestion = typeof agentSuggestionsTable.$inferSelect;
