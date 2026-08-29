import { integer, jsonb, pgTable, serial, text, timestamp, index } from "drizzle-orm/pg-core";

/**
 * Durable, minimized audit record for an approved Route Blitzer connector
 * read. This table intentionally has no bearer value, credential hash, or
 * response payload columns.
 */
export const mindvaultConnectorAccessEventsTable = pgTable(
  "mindvault_connector_access_events",
  {
    id: serial("id").primaryKey(),
    integrationId: text("integration_id").notNull(),
    workspaceId: integer("workspace_id").notNull(),
    teamId: integer("team_id").notNull(),
    memberRefs: jsonb("member_refs").notNull().$type<string[]>(),
    endpoint: text("endpoint").notNull(),
    scope: text("scope").notNull(),
    requestId: text("request_id").notNull(),
    resultClass: text("result_class").notNull(),
    statusCode: integer("status_code").notNull(),
    responseBytes: integer("response_bytes"),
    durationMs: integer("duration_ms").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("mindvault_connector_access_events_integration_idx").on(t.integrationId, t.occurredAt),
    index("mindvault_connector_access_events_request_idx").on(t.requestId),
  ],
);

export type MindVaultConnectorAccessEvent = typeof mindvaultConnectorAccessEventsTable.$inferSelect;