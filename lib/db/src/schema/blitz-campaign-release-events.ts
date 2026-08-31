import { integer, jsonb, pgTable, serial, text, timestamp, index } from "drizzle-orm/pg-core";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { usersTable } from "./users";

/** Immutable audit record for a manager-only pilot release transition. */
export const blitzCampaignReleaseEventsTable = pgTable(
  "blitz_campaign_release_events",
  {
    id: serial("id").primaryKey(),
    blitzCampaignId: integer("blitz_campaign_id")
      .notNull()
      .references(() => blitzCampaignsTable.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").notNull().references(() => usersTable.id, { onDelete: "restrict" }),
    actorTeamMembershipId: integer("actor_team_membership_id").notNull(),
    transition: text("transition").notNull(),
    reason: text("reason").notNull(),
    acknowledgement: jsonb("acknowledgement").notNull().$type<{
      kind: "pilot_release";
      accepted: true;
      targetingMode: "scored" | "unscored_neutral";
    }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("blitz_campaign_release_events_campaign_idx").on(t.blitzCampaignId, t.createdAt),
    index("blitz_campaign_release_events_actor_idx").on(t.actorUserId, t.createdAt),
  ],
);

export type BlitzCampaignReleaseEvent = typeof blitzCampaignReleaseEventsTable.$inferSelect;