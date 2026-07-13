/**
 * Per-visit coaching runner.
 *
 * Instead of aggregate pattern analysis (cold_streak etc.), this reviews each
 * individual visit's details -- HVAC findings, notes, objections, outcome --
 * and generates a coaching card about the conversation quality and what could
 * improve.
 *
 * LLM-driven because deterministic rules can't assess how well a door
 * conversation went. Falls back to a simple acknowledgement card if the LLM
 * is unavailable.
 */
import { desc, eq, and, gte, sql, isNotNull } from "drizzle-orm";
import {
  db,
  homeVisitsTable,
  neighborhoodsTable,
  agentSuggestionsTable,
  agentRunsTable,
  appointmentsTable,
  usersTable,
} from "@workspace/db";
import { suggestionBus } from "./suggestion-bus";
import { generateVisitCoaching } from "./llm-coaching";
import { generateCloserHandoff } from "./llm-handoff";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Look up the assigned closer for a visit's appointment.
 * Returns the closer's repName (username) and appointment details, or null
 * if no appointment exists or no closer is assigned.
 */
async function findAssignedCloserForVisit(
  visitId: number,
): Promise<{
  closerRepName: string;
  appointmentId: number;
  scheduledAt: Date;
  status: string;
} | null> {
  const [row] = await db
    .select({
      appointmentId: appointmentsTable.id,
      scheduledAt: appointmentsTable.scheduledAt,
      status: appointmentsTable.status,
      closerUsername: usersTable.username,
    })
    .from(appointmentsTable)
    .innerJoin(usersTable, eq(appointmentsTable.closerUserId, usersTable.id))
    .where(and(eq(appointmentsTable.homeVisitId, visitId), isNotNull(appointmentsTable.closerUserId)))
    .orderBy(desc(appointmentsTable.scheduledAt))
    .limit(1);

  if (!row) return null;
  return {
    closerRepName: row.closerUsername,
    appointmentId: row.appointmentId,
    scheduledAt: row.scheduledAt,
    status: row.status,
  };
}

export interface VisitCoachingInput {
  visitId: number;
  repName: string | null;
  outcome: string;
  streetAddress: string | null;
  neighborhoodName: string | null;
  contactName: string | null;
  hvacAge: string | null;
  hvacBrand: string | null;
  hvacCondition: string | null;
  hasGas: boolean | null;
  financingStatus: string | null;
  notes: string | null;
  visitedAt: Date;
}

export interface RepRunResult {
  rep: string;
  reviewed: number;
  coached: number;
  handoffs: number;
  skipped: number;
}

/**
 * Run per-visit coaching for a single rep.
 * Reviews all visits from the last N days that haven't been coached yet
 * (tracked via dedupeKey per visit).
 */
/**
 * Load a single visit (with neighborhood join) as coaching input.
 * Returns null if the visit doesn't exist.
 */
async function loadVisitForCoaching(
  visitId: number,
): Promise<VisitCoachingInput | null> {
  const [visit] = await db
    .select({
      visitId: homeVisitsTable.id,
      repName: homeVisitsTable.repName,
      outcome: homeVisitsTable.outcome,
      streetAddress: homeVisitsTable.streetAddress,
      neighborhoodName: neighborhoodsTable.name,
      contactName: homeVisitsTable.contactName,
      hvacAge: homeVisitsTable.hvacAge,
      hvacBrand: homeVisitsTable.hvacBrand,
      hvacCondition: homeVisitsTable.hvacCondition,
      hasGas: homeVisitsTable.hasGas,
      financingStatus: homeVisitsTable.financingStatus,
      notes: homeVisitsTable.notes,
      visitedAt: homeVisitsTable.visitedAt,
    })
    .from(homeVisitsTable)
    .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
    .where(eq(homeVisitsTable.id, visitId))
    .limit(1);
  return visit ?? null;
}

/**
 * Run per-visit coaching + closer handoff (if booked) for a single visit.
 *
 * This is the core per-visit routine. It is called:
 *   - Automatically after a visit is created (fire-and-forget in home-visits.ts)
 *   - By runCoachingForRep for each of a rep's recent visits
 *   - By runCoachingAll via runCoachingForRep
 *
 * Never throws. Returns one of:
 *   - "coached"  : coaching card generated
 *   - "handoff"  : coaching + handoff generated (booked visit)
 *   - "skipped"  : visit has no notes (<10 chars) or LLM returned null
 *   - "failed"   : LLM or DB error
 *
 * Dedupe is via dedupeKey (visit-coaching:{id}, closer-handoff:{id}[:closer:{name}]),
 * so re-running on the same visit updates the existing card rather than duplicating.
 */
