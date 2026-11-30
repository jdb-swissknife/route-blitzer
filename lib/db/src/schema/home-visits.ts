import { pgTable, text, serial, timestamp, integer, boolean, index, uniqueIndex, jsonb, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { neighborhoodsTable } from "./neighborhoods";
import { homesTable } from "./homes";
import { usersTable } from "./users";
import { blitzCampaignsTable } from "./blitz-campaigns";

export const homeVisitsTable = pgTable("home_visits", {
  id: serial("id").primaryKey(),
  neighborhoodId: integer("neighborhood_id").notNull().references(() => neighborhoodsTable.id, { onDelete: "cascade" }),
  homeId: integer("home_id").references(() => homesTable.id, { onDelete: "set null" }),
  /** Single rep MVP: just a label, no auth */
  repName: text("rep_name"),
  repUserId: integer("rep_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  /** Nullable: only new visits with defensible server campaign context are attributed. */
  blitzCampaignId: integer("blitz_campaign_id").references(() => blitzCampaignsTable.id, { onDelete: "set null" }),
  /** Client-generated retry key; nullable for historical rows. */
  clientRequestId: text("client_request_id"),
  /** Immutable canonical POST intent; null on pre-fingerprint historical visits. */
  requestFingerprint: text("request_fingerprint"),
  /** Optional appointment being completed; the original booking remains a separate row. */
  appointmentId: integer("appointment_id"),
  streetAddress: text("street_address"),
  /** County owners are provenance, never a resident/contact identity. */
  parcelPrefill: jsonb("parcel_prefill"),
  noAdvertisingMail: boolean("no_advertising_mail").notNull().default(false),
  visitedAt: timestamp("visited_at", { withTimezone: true }).notNull().defaultNow(),
  /** not_home | callback | book | not_interested */
  outcome: text("outcome").notNull().default("not_home"),
  contactName: text("contact_name"),
  contactPhone: text("contact_phone"),
  /** Optional homeowner-provided email; not a campaign interest or marketing consent. */
  contactEmail: text("contact_email"),
  // Door-confirmed details
  hvacAge: text("hvac_age"),
  hvacBrand: text("hvac_brand"),
  /** Door-confirmed HVAC condition: old_needs_replacement | aging | good_recent | null */
  hvacCondition: text("hvac_condition"),
  /** Door-confirmed roof condition: needs_replacement | aging | good | null */
  roofCondition: text("roof_condition"),
  hasGas: boolean("has_gas"),
  /** yes | no | unknown - confirmed at the door, never assumed from data */
  heareEligible: text("heare_eligible").default("unknown"),
  financingStatus: text("financing_status"),
  productContext: text("product_context"),
  solarDisposition: text("solar_disposition"),
  /** Optional contact observation for a not-home visit. */
  doorContactObservation: text("door_contact_observation"),
  /** Optional pitch-progress detail for a not-interested visit. */
  solarPitchStatus: text("solar_pitch_status"),
  homeownerStatus: text("homeowner_status"),
  hoaStatus: text("hoa_status"),
  financingReadiness: text("financing_readiness"),
  shadeConcern: text("shade_concern"),
  propertyType: text("property_type"),
  nextActionDate: timestamp("next_action_date", { withTimezone: true }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("home_visits_blitz_campaign_idx").on(t.blitzCampaignId, t.visitedAt),
  check("home_visits_parcel_no_mail", sql`${t.parcelPrefill} IS NULL OR (${t.noAdvertisingMail} = true AND ${t.parcelPrefill}->'restrictions'->>'noAdvertisingMail' = 'true') IS TRUE`),
  uniqueIndex("home_visits_client_request_uq").on(t.clientRequestId).where(sql`${t.clientRequestId} IS NOT NULL`),
]);

export const insertHomeVisitSchema = createInsertSchema(homeVisitsTable).omit({ id: true, createdAt: true });
export type InsertHomeVisit = z.infer<typeof insertHomeVisitSchema>;
export type HomeVisit = typeof homeVisitsTable.$inferSelect;
