import { index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { teamsTable } from "./teams";
import { usersTable } from "./users";

export const TEAM_MEMBERSHIP_ROLES = ["leader", "manager", "rep"] as const;
export type TeamMembershipRole = (typeof TEAM_MEMBERSHIP_ROLES)[number];

export const TEAM_MEMBERSHIP_STATUSES = ["active", "paused", "deactivated"] as const;
export type TeamMembershipStatus = (typeof TEAM_MEMBERSHIP_STATUSES)[number];

export const teamMembershipsTable = pgTable(
  "team_memberships",
  {
    id: serial("id").primaryKey(),
    teamId: integer("team_id")
      .notNull()
      .references(() => teamsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),
    role: text("role").notNull().default("rep"), // leader | manager | rep
    status: text("status").notNull().default("active"), // active | paused | deactivated
    hiredAt: timestamp("hired_at", { withTimezone: true }).notNull().defaultNow(),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    statusReason: text("status_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("team_memberships_team_user_uq").on(t.teamId, t.userId),
    index("team_memberships_user_idx").on(t.userId),
    index("team_memberships_team_status_idx").on(t.teamId, t.status),
  ],
);

export const insertTeamMembershipSchema = createInsertSchema(teamMembershipsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertTeamMembership = z.infer<typeof insertTeamMembershipSchema>;
export type TeamMembership = typeof teamMembershipsTable.$inferSelect;
