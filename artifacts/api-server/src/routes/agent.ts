import { Router, type IRouter } from "express";
import { desc, gt, gte, and, isNotNull, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  homeVisitsTable,
  neighborhoodsTable,
  agentSuggestionsTable,
  agentRunsTable,
  repInsightsTable,
} from "@workspace/db";
import { requireAgentKey } from "../middlewares/agent-auth";
import { suggestionBus } from "../lib/suggestion-bus";
import { runCalendarAgent, runWeeklyLoadBalance } from "../lib/calendar-agent";

/**
 * Agent-facing surface for the coaching agent. Everything here requires
 *   Authorization: Bearer <AGENT_API_KEY>
 *
 *   GET   /api/agent/context    -- recent visits + upcoming callbacks snapshot
 *   GET   /api/agent/visits     -- recent visits for a repName (query home_visits)
 *   POST  /api/agent/suggestions -- push a suggestion (dedupeKey => upsert)
 *   POST  /api/agent/runs       -- open a run (returns id)
 *   PATCH /api/agent/runs/:id   -- report run lifecycle status
 *   POST  /api/agent/rep-insights -- upsert insight by (repName, type)
 *
 * The agent is advisory only: nothing written here triggers app-side automation.
 */
const router: IRouter = Router();

router.use("/agent", requireAgentKey);

// ---------------------------------------------------------------------------
// Context: recent visits + upcoming callbacks
// ---------------------------------------------------------------------------

router.get("/agent/context", async (req, res): Promise<void> => {
  const repName = typeof req.query.repName === "string" ? req.query.repName : undefined;
  const days = Math.min(Number(req.query.days ?? 30), 365);

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const conditions: SQL[] = [gte(homeVisitsTable.visitedAt, since)];
  if (repName) conditions.push(eq(homeVisitsTable.repName, repName));

  const [recentVisits, upcomingCallbacks] = await Promise.all([
    db
      .select({
        id: homeVisitsTable.id,
        neighborhoodId: homeVisitsTable.neighborhoodId,
        neighborhoodName: neighborhoodsTable.name,
        repName: homeVisitsTable.repName,
        streetAddress: homeVisitsTable.streetAddress,
        outcome: homeVisitsTable.outcome,
        contactName: homeVisitsTable.contactName,
        hvacAge: homeVisitsTable.hvacAge,
        hvacBrand: homeVisitsTable.hvacBrand,
        hvacCondition: homeVisitsTable.hvacCondition,
        hasGas: homeVisitsTable.hasGas,
        financingStatus: homeVisitsTable.financingStatus,
        notes: homeVisitsTable.notes,
        nextActionDate: homeVisitsTable.nextActionDate,
        occurredAt: homeVisitsTable.visitedAt,
      })
      .from(homeVisitsTable)
      .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(homeVisitsTable.visitedAt))
      .limit(100),
    repName
      ? db
          .select({
            visitId: homeVisitsTable.id,
            neighborhoodName: neighborhoodsTable.name,
            streetAddress: homeVisitsTable.streetAddress,
            outcome: homeVisitsTable.outcome,
            nextActionDate: homeVisitsTable.nextActionDate,
            contactName: homeVisitsTable.contactName,
          })
          .from(homeVisitsTable)
          .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
          .where(
            and(
              eq(homeVisitsTable.repName, repName),
              isNotNull(homeVisitsTable.nextActionDate),
              gte(homeVisitsTable.nextActionDate, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)),
            ),
          )
          .orderBy(homeVisitsTable.nextActionDate)
      : Promise.resolve([]),
  ]);

  res.json({
    recentVisits,
    upcomingCallbacks,
    generatedAt: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// Visits: reuse the coach.ts-style query for a single rep
// ---------------------------------------------------------------------------

router.get("/agent/visits", async (req, res): Promise<void> => {
  const repName = typeof req.query.repName === "string" ? req.query.repName : undefined;
  if (!repName) {
    res.status(400).json({ error: "repName query parameter is required" });
    return;
  }

  const daysParam = typeof req.query.days === "string" ? Number(req.query.days) : 30;
  const days = Number.isFinite(daysParam) ? Math.min(Math.max(daysParam, 1), 365) : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const limit = Math.min(Number(req.query.limit ?? 100), 500);

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      neighborhoodId: homeVisitsTable.neighborhoodId,
      neighborhoodName: neighborhoodsTable.name,
      repName: homeVisitsTable.repName,
      streetAddress: homeVisitsTable.streetAddress,
      outcome: homeVisitsTable.outcome,
      contactName: homeVisitsTable.contactName,
      hvacAge: homeVisitsTable.hvacAge,
      hvacBrand: homeVisitsTable.hvacBrand,
      hvacCondition: homeVisitsTable.hvacCondition,
      hasGas: homeVisitsTable.hasGas,
      financingStatus: homeVisitsTable.financingStatus,
      nextActionDate: homeVisitsTable.nextActionDate,
      notes: homeVisitsTable.notes,
      occurredAt: homeVisitsTable.visitedAt,
    })
    .from(homeVisitsTable)
    .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(eq(homeVisitsTable.repName, repName), gte(homeVisitsTable.visitedAt, since)))
    .orderBy(desc(homeVisitsTable.visitedAt))
    .limit(limit);

  res.json({ repName, rangeDays: days, visits, generatedAt: new Date().toISOString() });
});

