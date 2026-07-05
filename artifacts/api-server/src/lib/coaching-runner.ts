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
} from "@workspace/db";
import { suggestionBus } from "./suggestion-bus";
import { generateVisitCoaching } from "./llm-coaching";
import { generateCloserHandoff } from "./llm-handoff";

const DAY_MS = 24 * 60 * 60 * 1000;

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
export async function runCoachingForRep(
  repName: string,
  lookbackDays: number = 14,
  now: Date = new Date(),
): Promise<RepRunResult> {
  const since = new Date(now.getTime() - lookbackDays * DAY_MS);

  const visits: VisitCoachingInput[] = await db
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
    .where(and(eq(homeVisitsTable.repName, repName), gte(homeVisitsTable.visitedAt, since)))
    .orderBy(desc(homeVisitsTable.visitedAt))
    .limit(30);

  const result: RepRunResult = { rep: repName, reviewed: 0, coached: 0, handoffs: 0, skipped: 0 };

  for (const visit of visits) {
    // Skip visits with no notes -- nothing to coach on
    if (!visit.notes || visit.notes.trim().length < 10) {
      result.skipped++;
      continue;
    }

    result.reviewed++;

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
        result.skipped++;
        continue;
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

      result.coached++;

      // --- Closer handoff for booked visits ---
      if (visit.outcome === "book") {
        try {
          const handoff = await generateCloserHandoff(visit);
          if (handoff) {
            const handoffDedupeKey = `closer-handoff:${visit.visitId}`;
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

            const [handoffCard] = await db
              .insert(agentSuggestionsTable)
              .values({
                type: "closer_handoff",
                title: handoff.title,
                body: handoff.body,
                repName,
                priority: "high",
                dedupeKey: handoffDedupeKey,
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
                },
              })
              .onConflictDoUpdate({
                target: agentSuggestionsTable.dedupeKey,
                set: {
                  title: handoff.title,
                  body: handoff.body,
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
                  },
                },
              })
              .returning();

            suggestionBus.publish(handoffCard);
            result.handoffs++;
          }
        } catch {
          // Closer handoff is best-effort; don't fail the coaching run
        }
      }
    } catch (err) {
      await db
        .update(agentRunsTable)
        .set({
          status: "failed",
          finishedAt: new Date(),
          error: err instanceof Error ? err.message : String(err),
        })
        .where(eq(agentRunsTable.id, run.id));
      result.skipped++;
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
