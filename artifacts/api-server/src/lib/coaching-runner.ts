/**
 * Inline coaching runner for the api-server.
 * Ports the pure analysis from hermes-agent/src/coaching.ts and debrief.ts
 * so the manual trigger doesn't depend on tsx at runtime.
 */
import { desc, eq, gte, and, sql } from "drizzle-orm";
import {
  db,
  homeVisitsTable,
  neighborhoodsTable,
  agentSuggestionsTable,
  agentRunsTable,
  repInsightsTable,
} from "@workspace/db";
import { suggestionBus } from "./suggestion-bus";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const CFG = {
  timeZone: "America/New_York",
  minVisits: 5,
  maxLookback: 50,
  conversionThreshold: 0.15,
  coldStreakThreshold: 5,
  hotStreakThreshold: 3,
};

// ---------------------------------------------------------------------------
// Outcome parsing (RB vocabulary)
// ---------------------------------------------------------------------------

const POSITIVE = ["book", "callback", "callback_scheduled", "booked"];
const NEGATIVE = ["not_interested", "do_not_call"];

function categorizeOutcome(outcome: string): "positive" | "negative" | "neutral" {
  const o = outcome.toLowerCase().trim();
  if (NEGATIVE.some((n) => o.includes(n))) return "negative";
  if (POSITIVE.some((p) => o.includes(p))) return "positive";
  return "neutral";
}

interface VisitRow {
  id: number;
  outcome: string;
  occurredAt: Date;
  neighborhoodId: number | null;
}

interface Analysis {
  total: number;
  positives: number;
  negatives: number;
  neutrals: number;
  coldStreak: number;
  hotStreak: number;
}

