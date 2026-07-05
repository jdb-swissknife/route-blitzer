/**
 * Coaching behavior for Route Blitzer: analyze a rep's recent home_visits for
 * patterns and post one specific, constructive, actionable tip.
 *
 * Ported from SVL's coaching.ts, adapted for RB:
 *   - Reads from RB home_visits directly (no events table)
 *   - Uses RB outcome vocabulary (book, callback, not_interested, not_home)
 *   - repName is the rep identifier (not repId)
 *
 * Patterns detected (one per run, most actionable wins):
 *   - cold_streak:    N+ consecutive visits with no positive outcome
 *   - hot_streak:     N+ consecutive positive outcomes (reinforcement)
 *   - low_conversion: positive-outcome rate below threshold over enough visits
 *   - low_coverage:   visited few unique neighborhoods vs available territory
 *
 * Pure builder (buildCoachingTip) with no I/O or hidden clock, wrapped by an
 * I/O shell (runCoachingForRep) that talks to the RB agent API.
 */

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface CoachingConfig {
  timeZone: string;
  minVisits: number;
  maxLookback: number;
  maxVisitAgeHours: number;
  conversionThreshold: number;
  coldStreakThreshold: number;
  hotStreakThreshold: number;
  lowCoverageThreshold: number;
}

export const DEFAULT_COACHING_CONFIG: CoachingConfig = {
  timeZone: "America/New_York", // Atlanta team
  minVisits: 5,
  maxLookback: 50,
  maxVisitAgeHours: 168, // 7 days
  conversionThreshold: 0.15, // HVAC D2D baseline is lower than SVL
  coldStreakThreshold: 5,
  hotStreakThreshold: 3,
  lowCoverageThreshold: 0.3,
};

export type CoachingPattern =
  | "cold_streak"
  | "hot_streak"
  | "low_conversion"
  | "low_coverage";

// ---------------------------------------------------------------------------
// Outcome parsing (pure) -- RB-specific vocabulary
// ---------------------------------------------------------------------------

/** RB positive outcomes: booked appointment or callback scheduled */
const POSITIVE_OUTCOMES = ["book", "callback", "callback_scheduled", "booked"];
/** RB negative outcomes: explicitly not interested */
const NEGATIVE_OUTCOMES = ["not_interested", "not_interested", "do_not_call"];
/** RB neutral: not home, came back later */
const NEUTRAL_HINTS = ["not_home", "no_answer", "came_back"];

export function categorizeOutcome(
  outcome: string,
): "positive" | "negative" | "neutral" {
  const o = outcome.toLowerCase().trim();
  if (NEGATIVE_OUTCOMES.some((n) => o.includes(n))) return "negative";
  if (POSITIVE_OUTCOMES.some((p) => o.includes(p))) return "positive";
  return "neutral";
}

// ---------------------------------------------------------------------------
// Pattern analysis (pure)
// ---------------------------------------------------------------------------

export interface RbVisit {
  id: number;
  outcome: string;
  occurredAt: string; // ISO
  neighborhoodId?: number | null;
}

export interface VisitAnalysis {
  total: number;
  positives: number;
  negatives: number;
  neutrals: number;
  uniqueNeighborhoods: number;
  outcomes: ("positive" | "negative" | "neutral")[];
  coldStreak: number;
  hotStreak: number;
}

export function analyzeVisits(visits: RbVisit[]): VisitAnalysis {
  // API returns newest-first; reverse for chronological analysis.
  const chrono = [...visits].reverse();
  const outcomes = chrono.map((v) => categorizeOutcome(v.outcome));

  let positives = 0;
  let negatives = 0;
  let neutrals = 0;
  const neighborhoodIds = new Set<number>();

  for (const v of chrono) {
    if (v.neighborhoodId != null) neighborhoodIds.add(v.neighborhoodId);
  }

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

  return {
    total: outcomes.length,
    positives,
    negatives,
    neutrals,
    uniqueNeighborhoods: neighborhoodIds.size,
    outcomes,
    coldStreak,
    hotStreak,
  };
}

function positiveRate(a: VisitAnalysis): number {
  if (a.total === 0) return 0;
  return a.positives / a.total;
}

// ---------------------------------------------------------------------------
// Pattern selection + card construction (pure)
// ---------------------------------------------------------------------------

export interface CoachingTip {
  pattern: CoachingPattern;
  title: string;
  body: string;
  insightSummary: string;
  insightScore: number;
}

