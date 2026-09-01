import { sql } from "drizzle-orm";
import { index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { neighborhoodsTable } from "./neighborhoods";

/**
 * Campaign territory claims — the attribution ledger for campaign territory.
 *
 * A live claim (released_at IS NULL) records that a campaign currently owns a
 * neighborhood for knocking. Exactly one live PRIMARY claim is allowed per
 * (workspace, neighborhood); overlapping campaigns must declare experiment
 * arms. On pause/complete/target removal the claim row is released (never
 * deleted or rewritten), so the full claim timeline answers "which campaign
 * treatment did this door receive, and when" as pure data.
 */
export const campaignTerritoryClaimsTable = pgTable(
  "campaign_territory_claims",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull(),
    campaignId: integer("campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "cascade" }),
    neighborhoodId: integer("neighborhood_id")
      .notNull()
      .references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
    claimType: text("claim_type").notNull().default("primary"),
    experimentLabel: text("experiment_label"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releaseReason: text("release_reason"),
  },
  (t) => [
    uniqueIndex("campaign_territory_claims_campaign_neighborhood_uq").on(t.campaignId, t.neighborhoodId),
    uniqueIndex("campaign_territory_claims_live_primary_uq")
      .on(t.workspaceId, t.neighborhoodId)
      .where(sql`${t.releasedAt} IS NULL AND ${t.claimType} = 'primary'`),
    index("campaign_territory_claims_neighborhood_idx").on(t.neighborhoodId),
    index("campaign_territory_claims_campaign_idx").on(t.campaignId),
  ],
);
