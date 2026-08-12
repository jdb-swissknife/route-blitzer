import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { teamMembershipsTable } from "./team-memberships";
import { usersTable } from "./users";

export const teamMemberStatusEventsTable = pgTable(
  "team_member_status_events",
  {
    id: serial("id").primaryKey(),
    teamMembershipId: integer("team_membership_id")
      .notNull()
      .references(() => teamMembershipsTable.id, { onDelete: "restrict" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    reason: text("reason"),
    changedByUserId: integer("changed_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("team_member_status_events_membership_idx").on(t.teamMembershipId, t.changedAt),
    index("team_member_status_events_actor_idx").on(t.changedByUserId),
  ],
);

export const insertTeamMemberStatusEventSchema = createInsertSchema(teamMemberStatusEventsTable).omit({
  id: true,
  changedAt: true,
});
export type InsertTeamMemberStatusEvent = z.infer<typeof insertTeamMemberStatusEventSchema>;
export type TeamMemberStatusEvent = typeof teamMemberStatusEventsTable.$inferSelect;
