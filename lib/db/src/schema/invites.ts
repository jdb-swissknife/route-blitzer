import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { teamsTable } from "./teams";
import { usersTable } from "./users";

export const invitesTable = pgTable("invites", {
  id: serial("id").primaryKey(),
  /** 32-byte url-safe base64 token */
  token: text("token").notNull().unique(),
  /** 6-char short code, no ambiguous characters (0/O/1/I/l) */
  shortCode: text("short_code").notNull().unique(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  /** Destination/contact email captured by the manager; delivery may be manual. */
  email: text("email"),
  role: text("role").notNull(), // 'manager' | 'rep'
  /** New invites are issued from the authenticated manager's canonical team. */
  teamId: integer("team_id").references(() => teamsTable.id, { onDelete: "set null" }),
  createdBy: integer("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  redeemedBy: integer("redeemed_by").references(() => usersTable.id, { onDelete: "set null" }),
});

export const insertInviteSchema = createInsertSchema(invitesTable).omit({ id: true });
export type InsertInvite = z.infer<typeof insertInviteSchema>;
export type Invite = typeof invitesTable.$inferSelect;
