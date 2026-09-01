import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { teamsTable } from "./teams";
import { usersTable } from "./users";
import { workspacesTable } from "./workspaces";

export const BLITZ_CAMPAIGN_STATUSES = [
  "draft",
  "data_review",
  "ready",
  "active",
  "paused",
  "completed",
  "archived",
] as const;
export type BlitzCampaignStatus = (typeof BLITZ_CAMPAIGN_STATUSES)[number];

export const blitzCampaignsTable = pgTable(
  "blitz_campaigns",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "restrict" }),
    teamId: integer("team_id")
      .notNull()
      .references(() => teamsTable.id, { onDelete: "restrict" }),
    marketSlug: text("market_slug").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    objective: text("objective"),
    status: text("status").notNull().default("draft"),
    timezone: text("timezone").notNull().default("America/New_York"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    targetDoorsPerRepDay: integer("target_doors_per_rep_day"),
    settings: jsonb("settings").$type<Record<string, unknown> | null>(),
    createdByUserId: integer("created_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("blitz_campaigns_workspace_slug_uq").on(t.workspaceId, t.slug),
    // NOTE: the former one-active-campaign-per-workspace partial unique index
    // (blitz_campaigns_workspace_active_uq) was replaced by scoped territory
    // non-overlap: see campaign-territory-claims.ts and
    // migrate-campaign-claims.ts. Multiple active campaigns per workspace are
    // allowed; two active campaigns may not share a neighborhood.
    index("blitz_campaigns_team_status_idx").on(t.teamId, t.status),
    index("blitz_campaigns_workspace_status_idx").on(t.workspaceId, t.status),
    check("blitz_campaigns_status_ck", sql`${t.status} IN ('draft', 'data_review', 'ready', 'active', 'paused', 'completed', 'archived')`),
    check("blitz_campaigns_date_order_ck", sql`${t.endDate} >= ${t.startDate}`),
    check("blitz_campaigns_capacity_ck", sql`${t.targetDoorsPerRepDay} IS NULL OR ${t.targetDoorsPerRepDay} BETWEEN 1 AND 1000`),
  ],
);

export const insertBlitzCampaignSchema = createInsertSchema(blitzCampaignsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  activatedAt: true,
  completedAt: true,
});
export type InsertBlitzCampaign = z.infer<typeof insertBlitzCampaignSchema>;
export type BlitzCampaign = typeof blitzCampaignsTable.$inferSelect;
