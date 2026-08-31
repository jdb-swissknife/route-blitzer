/**
 * LLM-powered per-visit coaching for Route Blitzer.
 *
 * Reviews an individual door-knocking visit -- the HVAC findings, the rep's
 * notes, the outcome, the contact details -- and generates a coaching card
 * about conversation quality and what could improve.
 *
 * Uses the OpenAI Chat Completions API (fetch, no SDK). Returns null on any
 * failure so the caller can skip gracefully. This function never throws.
 */

import { marketConfig } from "@workspace/market-config";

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

export interface VisitCoaching {
  title: string;
  body: string;
  priority: "low" | "normal" | "high" | "urgent";
  /** What the rep did well in this visit */
  strengths: string[];
  /** Specific things to improve or try differently next time */
  improvements: string[];
  /** A memorable insight about this prospect or conversation */
  keyInsight: string;
}

const OPENAI_BASE = "https://api.openai.com/v1";
const TIMEOUT_MS = 20_000;

const SYSTEM_PROMPT = `You are an experienced ${marketConfig.vertical.label} door-to-door sales coach working with reps in the ${marketConfig.geography.city}, ${marketConfig.geography.state} market. You review individual door-knocking visits and provide specific, actionable coaching.

For each visit you receive, analyze:
- How the rep handled the conversation based on their notes
- Whether they used the ${marketConfig.vertical.conditionSubjectLabel} findings (age, condition, gas) effectively
- What they did well and what could be better
- Specific techniques they could try in similar situations
- Objections they encountered and how to handle them next time

Be direct and specific. Reference the actual details from the visit. Don't use generic sales advice -- ground every point in what actually happened at this door.

Respond with JSON:
{
  "title": "...",              // 80 chars max, specific to this visit
  "body": "...",               // 800 chars max, 2-3 short paragraphs
  "priority": "normal",        // normal for most, high if a key learning opportunity
  "strengths": ["..."],        // 1-3 specific things done well
  "improvements": ["..."],     // 1-3 specific things to try next time
  "keyInsight": "..."          // one sentence takeaway
}`;

function buildUserMessage(v: VisitCoachingInput): string {
  const parts: string[] = [];

  parts.push(`Outcome: ${formatOutcome(v.outcome)}`);
  if (v.contactName) parts.push(`Homeowner: ${v.contactName}`);
  if (v.streetAddress) parts.push(`Address: ${v.streetAddress}`);
  if (v.neighborhoodName) parts.push(`Neighborhood: ${v.neighborhoodName}`);

  const hvac: string[] = [];
  if (v.hvacAge) hvac.push(`Age: ${v.hvacAge} years`);
  if (v.hvacBrand) hvac.push(`Brand: ${v.hvacBrand}`);
  if (v.hvacCondition)
    hvac.push(`Condition: ${formatCondition(v.hvacCondition)}`);
  if (v.hasGas !== null)
    hvac.push(v.hasGas ? "Gas: yes" : "Gas: no (electric)");
  if (v.financingStatus) hvac.push(`Financing: ${v.financingStatus}`);
  if (hvac.length > 0)
    parts.push(
      `${marketConfig.vertical.conditionSubjectLabel} findings: ${hvac.join(", ")}`,
    );

  if (v.notes) parts.push(`Rep's notes: ${v.notes}`);

  const visitDate = v.visitedAt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  parts.push(`Visit date: ${visitDate}`);

  return parts.join("\n");
}

function formatOutcome(outcome: string): string {
  const map: Record<string, string> = {
    book: "Booked appointment",
    callback: "Callback scheduled",
    not_home: "Not home",
    not_interested: "Not interested",
  };
  return map[outcome] ?? outcome;
}

function formatCondition(condition: string): string {
  const map: Record<string, string> = {
    old_needs_replacement: "Old, needs replacement",
    aging: "Aging",
    good_recent: "Good, recently replaced",
  };
  return map[condition] ?? condition;
}

/**
 * Generate a per-visit coaching card.
 * Returns null if OPENAI_API_KEY is not set or on any failure.
 */
export async function generateVisitCoaching(
  visit: VisitCoachingInput,
): Promise<VisitCoaching | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.COACHING_LLM_MODEL ?? "gpt-4o-mini";

  const userMessage = buildUserMessage(visit);
  const doFetch = fetch;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

    const res = await doFetch(`${OPENAI_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.5,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userMessage },
        ],
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(
        `Visit coaching LLM error ${res.status}: ${body.slice(0, 300)}`,
      );
      return null;
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;

    const parsed = JSON.parse(content) as Partial<VisitCoaching>;
    if (typeof parsed.title !== "string" || typeof parsed.body !== "string")
      return null;
    if (!parsed.title.trim() || !parsed.body.trim()) return null;

    return {
      title: parsed.title.slice(0, 200),
      body: parsed.body.slice(0, 5000),
      priority: parsed.priority ?? "normal",
      strengths: Array.isArray(parsed.strengths)
        ? parsed.strengths
            .filter((s): s is string => typeof s === "string")
            .slice(0, 5)
        : [],
      improvements: Array.isArray(parsed.improvements)
        ? parsed.improvements
            .filter((s): s is string => typeof s === "string")
            .slice(0, 5)
        : [],
      keyInsight:
        typeof parsed.keyInsight === "string" ? parsed.keyInsight : "",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("abort")) {
      console.warn("Visit coaching LLM timed out (20s)");
    } else {
      console.warn(`Visit coaching LLM call failed: ${msg}`);
    }
    return null;
  }
}
