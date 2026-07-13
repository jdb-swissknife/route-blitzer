/**
 * LLM-powered closer handoff briefing for Route Blitzer.
 *
 * When a rep books an appointment (outcome = "book"), generates a briefing
 * card that whoever runs the closing appointment needs: system details,
 * homeowner priorities, objections encountered, and the recommended approach.
 *
 * Returns null on any failure so the caller can skip gracefully.
 * This function never throws.
 */

import { marketConfig } from "@workspace/market-config";

export interface CloserHandoffInput {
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

export interface CloserHandoff {
  title: string;
  body: string;
  /** One-line system summary for the closer */
  systemSummary: string;
  /** What the homeowner cares about / what motivated them to book */
  homeownerPriorities: string[];
  /** Objections or concerns the closer needs to be ready for */
  objections: string[];
  /** Recommended approach for the closing appointment */
  recommendedApproach: string;
}

const OPENAI_BASE = "https://api.openai.com/v1";
const TIMEOUT_MS = 20_000;

const SYSTEM_PROMPT = `You are preparing a briefing for a closer (the salesperson who runs the in-home appointment) based on what the door-knocking rep learned at the door. Your job is to give the closer everything they need to walk in prepared and close the deal.

Synthesize the rep's notes and the ${marketConfig.vertical.conditionSubjectLabel} findings into a clear, actionable briefing. The closer should know:
- The exact system situation (age, condition, brand, gas vs electric)
- What motivated the homeowner to say yes (comfort, bills, breakdowns, age)
- What objections or concerns came up at the door and how the rep handled them
- What approach will work best for this specific homeowner

Be concrete and specific. Reference the actual details from the visit. The closer is reading this on their way to the appointment -- make it fast to scan and actionable.

Respond with JSON:
{
  "title": "...",                    // 80 chars max, include homeowner name and system summary
  "body": "...",                     // 1000 chars max, formatted with line breaks for quick scanning
  "systemSummary": "...",            // one line: "15-year-old aging gas system, Carrier brand"
  "homeownerPriorities": ["..."],    // 1-3 items: what matters to them
  "objections": ["..."],             // 1-3 items: what concerns they raised
  "recommendedApproach": "..."       // 2-3 sentences on how to run this appointment
}`;

function buildUserMessage(v: CloserHandoffInput): string {
  const parts: string[] = [];

  parts.push(
    `This is a BOOKED appointment -- the rep secured interest at the door.`,
  );
  if (v.contactName) parts.push(`Homeowner: ${v.contactName}`);
  if (v.streetAddress) parts.push(`Address: ${v.streetAddress}`);
  if (v.neighborhoodName) parts.push(`Neighborhood: ${v.neighborhoodName}`);

  const hvac: string[] = [];
  if (v.hvacAge) hvac.push(`Age: ${v.hvacAge} years`);
  if (v.hvacBrand) hvac.push(`Brand: ${v.hvacBrand}`);
  if (v.hvacCondition)
    hvac.push(`Condition: ${formatCondition(v.hvacCondition)}`);
  if (v.hasGas !== null)
    hvac.push(v.hasGas ? "Gas heat: yes" : "Gas heat: no (electric)");
  if (v.financingStatus) hvac.push(`Financing discussed: ${v.financingStatus}`);
  if (hvac.length > 0)
    parts.push(
      `${marketConfig.vertical.conditionSubjectLabel} findings: ${hvac.join(", ")}`,
    );

  if (v.notes) parts.push(`Rep's notes from the door: ${v.notes}`);

  const visitDate = v.visitedAt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  parts.push(`Visit date: ${visitDate}`);

  return parts.join("\n");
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
 * Generate a closer handoff briefing for a booked visit.
 * Returns null if OPENAI_API_KEY is not set or on any failure.
 */
export async function generateCloserHandoff(
  visit: CloserHandoffInput,
): Promise<CloserHandoff | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.COACHING_LLM_MODEL ?? "gpt-4o-mini";
  const userMessage = buildUserMessage(visit);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

    const res = await fetch(`${OPENAI_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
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
        `Closer handoff LLM error ${res.status}: ${body.slice(0, 300)}`,
      );
      return null;
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;

    const parsed = JSON.parse(content) as Partial<CloserHandoff>;
    if (typeof parsed.title !== "string" || typeof parsed.body !== "string")
      return null;
    if (!parsed.title.trim() || !parsed.body.trim()) return null;

    return {
      title: parsed.title.slice(0, 200),
      body: parsed.body.slice(0, 5000),
      systemSummary:
        typeof parsed.systemSummary === "string" ? parsed.systemSummary : "",
      homeownerPriorities: Array.isArray(parsed.homeownerPriorities)
        ? parsed.homeownerPriorities
            .filter((s): s is string => typeof s === "string")
            .slice(0, 5)
        : [],
      objections: Array.isArray(parsed.objections)
        ? parsed.objections
            .filter((s): s is string => typeof s === "string")
            .slice(0, 5)
        : [],
      recommendedApproach:
        typeof parsed.recommendedApproach === "string"
          ? parsed.recommendedApproach
          : "",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("abort")) {
      console.warn("Closer handoff LLM timed out (20s)");
    } else {
      console.warn(`Closer handoff LLM call failed: ${msg}`);
    }
    return null;
  }
}