export function buildCoachingTip(
  analysis: VisitAnalysis,
  cfg: CoachingConfig,
  availableNeighborhoods?: number,
): CoachingTip | null {
  const rate = positiveRate(analysis);

  // Cold streak
  if (analysis.coldStreak >= cfg.coldStreakThreshold) {
    const n = analysis.coldStreak;
    return {
      pattern: "cold_streak",
      title: `${n} doors without a win -- time to adjust`,
      body: `Your last ${n} knocks ended without a booking or callback. Try a different opener, surface the HVAC age finding earlier, or circle back to prospects who showed interest earlier this week.`,
      insightSummary: `Cold streak: ${n} consecutive visits with no positive outcome (book/callback rate ${pct(rate)} over ${analysis.total} visits).`,
      insightScore: clamp01(n / (cfg.coldStreakThreshold * 2)),
    };
  }

  // Low conversion
  if (
    analysis.total >= cfg.minVisits &&
    rate < cfg.conversionThreshold &&
    analysis.positives < cfg.hotStreakThreshold
  ) {
    return {
      pattern: "low_conversion",
      title: `Booking rate is ${pct(rate)} -- sharpen the close`,
      body: `Across your last ${analysis.total} knocks, only ${analysis.positives} went positive (${pct(rate)}). Try confirming the next step -- a specific appointment time -- before you leave the door.`,
      insightSummary: `Low conversion: ${pct(rate)} positive-outcome rate over ${analysis.total} visits (${analysis.positives} positive, ${analysis.negatives} negative, ${analysis.neutrals} neutral).`,
      insightScore: clamp01(1 - rate),
    };
  }

  // Hot streak
  if (analysis.hotStreak >= cfg.hotStreakThreshold) {
    const n = analysis.hotStreak;
    return {
      pattern: "hot_streak",
      title: `${n} positive knocks in a row -- keep it going`,
      body: `You're on a ${n}-knock positive streak. Your approach is working -- note what opener or finding is landing and keep using it. Ask recent prospects for a neighbor referral while the momentum is hot.`,
      insightSummary: `Hot streak: ${n} consecutive positive outcomes (book/callback rate ${pct(rate)} over ${analysis.total} visits).`,
      insightScore: clamp01(n / (cfg.hotStreakThreshold * 2)),
    };
  }

  // Low coverage
  if (availableNeighborhoods && availableNeighborhoods > 0) {
    const coverage = analysis.uniqueNeighborhoods / availableNeighborhoods;
    if (analysis.total >= cfg.minVisits && coverage < cfg.lowCoverageThreshold) {
      return {
        pattern: "low_coverage",
        title: `Only knocked ${analysis.uniqueNeighborhoods} of ${availableNeighborhoods} assigned areas`,
        body: `You've hit ${pct(coverage)} of your assigned territory. Consider expanding to a new zone -- fresh neighborhoods often mean easier wins since the comps are fresh.`,
        insightSummary: `Low coverage: ${analysis.uniqueNeighborhoods} unique neighborhoods visited out of ${availableNeighborhoods} assigned (${pct(coverage)}).`,
        insightScore: clamp01(1 - coverage),
      };
    }
  }

  return null;
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

// ---------------------------------------------------------------------------
// ISO week helpers (for deduping one coaching card per rep per week)
// ---------------------------------------------------------------------------

export function isoWeekKey(now: Date, timeZone: string): string {
  const localStr = localDateInZone(now, timeZone);
  const [y, m, d] = localStr.split("-").map(Number);
  const tmp = new Date(Date.UTC(y, m - 1, d));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

export function localDateInZone(now: Date, timeZone: string): string {
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return fmt.format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function endOfWeekIso(now: Date, timeZone: string): string {
  const localStr = localDateInZone(now, timeZone);
  const [y, m, d] = localStr.split("-").map(Number);
  const localMidnight = new Date(Date.UTC(y, m - 1, d));
  const day = localMidnight.getUTCDay() || 7;
  const daysToSunday = 7 - day;
  const sunday = new Date(Date.UTC(y, m - 1, d + daysToSunday));
  const sy = sunday.getUTCFullYear();
  const sm = String(sunday.getUTCMonth() + 1).padStart(2, "0");
  const sd = String(sunday.getUTCDate()).padStart(2, "0");
  const offsetMin = zoneOffsetMinutes(now, timeZone);
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const oh = String(Math.floor(abs / 60)).padStart(2, "0");
  const om = String(abs % 60).padStart(2, "0");
  return `${sy}-${sm}-${sd}T23:59:59${sign}${oh}:${om}`;
}

export function zoneOffsetMinutes(now: Date, timeZone: string): number {
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    });
    const parts = dtf.formatToParts(now);
    const tzPart = parts.find((p) => p.type === "timeZoneName");
    if (tzPart) {
      const match = tzPart.value.match(/GMT([+-])(\d{1,2}):?(\d{2})?/);
      if (match) {
        const sign = match[1] === "+" ? 1 : -1;
        const hours = parseInt(match[2], 10);
        const minutes = match[3] ? parseInt(match[3], 10) : 0;
        return sign * (hours * 60 + minutes);
      }
    }
  } catch {
    // fall through
  }
  return now.getTimezoneOffset() * -1;
}

// ---------------------------------------------------------------------------
// Suggestion card payload (what gets POSTed to /api/agent/suggestions)
// ---------------------------------------------------------------------------

export interface SuggestionPayload {
  type: "coaching" | "debrief" | "callback_reminder" | "other";
  title: string;
  body: string;
  priority: "low" | "normal" | "high" | "urgent";
  repName?: string;
  dedupeKey?: string;
  expiresAt?: string;
  agentRunId?: number;
  data?: Record<string, unknown>;
}

export function buildCoachingCard(opts: {
  repName?: string;
  tip: CoachingTip;
  period: string;
  periodEnd: string;
  agentRunId?: number;
}): SuggestionPayload {
  return {
    type: "coaching",
    title: opts.tip.title,
    body: opts.tip.body,
    priority: "normal",
    repName: opts.repName,
    dedupeKey: `agent:coaching:${opts.repName ?? "rep"}:${opts.period}`,
    expiresAt: opts.periodEnd,
    agentRunId: opts.agentRunId,
    data: {
      pattern: opts.tip.pattern,
      period: opts.period,
      insightScore: opts.tip.insightScore,
    },
  };
}
