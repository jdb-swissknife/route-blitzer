#!/usr/bin/env tsx
/**
 * Route Blitzer coaching agent runner.
 *
 * Runs coaching + debrief behaviors for each active rep and posts suggestion
 * cards via the RB agent API. Designed to be invoked by a Hermes cron job.
 *
 * Usage:
 *   tsx run-coaching.ts [--api-url=http://localhost:8099/api] [--rep=John Bird]
 *
 * Requires AGENT_API_KEY in the environment.
 * Optional: OPENAI_API_KEY + COACHING_LLM_MODEL for LLM-enhanced coaching.
 */
import { DEFAULT_COACHING_CONFIG, analyzeVisits, buildCoachingTip, buildCoachingCard, isoWeekKey, endOfWeekIso, type RbVisit } from "./coaching";
import { buildDebrief } from "./debrief";
import { generateCoachingSuggestion } from "./llm";

// ---------------------------------------------------------------------------
// Config from CLI args
// ---------------------------------------------------------------------------

const API_URL = getArg("--api-url", "http://localhost:8099/api");
const SINGLE_REP = getArg("--rep", null);
const AGENT_KEY = process.env.AGENT_API_KEY;

if (!AGENT_KEY) {
  console.error("AGENT_API_KEY is required");
  process.exit(1);
}