export async function runCoachingForVisit(
  visitId: number,
  now: Date = new Date(),
): Promise<"coached" | "handoff" | "skipped" | "failed"> {
  const visit = await loadVisitForCoaching(visitId);
  if (!visit) return "failed";

  const repName = visit.repName ?? "unknown";

  // Skip visits with no notes -- nothing to coach on
  if (!visit.notes || visit.notes.trim().length < 10) {
    return "skipped";
  }

  // Open a run for this visit coaching
  const [run] = await db
    .insert(agentRunsTable)
    .values({
      eventType: "visit_coaching",
      eventId: `visit-coaching:${repName}:${visit.visitId}`,
      status: "running",
      startedAt: now,
    })
    .returning();

  try {
    const coaching = await generateVisitCoaching(visit);

    if (!coaching) {
      await db
        .update(agentRunsTable)
        .set({ status: "skipped", finishedAt: new Date() })
        .where(eq(agentRunsTable.id, run.id));
      return "skipped";
    }

    const dedupeKey = `visit-coaching:${visit.visitId}`;

    const [suggestion] = await db
      .insert(agentSuggestionsTable)
      .values({
        type: "coaching",
        title: coaching.title,
        body: coaching.body,
        repName,
        priority: coaching.priority ?? "normal",
        dedupeKey,
        agentRunId: run.id,
        source: "agent",
        data: {
          visitId: visit.visitId,
          outcome: visit.outcome,
          contactName: visit.contactName,
          streetAddress: visit.streetAddress,
          neighborhoodName: visit.neighborhoodName,
          strengths: coaching.strengths,
          improvements: coaching.improvements,
          keyInsight: coaching.keyInsight,
        },
      })
      .onConflictDoUpdate({
        target: agentSuggestionsTable.dedupeKey,
        set: {
          title: coaching.title,
          body: coaching.body,
          agentRunId: run.id,
          data: {
            visitId: visit.visitId,
            outcome: visit.outcome,
            contactName: visit.contactName,
            streetAddress: visit.streetAddress,
            neighborhoodName: visit.neighborhoodName,
            strengths: coaching.strengths,
            improvements: coaching.improvements,
            keyInsight: coaching.keyInsight,
          },
        },
      })
      .returning();

    suggestionBus.publish(suggestion);

    await db
      .update(agentRunsTable)
      .set({ status: "completed", finishedAt: new Date() })
      .where(eq(agentRunsTable.id, run.id));

    // --- Closer handoff for booked visits ---
    if (visit.outcome === "book") {
      try {
        const handoff = await generateCloserHandoff(visit);
        if (handoff) {
          const handoffDedupeKey = `closer-handoff:${visit.visitId}`;

          // Look up assigned closer for this visit's appointment
          const assignment = await findAssignedCloserForVisit(visit.visitId);

          // Format appointment details for the card
          const apptInfo = assignment
            ? {
                appointmentId: assignment.appointmentId,
                scheduledAt: assignment.scheduledAt.toISOString(),
                status: assignment.status,
                formatted: assignment.scheduledAt.toLocaleString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                }),
              }
            : null;

          // Build enriched card body with appointment details
          const apptLine = apptInfo
            ? `\n\nAppointments: ${apptInfo.formatted} (${apptInfo.status})`
            : "";
          const enrichedBody = `${handoff.body}${apptLine}`;

          const [handoffRun] = await db
            .insert(agentRunsTable)
            .values({
              eventType: "closer_handoff",
              eventId: `closer-handoff:${repName}:${visit.visitId}`,
              status: "completed",
              startedAt: now,
              finishedAt: new Date(),
            })
            .returning();

          // Route to assigned closer if one exists.
          // The knocker ALWAYS sees the handoff card too (vested interest).
          const targetRepNames = new Set<string>([repName]);
          if (assignment && assignment.closerRepName !== repName) {
            targetRepNames.add(assignment.closerRepName);
          }

          for (const targetRepName of targetRepNames) {
            // Each target gets its own dedupeKey suffix so they don't collide
            const targetDedupeKey =
              targetRepName === repName
                ? handoffDedupeKey
                : `${handoffDedupeKey}:closer:${assignment!.closerRepName}`;

            const [handoffCard] = await db
              .insert(agentSuggestionsTable)
              .values({
                type: "closer_handoff",
                title: handoff.title,
                body: enrichedBody,
                repName: targetRepName,
                priority: "high",
                dedupeKey: targetDedupeKey,
                agentRunId: handoffRun.id,
                source: "agent",
                data: {
                  visitId: visit.visitId,
                  outcome: visit.outcome,
                  contactName: visit.contactName,
                  streetAddress: visit.streetAddress,
                  neighborhoodName: visit.neighborhoodName,
                  systemSummary: handoff.systemSummary,
                  homeownerPriorities: handoff.homeownerPriorities,
                  objections: handoff.objections,
                  recommendedApproach: handoff.recommendedApproach,
                  appointment: apptInfo,
                  routedToCloser: targetRepName !== repName,
                },
              })
              .onConflictDoUpdate({
                target: agentSuggestionsTable.dedupeKey,
                set: {
                  title: handoff.title,
                  body: enrichedBody,
                  agentRunId: handoffRun.id,
                  data: {
                    visitId: visit.visitId,
                    outcome: visit.outcome,
                    contactName: visit.contactName,
                    streetAddress: visit.streetAddress,
                    neighborhoodName: visit.neighborhoodName,
                    systemSummary: handoff.systemSummary,
                    homeownerPriorities: handoff.homeownerPriorities,
                    objections: handoff.objections,
                    recommendedApproach: handoff.recommendedApproach,
                    appointment: apptInfo,
                    routedToCloser: targetRepName !== repName,
                  },
                },
              })
              .returning();

            suggestionBus.publish(handoffCard);
          }
          return "handoff";
        }
      } catch {
        // Closer handoff is best-effort; don't fail the coaching run
      }
    }

    return "coached";
  } catch (err) {
    await db
      .update(agentRunsTable)
      .set({
        status: "failed",
        finishedAt: new Date(),
        error: err instanceof Error ? err.message : String(err),
      })
      .where(eq(agentRunsTable.id, run.id));
    return "failed";
  }
}

