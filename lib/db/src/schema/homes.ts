import { pgTable, text, serial, timestamp, integer, real, boolean, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { neighborhoodsTable } from "./neighborhoods";
import { usersTable } from "./users";

export const homesTable = pgTable(
  "homes",
  {
    id: serial("id").primaryKey(),
    neighborhoodId: integer("neighborhood_id").notNull().references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
    parcelId: text("parcel_id"),
    externalHomeKey: text("external_home_key"),
    displayAddress: text("display_address").notNull(),
    normalizedAddress: text("normalized_address").notNull(),
    latitude: real("latitude"),
    longitude: real("longitude"),
    ownerName: text("owner_name"),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    currentStatus: text("current_status").notNull().default("to_knock"),
    currentStatusUpdatedAt: timestamp("current_status_updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastVisitedAt: timestamp("last_visited_at", { withTimezone: true }),
    lastOutcome: text("last_outcome"),
    bookedForAt: timestamp("booked_for_at", { withTimezone: true }),
    lastRepName: text("last_rep_name"),
    lastRepUserId: integer("last_rep_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    heareEligible: text("heare_eligible"),
    hasGas: boolean("has_gas"),
    hvacAge: text("hvac_age"),
    suppressedReason: text("suppressed_reason"),
    notesSummary: text("notes_summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("homes_neighborhood_normalized_address_uq").on(t.neighborhoodId, t.normalizedAddress),
    index("homes_status_booked_idx").on(t.currentStatus, t.bookedForAt),
    index("homes_neighborhood_status_idx").on(t.neighborhoodId, t.currentStatus),
  ],
);

export const insertHomeSchema = createInsertSchema(homesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertHome = z.infer<typeof insertHomeSchema>;
export type Home = typeof homesTable.$inferSelect;