function getArg(flag: string, fallback: string | null): string | null {
  const arg = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (arg) return arg.slice(flag.length + 1);
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${AGENT_KEY}` },
  });
  if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${AGENT_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${AGENT_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PATCH ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Run lifecycle helpers
// ---------------------------------------------------------------------------

interface AgentRun {
  id: number;
}

async function openRun(eventType: string): Promise<AgentRun> {
  return apiPost<AgentRun>("/agent/runs", { eventType, status: "running" });
}

async function closeRun(runId: number, status: string, output?: unknown, error?: string): Promise<void> {
  await apiPatch(`/agent/runs/${runId}`, { status, output, error });
}

// ---------------------------------------------------------------------------
// Context: get all reps with recent visits
// ---------------------------------------------------------------------------

interface AgentVisit {
  id: number;
  outcome: string;
  occurredAt: string;
  neighborhoodId: number | null;
  neighborhoodName: string | null;
  repName: string | null;
}

interface AgentContextResponse {
  recentVisits: AgentVisit[];
  upcomingCallbacks: unknown[];
}

async function getRepsWithVisits(): Promise<string[]> {
  // Pull last 30 days of visits across all reps, extract unique rep names
  const ctx = await apiGet<AgentContextResponse>("/agent/context?days=30");
  const reps = new Set<string>();
  for (const v of ctx.recentVisits) {
    if (v.repName) reps.add(v.repName);
  }
  return [...reps];
}

async function getRepVisits(repName: string): Promise<AgentVisit[]> {
  const res = await apiGet<{ visits: AgentVisit[] }>(`/agent/visits?repName=${encodeURIComponent(repName)}&days=14&limit=50`);
  return res.visits;
}

async function getRepAssignments(repName: string): Promise<number> {
  // For low_coverage: count assigned neighborhoods via my-zones endpoint
  // (agent API doesn't expose this; return 0 to skip coverage check)
  return 0;
}

// ---------------------------------------------------------------------------
// Behaviors
// ---------------------------------------------------------------------------

interface BehaviorResult {
  rep: string;
  coaching: "posted" | "skipped" | "no_pattern" | "not_enough_data";
  debrief: "posted" | "skipped" | "no_visits";
  llm?: "generated" | "skipped" | "failed";
  pattern?: string;
}

async function runForRep(repName: string, now: Date): Promise<BehaviorResult> {
  const result: BehaviorResult = { rep: repName, coaching: "skipped", debrief: "skipped" };

  const visits = await getRepVisits(repName);

  if (visits.length === 0) {
    result.coaching = "not_enough_data";
    result.debrief = "no_visits";
    return result;
  }

  // --- Coaching (weekly pattern analysis) ---
  if (visits.length >= DEFAULT_COACHING_CONFIG.minVisits) {
    const rbVisits: RbVisit[] = visits.map((v) => ({
      id: v.id,
      outcome: v.outcome,
      occurredAt: v.occurredAt,
      neighborhoodId: v.neighborhoodId,
    }));

    const analysis = analyzeVisits(rbVisits);
    const availableNeighborhoods = await getRepAssignments(repName);
    const tip = buildCoachingTip(
      analysis,
      DEFAULT_COACHING_CONFIG,
      availableNeighborhoods > 0 ? availableNeighborhoods : undefined,
    );

    if (tip) {
      result.pattern = tip.pattern;

      // Try LLM enhancement (optional)
      let llmCard = null;
      if (process.env.OPENAI_API_KEY) {
        const llmData = {
          repName,
          recentVisits: analysis.total,
          books: visits.filter((v) => v.outcome === "book").length,
          callbacks: visits.filter((v) => v.outcome === "callback").length,
          notHome: visits.filter((v) => v.outcome === "not_home").length,
          notInterested: visits.filter((v) => v.outcome === "not_interested").length,
          conversionRate: analysis.total > 0 ? analysis.positives / analysis.total : 0,
          coldStreak: analysis.coldStreak,
        };
        llmCard = await generateCoachingSuggestion(llmData);
        result.llm = llmCard ? "generated" : "failed";
      }

      const period = isoWeekKey(now, DEFAULT_COACHING_CONFIG.timeZone);
      const periodEnd = endOfWeekIso(now, DEFAULT_COACHING_CONFIG.timeZone);

      const run = await openRun("coaching");
      const card = llmCard
        ? {
            type: "coaching" as const,
            title: llmCard.title,
            body: llmCard.body,
            priority: "normal" as const,
            repName,
            dedupeKey: `agent:coaching:${repName}:${period}`,
            expiresAt: periodEnd,
            agentRunId: run.id,
            data: { pattern: tip.pattern, period, llm: true, insightScore: tip.insightScore },
          }
        : buildCoachingCard({ repName, tip, period, periodEnd, agentRunId: run.id });

      await apiPost("/agent/suggestions", card);

      // Persist insight
      await apiPost("/agent/rep-insights", {
        repName,
        type: tip.pattern,
        summary: tip.insightSummary,
        score: Number(tip.insightScore.toFixed(3)),
        periodEnd,
        data: {
          period,
          totalVisits: analysis.total,
          positives: analysis.positives,
          negatives: analysis.negatives,
          neutrals: analysis.neutrals,
          coldStreak: analysis.coldStreak,
          hotStreak: analysis.hotStreak,
        },
        agentRunId: run.id,
      }).catch(() => {}); // advisory

      await closeRun(run.id, "completed", { posted: 1, pattern: tip.pattern, period });
      result.coaching = "posted";
    } else {
      result.coaching = "no_pattern";
    }
  } else {
    result.coaching = "not_enough_data";
  }

  // --- Debrief (today's wrap) ---
  const todayStr = now.toISOString().slice(0, 10);
  const todayVisits = visits.filter((v) => v.occurredAt.slice(0, 10) === todayStr);

  if (todayVisits.length > 0) {
    const debriefInput = {
      repName,
      date: todayStr,
      visits: todayVisits.length,
      books: todayVisits.filter((v) => v.outcome === "book").length,
      callbacks: todayVisits.filter((v) => v.outcome === "callback").length,
      notHome: todayVisits.filter((v) => v.outcome === "not_home").length,
      notInterested: todayVisits.filter((v) => v.outcome === "not_interested").length,
      neighborhoods: new Set(todayVisits.map((v) => v.neighborhoodId).filter(Boolean)).size,
    };

    const card = buildDebrief(debriefInput);
    if (card) {
      const run = await openRun("debrief");
      await apiPost("/agent/suggestions", { ...card, agentRunId: run.id });
      await closeRun(run.id, "completed", { posted: 1, date: todayStr });
      result.debrief = "posted";
    }
  } else {
    result.debrief = "no_visits";
  }

  return result;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const now = new Date();
  console.log(`[coaching-agent] Starting run at ${now.toISOString()}`);

  const reps = SINGLE_REP ? [SINGLE_REP] : await getRepsWithVisits();
  console.log(`[coaching-agent] Processing ${reps.length} rep(s): ${reps.join(", ")}`);

  const results: BehaviorResult[] = [];
  for (const rep of reps) {
    try {
      const r = await runForRep(rep, now);
      results.push(r);
      console.log(`[coaching-agent] ${rep}: coaching=${r.coaching} debrief=${r.debrief}${r.pattern ? ` pattern=${r.pattern}` : ""}${r.llm ? ` llm=${r.llm}` : ""}`);
    } catch (err) {
      console.error(`[coaching-agent] ERROR for ${rep}:`, err instanceof Error ? err.message : err);
      results.push({ rep, coaching: "skipped", debrief: "skipped" });
    }
  }

  console.log(`[coaching-agent] Run complete. ${results.length} reps processed.`);
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error("[coaching-agent] Fatal:", err);
  process.exit(1);
});