function analyzeVisits(visits: VisitRow[]): Analysis {
  const chrono = [...visits].reverse();
  const outcomes = chrono.map((v) => categorizeOutcome(v.outcome));

  let positives = 0,
    negatives = 0,
    neutrals = 0;
  for (const o of outcomes) {
    if (o === "positive") positives++;
    else if (o === "negative") negatives++;
    else neutrals++;
  }

  let coldStreak = 0;
  for (let i = outcomes.length - 1; i >= 0; i--) {
    if (outcomes[i] === "positive") break;
    coldStreak++;
  }

  let hotStreak = 0;
  for (let i = outcomes.length - 1; i >= 0; i--) {
    if (outcomes[i] !== "positive") break;
    hotStreak++;
  }

  return { total: outcomes.length, positives, negatives, neutrals, coldStreak, hotStreak };
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

// ---------------------------------------------------------------------------
// Pattern selection
// ---------------------------------------------------------------------------

interface CoachingTip {
  pattern: string;
  title: string;
  body: string;
  insightSummary: string;
  insightScore: number;
}

function buildCoachingTip(a: Analysis): CoachingTip | null {
  const rate = a.total > 0 ? a.positives / a.total : 0;

  if (a.coldStreak >= CFG.coldStreakThreshold) {
    const n = a.coldStreak;
    return {
      pattern: "cold_streak",
      title: `${n} doors without a win -- time to adjust`,
      body: `Your last ${n} knocks ended without a booking or callback. Try a different opener, surface the HVAC age finding earlier, or circle back to prospects who showed interest earlier this week.`,
      insightSummary: `Cold streak: ${n} consecutive visits with no positive outcome (book/callback rate ${pct(rate)} over ${a.total} visits).`,
      insightScore: clamp01(n / (CFG.coldStreakThreshold * 2)),
    };
  }

  if (a.total >= CFG.minVisits && rate < CFG.conversionThreshold && a.positives < CFG.hotStreakThreshold) {
    return {
      pattern: "low_conversion",
      title: `Booking rate is ${pct(rate)} -- sharpen the close`,
      body: `Across your last ${a.total} knocks, only ${a.positives} went positive (${pct(rate)}). Try confirming a specific appointment time before you leave the door.`,
      insightSummary: `Low conversion: ${pct(rate)} positive-outcome rate over ${a.total} visits (${a.positives} positive, ${a.negatives} negative, ${a.neutrals} neutral).`,
      insightScore: clamp01(1 - rate),
    };
  }

  if (a.hotStreak >= CFG.hotStreakThreshold) {
    const n = a.hotStreak;
    return {
      pattern: "hot_streak",
      title: `${n} positive knocks in a row -- keep it going`,
      body: `You're on a ${n}-knock positive streak. Your approach is working. Ask recent prospects for a neighbor referral while the momentum is hot.`,
      insightSummary: `Hot streak: ${n} consecutive positive outcomes (rate ${pct(rate)} over ${a.total} visits).`,
      insightScore: clamp01(n / (CFG.hotStreakThreshold * 2)),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// ISO week key
// ---------------------------------------------------------------------------

function localDateInZone(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function isoWeekKey(now: Date, timeZone: string): string {
  const localStr = localDateInZone(now, timeZone);
  const [y, m, d] = localStr.split("-").map(Number);
  const tmp = new Date(Date.UTC(y, m - 1, d));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Debrief builder
// ---------------------------------------------------------------------------

function buildDebriefCard(repName: string, visits: VisitRow[], now: Date) {
  const todayStr = localDateInZone(now, CFG.timeZone);
  const todayVisits = visits.filter((v) => {
    const visitDate = localDateInZone(new Date(v.occurredAt), CFG.timeZone);
    return visitDate === todayStr;
  });

  if (todayVisits.length === 0) return null;

  const books = todayVisits.filter((v) => v.outcome === "book").length;
  const callbacks = todayVisits.filter((v) => v.outcome === "callback").length;
  const notHome = todayVisits.filter((v) => v.outcome === "not_home").length;
  const notInterested = todayVisits.filter((v) => v.outcome === "not_interested").length;

  const recapParts: string[] = [];
  if (todayVisits.length > 0) recapParts.push(`${todayVisits.length} ${todayVisits.length === 1 ? "door" : "doors"}`);
  if (books > 0) recapParts.push(`${books} ${books === 1 ? "booking" : "bookings"}`);
  if (callbacks > 0) recapParts.push(`${callbacks} callback${callbacks === 1 ? "" : "s"}`);
  const recap = recapParts.join(", ");

  const priorities: string[] = [];
  if (callbacks > 0) priorities.push(`${callbacks} callback${callbacks === 1 ? "" : "s"} lined up -- plan your route to hit them first.`);
  if (notInterested > 0 && notInterested >= books) priorities.push(`${notInterested} explicit "not interested" today. Try a different street or age bracket tomorrow.`);
  if (notHome > todayVisits.length * 0.5) priorities.push("Over half your doors were not-home. Shift your knock window earlier or later.");
  if (priorities.length === 0 && todayVisits.length > 0) priorities.push("Keep the momentum going -- aim for one more neighborhood than today.");

  const title = recap ? `Day wrap: ${recap}` : `Day wrap -- ${todayStr}`;
  const lines: string[] = [recap ? `Today: ${recap}.` : "Here's your day wrap."];
  if (priorities.length > 0) {
    lines.push("", "Tomorrow's focus:");
    for (const p of priorities.slice(0, 3)) lines.push(`- ${p}`);
  }

  return {
    type: "debrief" as const,
    title,
    body: lines.join("\n"),
    repName,
    dedupeKey: `agent:debrief:${repName}:${todayStr}`,
    data: { date: todayStr, visits: todayVisits.length, books, callbacks, notHome, notInterested },
  };
}

// ---------------------------------------------------------------------------
// Public runner
// ---------------------------------------------------------------------------

export interface RepRunResult {
  rep: string;
  coaching: "posted" | "skipped" | "no_pattern" | "not_enough_data";
  debrief: "posted" | "skipped" | "no_visits";
  pattern?: string;
}

export async function runCoachingForRep(repName: string, now: Date = new Date()): Promise<RepRunResult> {
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  const visits: VisitRow[] = await db
    .select({
      id: homeVisitsTable.id,
      outcome: homeVisitsTable.outcome,
      occurredAt: homeVisitsTable.visitedAt,
      neighborhoodId: homeVisitsTable.neighborhoodId,
    })
    .from(homeVisitsTable)
    .where(and(eq(homeVisitsTable.repName, repName), gte(homeVisitsTable.visitedAt, since)))
    .orderBy(desc(homeVisitsTable.visitedAt))
    .limit(CFG.maxLookback);

  const result: RepRunResult = { rep: repName, coaching: "skipped", debrief: "skipped" };

  if (visits.length === 0) {
    result.coaching = "not_enough_data";
    result.debrief = "no_visits";
    return result;
  }

  // --- Coaching ---
  if (visits.length >= CFG.minVisits) {
    const analysis = analyzeVisits(visits);
    const tip = buildCoachingTip(analysis);

    if (tip) {
      result.pattern = tip.pattern;
      const period = isoWeekKey(now, CFG.timeZone);

      const [run] = await db
        .insert(agentRunsTable)
        .values({ eventType: "coaching", eventId: `coaching:${repName}:${now.toISOString()}`, status: "completed", startedAt: now, finishedAt: now })
        .returning();

      const [suggestion] = await db
        .insert(agentSuggestionsTable)
        .values({
          type: "coaching",
          title: tip.title,
          body: tip.body,
          repName,
          priority: "normal",
          dedupeKey: `agent:coaching:${repName}:${period}`,
          agentRunId: run.id,
          source: "agent",
          data: { pattern: tip.pattern, period, insightScore: tip.insightScore },
        })
        .onConflictDoUpdate({
          target: agentSuggestionsTable.dedupeKey,
          set: {
            title: tip.title,
            body: tip.body,
            type: "coaching",
            agentRunId: run.id,
            data: { pattern: tip.pattern, period, insightScore: tip.insightScore },
          },
        })
        .returning();

      suggestionBus.publish(suggestion);

      // Persist insight
      await db
        .insert(repInsightsTable)
        .values({
          repName,
          type: tip.pattern,
          summary: tip.insightSummary,
          score: Number(tip.insightScore.toFixed(3)),
          agentRunId: run.id,
        })
        .onConflictDoUpdate({
          target: [repInsightsTable.repName, repInsightsTable.type],
          set: {
            summary: tip.insightSummary,
            score: Number(tip.insightScore.toFixed(3)),
            agentRunId: run.id,
            updatedAt: sql`now()`,
          },
        })
        .catch(() => {});

      result.coaching = "posted";
    } else {
      result.coaching = "no_pattern";
    }
  } else {
    result.coaching = "not_enough_data";
  }

  // --- Debrief ---
  const debriefCard = buildDebriefCard(repName, visits, now);
  if (debriefCard) {
    const [run] = await db
      .insert(agentRunsTable)
      .values({ eventType: "debrief", eventId: `debrief:${repName}:${now.toISOString()}`, status: "completed", startedAt: now, finishedAt: now })
      .returning();

    const [suggestion] = await db
      .insert(agentSuggestionsTable)
      .values({ ...debriefCard, agentRunId: run.id, source: "agent", priority: "normal" })
      .onConflictDoUpdate({
        target: agentSuggestionsTable.dedupeKey,
        set: { title: debriefCard.title, body: debriefCard.body, agentRunId: run.id },
      })
      .returning();

    suggestionBus.publish(suggestion);
    result.debrief = "posted";
  } else {
    result.debrief = "no_visits";
  }

  return result;
}

export async function runCoachingAll(now: Date = new Date()): Promise<RepRunResult[]> {
  const reps = await db
    .select({ repName: homeVisitsTable.repName })
    .from(homeVisitsTable)
    .where(gte(homeVisitsTable.visitedAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)))
    .groupBy(homeVisitsTable.repName);

  const results: RepRunResult[] = [];
  for (const { repName } of reps) {
    if (!repName) continue;
    results.push(await runCoachingForRep(repName, now));
  }
  return results;
}
