import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { teamMembershipsTable } from "./team-memberships";

export const blitzCampaignMembersTable = pgTable(
  "blitz_campaign_members",
  {
    id: serial("id").primaryKey(),
    blitzCampaignId: integer("blitz_campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "cascade" }),
    teamMembershipId: integer("team_membership_id")
      .notNull()
      .references(() => teamMembershipsTable.id, { onDelete: "restrict" }),
    campaignRole: text("campaign_role").notNull().default("rep"), // manager | rep
    participationStatus: text("participation_status").notNull().default("selected"), // selected | paused | removed
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("blitz_campaign_members_campaign_membership_uq").on(t.blitzCampaignId, t.teamMembershipId),
    index("blitz_campaign_members_membership_status_idx").on(t.teamMembershipId, t.participationStatus),
    check("blitz_campaign_members_role_ck", sql`${t.campaignRole} IN ('manager', 'rep')`),
    check("blitz_campaign_members_status_ck", sql`${t.participationStatus} IN ('selected', 'paused', 'removed')`),
  ],
);

export const insertBlitzCampaignMemberSchema = createInsertSchema(blitzCampaignMembersTable).omit({
  id: true,
  joinedAt: true,
});
export type InsertBlitzCampaignMember = z.infer<typeof insertBlitzCampaignMemberSchema>;
export type BlitzCampaignMember = typeof blitzCampaignMembersTable.$inferSelect;
