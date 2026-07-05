/**
 * Daily debrief builder for Route Blitzer.
 *
 * Summarizes a rep's day of door-knocking into one card with a recap of what
 * happened and 2-3 focused priorities for tomorrow. Ported from SVL's
 * debrief.ts, adapted to work directly with RB home_visits rows (no
 * day.ended event -- we derive from the visits themselves).
 */
import type { SuggestionPayload } from "./coaching";
import { localDateInZone, zoneOffsetMinutes } from "./coaching";

export interface DebriefConfig {
  timeZone: string;
  maxPriorities: number;
}

export const DEFAULT_DEBRIEF_CONFIG: DebriefConfig = {
  timeZone: "America/New_York",
  maxPriorities: 3,
};

export interface DebriefInput {
  repName: string;
  date: string; // YYYY-MM-DD
  visits: number;
  books: number;
  callbacks: number;
  notHome: number;
  notInterested: number;
  /** Distinct neighborhoods knocked today */
  neighborhoods: number;
}

export function buildDebrief(
  input: DebriefInput,
  cfg: DebriefConfig = DEFAULT_DEBRIEF_CONFIG,
  now: Date = new Date(),
): SuggestionPayload | null {
  const contacted = input.callbacks + input.books + input.notInterested;
  const recapParts: string[] = [];
  if (input.visits > 0) recapParts.push(`${input.visits} ${input.visits === 1 ? "door" : "doors"}`);
  if (input.books > 0) recapParts.push(`${input.books} ${input.books === 1 ? "booking" : "bookings"}`);
  if (input.callbacks > 0) recapParts.push(`${input.callbacks} callback${input.callbacks === 1 ? "" : "s"}`);

  const recap = recapParts.join(", ");

  // Derive priorities from concrete signals
  const priorities: string[] = [];
  if (input.callbacks > 0) {
    priorities.push(
      `${input.callbacks} callback${input.callbacks === 1 ? "" : "s"} lined up -- plan your route to hit them first.`,
    );
  }
  if (input.notInterested > 0 && input.notInterested >= input.books) {
    priorities.push(
      `${input.notInterested} explicit "not interested" today. Try a different street or age bracket tomorrow.`,
    );
  }
  if (input.notHome > input.visits * 0.5) {
    priorities.push("Over half your doors were not-home. Shift your knock window earlier or later in the day.");
  }
  if (priorities.length === 0 && input.visits > 0) {
    priorities.push("Keep the momentum going -- aim for one more neighborhood than today.");
  }

  if (recap === "" && priorities.length === 0) return null;

  const title = recap
    ? `Day wrap: ${recap}`
    : `Day wrap -- ${input.date}`;

  const lines: string[] = [];
  lines.push(recap ? `Today: ${recap}.` : "Here's your day wrap.");
  if (priorities.length > 0) {
    lines.push("");
    lines.push("Tomorrow's focus:");
    for (const p of priorities.slice(0, cfg.maxPriorities)) lines.push(`- ${p}`);
  }
  const body = lines.join("\n");

  return {
    type: "debrief",
    title,
    body,
    priority: "normal",
    repName: input.repName,
    dedupeKey: `agent:debrief:${input.repName}:${input.date}`,
    expiresAt: endOfNextDayIso(now, cfg.timeZone),
    data: {
      date: input.date,
      visits: input.visits,
      books: input.books,
      callbacks: input.callbacks,
      notHome: input.notHome,
      notInterested: input.notInterested,
      neighborhoods: input.neighborhoods,
      priorities: priorities.slice(0, cfg.maxPriorities),
    },
  };
}

function endOfNextDayIso(now: Date, tz: string): string {
  const today = localDateInZone(now, tz);
  const [y, m, d] = today.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const nd = String(next.getUTCDate()).padStart(2, "0");
  const offsetMin = zoneOffsetMinutes(now, tz);
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const oh = String(Math.floor(abs / 60)).padStart(2, "0");
  const om = String(abs % 60).padStart(2, "0");
  return `${ny}-${nm}-${nd}T23:59:59${sign}${oh}:${om}`;
}
