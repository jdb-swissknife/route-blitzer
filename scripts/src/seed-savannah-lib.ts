import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SAVANNAH_WORKSPACE_SLUG = "mindvault-savannah";
export const SAVANNAH_WORKSPACE_NAME = "MindVault Savannah";
export const SAVANNAH_TEAM_SLUG = "mindvault-savannah-field";
export const SAVANNAH_TEAM_NAME = "MindVault Savannah Field";
export const SAVANNAH_CAMPAIGN_SLUG = "mindvault-savannah-blitz";
export const SAVANNAH_CAMPAIGN_NAME = "MindVault Savannah Blitz";
export const SAVANNAH_MARKET_SLUG = "savannah-ga";
export const SAVANNAH_PLANNING_SCOPE = "mindvault-savannah";
export const SAVANNAH_OWNER_USERNAME = "MindVault Savannah Owner";
export const SAVANNAH_TIMEZONE = "America/New_York";

export const HRN_WORKSPACE_SENTINELS = [
  "route-erica",
  "hrn-georgia-pilot-20260921",
  "homerun",
  "home-run",
  "hrn",
] as const;

export const SAVANNAH_ZONES = [
  {
    code: "Z1",
    name: "Z1 Midtown/Southside",
    city: "Savannah",
    zip: "31405",
    county: "Chatham",
    color: "#0f766e",
    sortOrder: 1,
  },
  {
    code: "Z2",
    name: "Z2 Pooler/Garden City/Port Wentworth",
    city: "Pooler",
    zip: "31322",
    county: "Chatham",
    color: "#2563eb",
    sortOrder: 2,
  },
  {
    code: "Z3",
    name: "Z3 Richmond Hill/Bryan County",
    city: "Richmond Hill",
    zip: "31324",
    county: "Bryan",
    color: "#7c3aed",
    sortOrder: 3,
  },
  {
    code: "Z4",
    name: "Z4 Bluffton/Hilton Head",
    city: "Bluffton",
    zip: "29910",
    county: "Beaufort",
    color: "#ea580c",
    sortOrder: 4,
  },
  {
    code: "Z5",
    name: "Z5 Skidaway/Islands",
    city: "Savannah",
    zip: "31411",
    county: "Chatham",
    color: "#be123c",
    sortOrder: 5,
  },
  {
    code: "Z6",
    name: "Z6 Rincon/Effingham",
    city: "Rincon",
    zip: "31326",
    county: "Effingham",
    color: "#0891b2",
    sortOrder: 6,
  },
  {
    code: "Z7",
    name: "Z7 Downtown/Historic",
    city: "Savannah",
    zip: "31401",
    county: "Chatham",
    color: "#65a30d",
    sortOrder: 7,
  },
  {
    code: "Z8",
    name: "Z8 West Chatham",
    city: "Savannah",
    zip: "31419",
    county: "Chatham",
    color: "#4f46e5",
    sortOrder: 8,
  },
] as const;

export type SavannahLead = {
  name: string;
  sector: string;
  address: string;
  phone: string;
  website: string | null;
  routeDay: number;
  zone: string;
  callType: string;
  priority: string;
  lat: number;
  lng: number;
  notes: string;
  sourceUrl: string;
  geocodeSource: string;
};

export function savannahLeadsPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../../data/savannah/leads.json");
}

export function loadSavannahLeads(
  filePath = savannahLeadsPath(),
): SavannahLead[] {
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as SavannahLead[];
  if (!Array.isArray(parsed) || parsed.length !== 47) {
    throw new Error(
      `Savannah seed requires exactly 47 verified leads, found ${Array.isArray(parsed) ? parsed.length : "invalid"}`,
    );
  }
  const zones = new Set(SAVANNAH_ZONES.map((z) => z.code));
  for (const lead of parsed) {
    if (!zones.has(lead.zone as (typeof SAVANNAH_ZONES)[number]["code"])) {
      throw new Error(`Lead ${lead.name} has unknown zone ${lead.zone}`);
    }
  }
  return parsed;
}

export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, " ");
}

export function leadExternalKey(lead: SavannahLead): string {
  return `mindvault-savannah:${lead.zone}:${normalizeAddress(lead.name)}`;
}

export function isHrnWorkspaceSlug(slug: string): boolean {
  const value = slug.trim().toLowerCase();
  return (
    (HRN_WORKSPACE_SENTINELS as readonly string[]).includes(value) ||
    value.startsWith("hrn-") ||
    value.includes("homerun") ||
    value.includes("home-run")
  );
}

export function assertSavannahSeedAllowed(input: {
  seedMarket?: string;
  seedWorkspace?: string;
  existingWorkspaceSlugs: string[];
}): { workspaceSlug: string } {
  const market = (input.seedMarket ?? "").trim().toLowerCase();
  const requested = (input.seedWorkspace ?? "").trim().toLowerCase();
  const scoped =
    market === "savannah" || requested === SAVANNAH_WORKSPACE_SLUG;
  if (!scoped) {
    throw new Error(
      "Savannah seed refused: set SEED_MARKET=savannah or SEED_WORKSPACE=mindvault-savannah. This script never runs automatically against HomeRun Network data.",
    );
  }
  const target = requested || SAVANNAH_WORKSPACE_SLUG;
  if (target !== SAVANNAH_WORKSPACE_SLUG) {
    throw new Error(
      `Savannah seed refused: target workspace '${target}' is not mindvault-savannah.`,
    );
  }
  if (isHrnWorkspaceSlug(target)) {
    throw new Error(
      "Savannah seed refused: HomeRun Network workspace sentinel targeted.",
    );
  }
  const hrnOnly =
    input.existingWorkspaceSlugs.length > 0 &&
    input.existingWorkspaceSlugs.every((slug) => isHrnWorkspaceSlug(slug));
  if (hrnOnly && requested !== SAVANNAH_WORKSPACE_SLUG && market !== "savannah") {
    throw new Error(
      "Savannah seed refused: database contains only HomeRun Network workspaces and Savannah scoping was not explicit.",
    );
  }
  return { workspaceSlug: SAVANNAH_WORKSPACE_SLUG };
}
