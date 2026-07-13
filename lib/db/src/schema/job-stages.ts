import { pgTable, text, serial, timestamp, integer, index, bigint } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { appointmentsTable } from "./appointments";
import { homesTable } from "./homes";
import { usersTable } from "./users";

/**
 * A scheduled stage of a closed-won job (site survey, installation).
 *
 * A "job" is the lifecycle of a closed-won appointment through survey and
 * installation. Each stage is a scheduled event the owning rep (the closer)
 * attends. closed_won auto-creates site_survey; site_survey completion
 * auto-creates installation. Same rep owns every stage of the job.
 *
 *   Visit -> Appointment [scheduled]
 *     -> closed_won
 *       -> job_stages site_survey [scheduled]
 *         -> completed
 *           -> job_stages installation [scheduled]
 *             -> completed (job done)
 */
export const jobStagesTable = pgTable(
  "job_stages",
  {
    id: serial("id").primaryKey(),
    /** The closed-won appointment this stage belongs to. Cascade-deletes with it. */
    appointmentId: integer("appointment_id")
      .notNull()
      .references(() => appointmentsTable.id, { onDelete: "cascade" }),
    /** Denormalized home reference for queries without joining appointments. */
    homeId: integer("home_id").references(() => homesTable.id, { onDelete: "set null" }),
    /** site_survey | installation */
    stageType: text("stage_type").notNull(),
    /** scheduled | completed | cancelled */
    status: text("status").notNull().default("scheduled"),
    /** When the stage is scheduled to happen. */
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    /** Set when status -> completed. */
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /**
     * The closer who closed the deal. Set at creation, never changes.
     * Same rep owns every stage of the job.
     */
    ownerUserId: integer("owner_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "set null" }),
    notes: text("notes"),
    /** Installation outcome: installed | failed | delayed. NULL for survey. */
    outcome: text("outcome"),
    /**
     * Final deal value (USD cents) for the installation stage after change
     * orders. Copied from the appointment at install creation, editable when
     * the installation is completed. 0 when unset.
     */
    dealValueCents: bigint("deal_value_cents", { mode: "number" }).notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("job_stages_appointment_id_idx").on(t.appointmentId),
    index("job_stages_owner_user_id_idx").on(t.ownerUserId),
    index("job_stages_status_idx").on(t.status),
    index("job_stages_stage_type_idx").on(t.stageType),
  ],
);

export const insertJobStageSchema = createInsertSchema(jobStagesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertJobStage = z.infer<typeof insertJobStageSchema>;
export type JobStage = typeof jobStagesTable.$inferSelect;

/** Canonical stage types in lifecycle order. */
export const JOB_STAGE_TYPES = ["site_survey", "installation"] as const;
export type JobStageType = (typeof JOB_STAGE_TYPES)[number];

/** Stage statuses. */
export const JOB_STAGE_STATUSES = ["scheduled", "completed", "cancelled"] as const;
export type JobStageStatus = (typeof JOB_STAGE_STATUSES)[number];

/** Installation outcomes (survey has no outcome field). */
export const INSTALLATION_OUTCOMES = ["installed", "failed", "delayed"] as const;
export type InstallationOutcome = (typeof INSTALLATION_OUTCOMES)[number];

/**
 * Default scheduled offsets from the trigger event.
 * site_survey: 5 days after closed_won.
 * installation: 10 days after site_survey completion.
 */
export const STAGE_DEFAULT_OFFSETS_DAYS: Record<JobStageType, number> = {
  site_survey: 5,
  installation: 10,
};