// ---------------------------------------------------------------------------
// Suggestions (write)
// ---------------------------------------------------------------------------

const CreateSuggestionBody = z.object({
  externalId: z.string().max(200).optional(),
  agentRunId: z.number().int().positive().optional(),
  type: z
    .enum(["callback_reminder", "nearby_prospect", "coaching", "debrief", "closer_handoff", "other"])
    .default("other"),
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(5000),
  repName: z.string().max(200).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  priorityScore: z.number().min(0).max(1).optional(),
  dedupeKey: z.string().max(300).optional(),
  actionLabel: z.string().max(100).optional(),
  actionUrl: z.string().max(1000).optional(),
  expiresAt: z.iso.datetime({ offset: true }).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

router.post("/agent/suggestions", async (req, res): Promise<void> => {
  const parsed = CreateSuggestionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const b = parsed.data;

  const values = {
    externalId: b.externalId ?? null,
    agentRunId: b.agentRunId ?? null,
    type: b.type,
    title: b.title,
    body: b.body,
    repName: b.repName ?? null,
    priority: b.priority,
    priorityScore: b.priorityScore ?? null,
    dedupeKey: b.dedupeKey ?? null,
    actionLabel: b.actionLabel ?? null,
    actionUrl: b.actionUrl ?? null,
    expiresAt: b.expiresAt ? new Date(b.expiresAt) : null,
    data: b.data ?? null,
    source: "agent",
  };

  let suggestion;
  let deduped = false;

  if (b.dedupeKey) {
    const [row] = await db
      .insert(agentSuggestionsTable)
      .values(values)
      .onConflictDoUpdate({
        target: agentSuggestionsTable.dedupeKey,
        set: {
          externalId: values.externalId,
          agentRunId: values.agentRunId,
          type: values.type,
          title: values.title,
          body: values.body,
          repName: values.repName,
          priority: values.priority,
          priorityScore: values.priorityScore,
          actionLabel: values.actionLabel,
          actionUrl: values.actionUrl,
          expiresAt: values.expiresAt,
          data: values.data,
        },
      })
      .returning();
    suggestion = row;
    deduped = (suggestion.createdAt?.getTime() ?? 0) < Date.now() - 2000;
  } else {
    const [row] = await db.insert(agentSuggestionsTable).values(values).returning();
    suggestion = row;
  }

  suggestionBus.publish(suggestion);
  res.status(deduped ? 200 : 201).json(suggestion);
});

// ---------------------------------------------------------------------------
// Agent run lifecycle
// ---------------------------------------------------------------------------

const RunParams = z.object({ id: z.coerce.number().int().positive() });
const PatchRunBody = z.object({
  status: z.enum(["queued", "running", "completed", "failed", "skipped"]),
  externalRunId: z.string().max(200).optional(),
  error: z.string().max(5000).optional(),
  output: z.record(z.string(), z.unknown()).optional(),
});

router.patch("/agent/runs/:id", async (req, res): Promise<void> => {
  const params = RunParams.safeParse(req.params);
  const body = PatchRunBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: (params.success ? body : params).error?.message });
    return;
  }

  const now = new Date();
  const set: Record<string, unknown> = { status: body.data.status };
  if (body.data.externalRunId !== undefined) set.externalRunId = body.data.externalRunId;
  if (body.data.error !== undefined) set.error = body.data.error;
  if (body.data.output !== undefined) set.output = body.data.output;
  if (body.data.status === "running") set.startedAt = now;
  if (["completed", "failed", "skipped"].includes(body.data.status)) set.finishedAt = now;

  const [updated] = await db
    .update(agentRunsTable)
    .set(set)
    .where(eq(agentRunsTable.id, params.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Agent run not found" });
    return;
  }
  res.json(updated);
});

