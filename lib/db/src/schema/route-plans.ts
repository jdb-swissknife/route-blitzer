import { pgTable, text, serial, timestamp, integer, date, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const routePlansTable = pgTable("route_plans", {
  id: serial("id").primaryKey(),
  /** Single rep MVP: no auth. This is just a label. */
  repName: text("rep_name").notNull().default("rep"),
  routeDate: date("route_date").notNull(),
  status: text("status").notNull().default("planned"), // planned | active | completed
  totalDoors: integer("total_doors").default(0),
  estimatedTimeMin: integer("estimated_time_min").default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const routePlanNeighborhoodsTable = pgTable("route_plan_neighborhoods", {
  id: serial("id").primaryKey(),
  routePlanId: integer("route_plan_id").notNull().references(() => routePlansTable.id, { onDelete: "cascade" }),
  neighborhoodId: integer("neighborhood_id").notNull(),
  /** Order within the route: 0 = first stop */
  stopOrder: integer("stop_order").notNull().default(0),
  driveTimeFromPrevMin: integer("drive_time_from_prev_min"),
  driveDistFromPrevMiles: real("drive_dist_from_prev_miles"),
});

export const insertRoutePlanSchema = createInsertSchema(routePlansTable).omit({
  id: true,
  createdAt: true,
});
export type InsertRoutePlan = z.infer<typeof insertRoutePlanSchema>;
export type RoutePlan = typeof routePlansTable.$inferSelect;

export const insertRoutePlanNeighborhoodSchema = createInsertSchema(routePlanNeighborhoodsTable).omit({
  id: true,
});
export type InsertRoutePlanNeighborhood = z.infer<typeof insertRoutePlanNeighborhoodSchema>;
export type RoutePlanNeighborhood = typeof routePlanNeighborhoodsTable.$inferSelect;