export async function runCoachingForRep(
  repName: string,
  lookbackDays: number = 14,
  now: Date = new Date(),
): Promise<RepRunResult> {
  const since = new Date(now.getTime() - lookbackDays * DAY_MS);

  const visits = await db
    .select({ id: homeVisitsTable.id })
    .from(homeVisitsTable)
    .where(and(eq(homeVisitsTable.repName, repName), gte(homeVisitsTable.visitedAt, since)))
    .orderBy(desc(homeVisitsTable.visitedAt))
    .limit(30);

  const result: RepRunResult = { rep: repName, reviewed: 0, coached: 0, handoffs: 0, skipped: 0 };

  for (const { id } of visits) {
    const status = await runCoachingForVisit(id, now);
    // Skip visits with no notes aren't "reviewed"
    if (status === "skipped" || status === "failed") {
      result.skipped++;
      continue;
    }
    result.reviewed++;
    if (status === "coached") result.coached++;
    if (status === "handoff") {
      result.coached++;
      result.handoffs++;
    }
  }

  return result;
}

/**
 * Run coaching for all reps with recent visits.
 */
export async function runCoachingAll(
  lookbackDays: number = 14,
  now: Date = new Date(),
): Promise<RepRunResult[]> {
  const since = new Date(now.getTime() - lookbackDays * DAY_MS);

  const reps = await db
    .select({ repName: homeVisitsTable.repName })
    .from(homeVisitsTable)
    .where(and(
      gte(homeVisitsTable.visitedAt, since),
      isNotNull(homeVisitsTable.notes),
      sql`length(coalesce(${homeVisitsTable.notes}, '')) > 10`,
    ))
    .groupBy(homeVisitsTable.repName);

  const results: RepRunResult[] = [];
  for (const { repName } of reps) {
    if (!repName) continue;
    results.push(await runCoachingForRep(repName, lookbackDays, now));
  }
  return results;
}