const CreateRunBody = z.object({
  eventType: z.string().min(1).max(200),
  eventId: z.string().min(1).max(200).optional(),
  externalRunId: z.string().max(200).optional(),
  correlationId: z.string().max(200).optional(),
  status: z.enum(["queued", "running"]).optional(),
});

router.post("/agent/runs", async (req, res): Promise<void> => {
  const body = CreateRunBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const now = new Date();
  const status = body.data.status ?? "queued";
  const eventId =
    body.data.eventId ?? `agent-run:${body.data.eventType}:${now.toISOString()}`;

  const [created] = await db
    .insert(agentRunsTable)
    .values({
      eventId,
      eventType: body.data.eventType,
      externalRunId: body.data.externalRunId ?? null,
      correlationId: body.data.correlationId ?? null,
      status,
      startedAt: status === "running" ? now : null,
    })
    .returning();

  res.status(201).json(created);
});

// ---------------------------------------------------------------------------
// Rep insights (advisory persistence; upserts are idempotent)
// ---------------------------------------------------------------------------

const RepInsightBody = z.object({
  repName: z.string().min(1).max(200),
  agentRunId: z.number().int().positive().optional(),
  type: z.string().min(1).max(100),
  summary: z.string().min(1).max(5000),
  score: z.number().min(0).max(1).optional(),
  periodStart: z.iso.datetime({ offset: true }).optional(),
  periodEnd: z.iso.datetime({ offset: true }).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

router.post("/agent/rep-insights", async (req, res): Promise<void> => {
  const parsed = RepInsightBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const b = parsed.data;
  const [row] = await db
    .insert(repInsightsTable)
    .values({
      repName: b.repName,
      agentRunId: b.agentRunId ?? null,
      type: b.type,
      summary: b.summary,
      score: b.score ?? null,
      periodStart: b.periodStart ? new Date(b.periodStart) : null,
      periodEnd: b.periodEnd ? new Date(b.periodEnd) : null,
      data: b.data ?? null,
    })
    .onConflictDoUpdate({
      target: [repInsightsTable.repName, repInsightsTable.type],
      set: {
        agentRunId: b.agentRunId ?? null,
        summary: b.summary,
        score: b.score ?? null,
        periodStart: b.periodStart ? new Date(b.periodStart) : null,
        periodEnd: b.periodEnd ? new Date(b.periodEnd) : null,
        data: b.data ?? null,
        updatedAt: sql`now()`,
      },
    })
    .returning();
  res.status(200).json(row);
});

// ---------------------------------------------------------------------------
// Calendar coordinator (cron-triggered)
// ---------------------------------------------------------------------------

router.post("/agent/calendar-check", async (req, res): Promise<void> => {
  const weekly = req.query.weekly === "true" || req.query.weekly === "1";
  const now = new Date();
  try {
    const result = weekly
      ? await runWeeklyLoadBalance(now)
      : await runCalendarAgent(now);
    res.json({ triggered: true, result, generatedAt: now.toISOString() });
  } catch (err) {
    res.status(500).json({
      error: "Calendar check failed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

export default router;
