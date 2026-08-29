import { sql } from "drizzle-orm";
import { date, index, integer, pgTable, real, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { blitzCampaignsTable } from "./blitz-campaigns";
import { blitzCampaignTargetsTable } from "./blitz-campaign-targets";
import { teamMembershipsTable } from "./team-memberships";
import { usersTable } from "./users";

export const routePlansTable = pgTable(
  "route_plans",
  {
    id: serial("id").primaryKey(),
    /** Legacy label retained for existing rows and the compatibility API. */
    repName: text("rep_name").notNull().default("rep"),
    routeDate: date("route_date").notNull(),
    status: text("status").notNull().default("planned"), // planned | active | completed
    totalDoors: integer("total_doors").default(0),
    estimatedTimeMin: integer("estimated_time_min").default(0),
    /** Null identifies a legacy, non-campaign route plan. */
    blitzCampaignId: integer("blitz_campaign_id").references(() => blitzCampaignsTable.id, { onDelete: "restrict" }),
    /** Canonical team membership owns all new campaign route plans. */
    teamMembershipId: integer("team_membership_id").references(() => teamMembershipsTable.id, { onDelete: "restrict" }),
    /** Denormalized lookup for owner identity; derived from teamMembershipId. */
    repUserId: integer("rep_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    index("route_plans_campaign_date_idx").on(t.blitzCampaignId, t.routeDate),
    index("route_plans_campaign_member_date_idx").on(t.blitzCampaignId, t.teamMembershipId, t.routeDate),
    index("route_plans_status_idx").on(t.status),
    uniqueIndex("route_plans_campaign_member_date_active_uq")
      .on(t.blitzCampaignId, t.teamMembershipId, t.routeDate)
      .where(sql`${t.blitzCampaignId} IS NOT NULL AND ${t.teamMembershipId} IS NOT NULL AND ${t.status} IN ('planned', 'active')`),
  ],
);

export const routePlanNeighborhoodsTable = pgTable("route_plan_neighborhoods", {
  id: serial("id").primaryKey(),
  routePlanId: integer("route_plan_id").notNull().references(() => routePlansTable.id, { onDelete: "cascade" }),
  neighborhoodId: integer("neighborhood_id").notNull(),
  blitzCampaignTargetId: integer("blitz_campaign_target_id").references(() => blitzCampaignTargetsTable.id, { onDelete: "set null" }),
  /** Order within the route: 0 = first stop */
  stopOrder: integer("stop_order").notNull().default(0),
  driveTimeFromPrevMin: integer("drive_time_from_prev_min"),
  driveDistFromPrevMiles: real("drive_dist_from_prev_miles"),
  targetScore: integer("target_score"),
  targetScoreTier: text("target_score_tier"),
  estimatedKnocks: integer("estimated_knocks"),
});

export const insertRoutePlanSchema = createInsertSchema(routePlansTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertRoutePlan = z.infer<typeof insertRoutePlanSchema>;
export type RoutePlan = typeof routePlansTable.$inferSelect;

export const insertRoutePlanNeighborhoodSchema = createInsertSchema(routePlanNeighborhoodsTable).omit({
  id: true,
});
export type InsertRoutePlanNeighborhood = z.infer<typeof insertRoutePlanNeighborhoodSchema>;
export type RoutePlanNeighborhood = typeof routePlanNeighborhoodsTable.$inferSelect;
