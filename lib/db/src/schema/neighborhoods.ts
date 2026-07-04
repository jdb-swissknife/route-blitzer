import { pgTable, text, serial, timestamp, integer, real, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const neighborhoodsTable = pgTable("neighborhoods", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  zip: text("zip").notNull(),
  county: text("county"),
  startAddress: text("start_address"),
  latitude: real("latitude"),
  longitude: real("longitude"),

  // Knock Score (0-100)
  knockScore: integer("knock_score").default(0),
  scoreTier: text("score_tier").notNull().default("skip"), // priority | strong | backup | skip

  // Scoring factors
  yearBuiltMin: integer("year_built_min"),
  yearBuiltMax: integer("year_built_max"),
  yearBuiltAvg: integer("year_built_avg"),
  isGas: boolean("is_gas"),
  ownerOccupancyPct: real("owner_occupancy_pct"),
  medianIncome: integer("median_income"),
  medianHomeValue: integer("median_home_value"),
  longOwnershipPct: real("long_ownership_pct"), // % owned 15+ years
  roofScore: integer("roof_score"), // 1-10 solar suitability
  englishSpeakingPct: real("english_speaking_pct"),

  // Score breakdown (stored for display)
  scoreBreakdown: text("score_breakdown"), // JSON string

  // Route planning state
  lastKnockedAt: timestamp("last_knocked_at", { withTimezone: true }),
  doorsKnocked: integer("doors_knocked").notNull().default(0),

  // Territory progress override
  coverageOverrideStatus: text("coverage_override_status"),
  coverageOverrideAt: timestamp("coverage_override_at", { withTimezone: true }),
  coverageOverrideByUserId: integer("coverage_override_by_user_id").references(() => usersTable.id, {
    onDelete: "set null",
  }),

  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertNeighborhoodSchema = createInsertSchema(neighborhoodsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertNeighborhood = z.infer<typeof insertNeighborhoodSchema>;
export type Neighborhood = typeof neighborhoodsTable.$inferSelect;
