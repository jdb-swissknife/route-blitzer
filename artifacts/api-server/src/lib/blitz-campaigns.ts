import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import {
  blitzCampaignMembersTable,
  blitzCampaignProductsTable,
  blitzCampaignRegionsTable,
  blitzCampaignTargetProductScoresTable,
  blitzCampaignTargetsTable,
  blitzCampaignsTable,
  blitzCampaignReleaseEventsTable,
  campaignTerritoryClaimsTable,
  db,
  homesTable,
  neighborhoodsTable,
  productsTable,
  teamMembershipsTable,
  teamsTable,
  zoneHomesTable,
  zonesTable,
  type BlitzCampaign,
  type BlitzCampaignStatus,
} from "@workspace/db";
import { calcTier } from "./scoring";
import { bootstrapLegacyRouteEricaTeam } from "./team-memberships";
import { newCampaignProducts, solarFirstForScope } from "./campaign-product-policy";

const PRODUCT_CATALOG = [
  { code: "hvac", name: "HVAC", category: "home_services" },
  { code: "solar", name: "Solar", category: "home_services" },
  { code: "battery", name: "Battery", category: "home_services" },
] as const;

const CAMPAIGN_STATUSES = ["draft", "data_review", "ready", "active", "paused", "completed", "archived"] as const;
const TARGETING_ROLES = ["targeting", "offer_only"] as const;
const PARTICIPATION_STATUSES = ["selected", "paused", "removed"] as const;
const ZIP_RE = /^\d{5}$/;

export type CampaignContext = {
  workspaceId: number;
  teamId: number;
  userId: number;
  teamMembershipId: number;
  teamMembershipRole: "leader" | "manager" | "rep";
};

export type CampaignRegionInput = {
  type: "zip";
  value: string;
  stateCode?: string | null;
  countryCode?: string | null;
};

export type CampaignProductInput = {
  code: "hvac" | "solar" | "battery";
  role: "targeting" | "offer_only";
  weight: number;
};

export type CampaignWriteInput = {
  name?: string;
  objective?: string | null;
  startDate?: string;
  endDate?: string;
  timezone?: string;
  regions?: CampaignRegionInput[];
  products?: CampaignProductInput[];
  teamMembershipIds?: number[];
  targetDoorsPerRepDay?: number | null;
  qualificationProfile?: "all_residential" | "detached_residential";
  marketCity?: string | null;
  marketStateCode?: string | null;
  pilotMode?: boolean;
  targetingMode?: TargetingMode;
};

export type TerritorySourceState = "territory_not_loaded" | "synthetic" | "verified";
export const TARGETING_MODES = ["scored", "unscored_neutral"] as const;
export type TargetingMode = (typeof TARGETING_MODES)[number];
export const TERRITORY_VISIBILITY_MODES = ["shared_pool", "exclusive_zones"] as const;
export type TerritoryVisibilityMode = (typeof TERRITORY_VISIBILITY_MODES)[number];

export type ProductReadiness = {
  productCode: string;
  profileKey: string;
  modelVersion: string;
  approvedForTargeting: boolean;
  status: "available" | "partial" | "unavailable";
  sourceVeracity: string[];
  coverage: number;
  confidence: "high" | "medium" | "low" | "none";
  warnings: Array<{ key: string; message: string; acknowledgementRequired: boolean }>;
};

export type PilotReleaseAcknowledgement = {
  kind: "pilot_release";
  accepted: true;
  reason: string;
};

export type ProductScore = ProductReadiness & {
  score: number | null;
  scoreTier: string | null;
  scoreBreakdown: Record<string, unknown> | null;
};

type NeighborhoodTargetingInput = {
  knockScore: number | null;
  scoreTier: string;
  scoreBreakdown: string | null;
};

export type ProductTargetingAdapter = {
  productCode: "hvac" | "solar" | "battery";
  profileKey: string;
  modelVersion: string;
  scoreNeighborhood: (neighborhood: NeighborhoodTargetingInput) => ProductScore;
};

export class CampaignError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
    readonly code = "CAMPAIGN_VALIDATION_FAILED",
  ) {
    super(message);
  }
}

function isCampaignStatus(value: string): value is BlitzCampaignStatus {
  return (CAMPAIGN_STATUSES as readonly string[]).includes(value);
}

function dateOnly(value: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new CampaignError(`${field} must use YYYY-MM-DD`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new CampaignError(`${field} is not a valid calendar date`);
  }
  return value;
}

function addCalendarDays(value: string, days: number): string {
  const date = new Date(`${dateOnly(value, "startDate")}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isoDateOnly(value: Date | string | null | undefined): string {
  const parsed = value instanceof Date ? value : value ? new Date(value) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
  if (!slug) throw new CampaignError("name must contain letters or numbers");
  return slug;
}

function parseLegacyBreakdown(value: string | null): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** A ZIP/name match alone is not sufficient territory provenance. */
export function classifyTerritorySource(value: string | null): "synthetic" | "verified" | "unverified" {
  const breakdown = parseLegacyBreakdown(value);
  if (!breakdown) return "unverified";
  if (breakdown.synthetic === true || breakdown.sourceVeracity === "dev_only") return "synthetic";
  const rows = Array.isArray(breakdown.rows) ? breakdown.rows : [];
  const sources = rows.map((row) => row && typeof row === "object"
    ? sourceVeracityForLegacySource((row as Record<string, unknown>).source)
    : null);
  if (sources.includes("dev_only")) return "synthetic";
  const verified = typeof breakdown.model === "string"
    && rows.length > 0
    && sources.every((source) => source !== null && source !== "unavailable");
  return verified ? "verified" : "unverified";
}

function territoryStateForNeighborhoods(neighborhoods: Array<{ scoreBreakdown: string | null }>): TerritorySourceState {
  const usableStates = neighborhoods
    .map((neighborhood) => classifyTerritorySource(neighborhood.scoreBreakdown))
    .filter((state) => state !== "unverified");
  if (usableStates.length === 0) return "territory_not_loaded";
  return usableStates.some((state) => state === "synthetic") ? "synthetic" : "verified";
}

function campaignSettingsForProducts(
  products: CampaignProductInput[],
  input: Pick<CampaignWriteInput, "qualificationProfile" | "marketCity" | "marketStateCode" | "pilotMode" | "targetingMode">,
  current: Record<string, unknown> = {},
) {
  const primary = products.find((product) => product.role === "targeting")!;
  const currentMode = isTargetingMode(current.targetingMode) ? current.targetingMode : null;
  const targetingMode = input.targetingMode ?? currentMode ?? (primary.code === "solar" ? null : "scored");
  if (targetingMode === null) {
    throw new CampaignError("Solar campaigns require an explicit scored or unscored_neutral targeting mode", 409, "TARGETING_MODE_REQUIRED");
  }
  const hideScores = primary.code === "solar" || targetingMode === "unscored_neutral";
  const marketCity = input.marketCity === undefined ? current.marketCity : input.marketCity?.trim() || null;
  const marketStateCode = input.marketStateCode === undefined
    ? current.marketStateCode
    : input.marketStateCode?.trim().toUpperCase() || null;
  if (typeof marketCity === "string" && marketCity.length > 120) throw new CampaignError("marketCity is too long");
  if (marketStateCode !== null && marketStateCode !== undefined && (typeof marketStateCode !== "string" || !/^[A-Z]{2}$/.test(marketStateCode))) {
    throw new CampaignError("marketStateCode must be a two-letter state code");
  }
  return {
    ...normalizedCampaignSettings(current),
    hideScores,
    scoreVisibility: hideScores ? "hidden" : "visible",
    routeOrdering: hideScores ? "neutral" : "score_then_distance",
    targetingMode,
    primaryProductCode: primary.code,
    secondaryProductCodes: products.filter((product) => product.code !== primary.code).map((product) => product.code),
    qualificationProfile: input.qualificationProfile
      ?? (current.qualificationProfile === "detached_residential" ? "detached_residential" : "all_residential"),
    marketCity,
    marketStateCode,
    pilotMode: input.pilotMode ?? current.pilotMode === true,
  };
}

function isTargetingMode(value: unknown): value is TargetingMode {
  return typeof value === "string" && (TARGETING_MODES as readonly string[]).includes(value);
}

export function normalizeTerritoryVisibilityMode(value: unknown): TerritoryVisibilityMode {
  return value === "exclusive_zones" ? "exclusive_zones" : "shared_pool";
}

function normalizedCampaignSettings(settings: Record<string, unknown> | null): Record<string, unknown> {
  return {
    ...(settings ?? {}),
    territoryVisibilityMode: normalizeTerritoryVisibilityMode(settings?.territoryVisibilityMode),
  };
}

export function estimatedDoorsFromBreakdown(value: string | null): number {
  const breakdown = parseLegacyBreakdown(value);
  const rows = Array.isArray(breakdown?.rows) ? breakdown.rows : [];
  const detail = rows
    .find((row) => row && typeof row === "object" && (row as Record<string, unknown>).key === "doorVolume") as Record<string, unknown> | undefined;
  const match = typeof detail?.detail === "string" ? detail.detail.match(/(\d+)\s+parcels/i) : null;
  return match ? Number(match[1]) : 0;
}

function normalizeRegions(regions: CampaignRegionInput[]): CampaignRegionInput[] {
  if (regions.length === 0) throw new CampaignError("At least one ZIP region is required");
  const normalized = new Map<string, CampaignRegionInput>();
  for (const region of regions) {
    if (region.type !== "zip") throw new CampaignError("Only ZIP regions are supported in Version 1");
    const value = String(region.value ?? "").trim();
    if (!ZIP_RE.test(value)) throw new CampaignError(`Invalid US ZIP code: ${value || "(empty)"}`);
    const stateCode = region.stateCode?.trim().toUpperCase() || null;
    const countryCode = region.countryCode?.trim().toUpperCase() || "US";
    if (countryCode !== "US") throw new CampaignError("Only US ZIP regions are supported in Version 1");
    normalized.set(`zip:${value}`, { type: "zip", value, stateCode, countryCode });
  }
  return [...normalized.values()].sort((a, b) => a.value.localeCompare(b.value));
}

function normalizeProducts(products: CampaignProductInput[]): CampaignProductInput[] {
  if (products.length === 0) throw new CampaignError("At least one product is required");
  const normalized = new Map<string, CampaignProductInput>();
  for (const product of products) {
    if (!(PRODUCT_CATALOG.map((item) => item.code) as readonly string[]).includes(product.code)) {
      throw new CampaignError(`Unsupported product code: ${product.code}`);
    }
    if (!(TARGETING_ROLES as readonly string[]).includes(product.role)) {
      throw new CampaignError(`Invalid campaign product role: ${product.role}`);
    }
    if (!Number.isInteger(product.weight) || product.weight < 0 || product.weight > 100) {
      throw new CampaignError("Product weights must be whole numbers from 0 to 100");
    }
    if (product.role === "offer_only" && product.weight !== 0) {
      throw new CampaignError("Offer-only products must use weight 0");
    }
    normalized.set(product.code, { code: product.code, role: product.role, weight: product.weight });
  }
  const result = [...normalized.values()].sort((a, b) => a.code.localeCompare(b.code));
  const targeting = result.filter((product) => product.role === "targeting");
  if (targeting.length === 0) throw new CampaignError("At least one targeting product is required");
  if (targeting.reduce((sum, product) => sum + product.weight, 0) !== 100) {
    throw new CampaignError("Targeting-product weights must total exactly 100");
  }
  return result;
}

function normalizeMembershipIds(value: number[]): number[] {
  const ids = [...new Set(value)];
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new CampaignError("teamMembershipIds must contain positive integers");
  }
  return ids.sort((a, b) => a - b);
}

function validCapacity(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value <= 0 || value > 1000) {
    throw new CampaignError("targetDoorsPerRepDay must be a whole number from 1 to 1000");
  }
  return value;
}

function makeWarningKey(productCode: string): string {
  return `${productCode}:targeting-model-unavailable`;
}

async function getCatalogByCode() {
  const rows = await db.select().from(productsTable).where(eq(productsTable.status, "active"));
  return new Map(rows.map((row) => [row.code, row]));
}

export async function requireCampaignInContext(campaignId: number, context: CampaignContext) {
  const [campaign] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(
      and(
        eq(blitzCampaignsTable.id, campaignId),
        eq(blitzCampaignsTable.workspaceId, context.workspaceId),
        eq(blitzCampaignsTable.teamId, context.teamId),
      ),
    )
    .limit(1);
  if (!campaign) throw new CampaignError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  return campaign;
}

function calendarDateInTimezone(timezone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

/**
 * Resolve attribution only from authenticated campaign/team context. A visit
 * is attributable when the acting canonical membership is selected on the
 * currently active campaign and the neighborhood is a non-stale built target.
 * Missing context deliberately returns null so legacy visits remain null-
 * scoped instead of being guessed into the latest campaign.
 */
export async function resolveActiveCampaignForVisit(
  context: CampaignContext,
  neighborhoodId: number,
): Promise<BlitzCampaign | null> {
  const candidates = await db
    .select({ campaign: blitzCampaignsTable })
    .from(blitzCampaignsTable)
    .innerJoin(
      blitzCampaignMembersTable,
      and(
        eq(blitzCampaignMembersTable.blitzCampaignId, blitzCampaignsTable.id),
        eq(blitzCampaignMembersTable.teamMembershipId, context.teamMembershipId),
        eq(blitzCampaignMembersTable.participationStatus, "selected"),
      ),
    )
    .innerJoin(
      teamMembershipsTable,
      and(
        eq(teamMembershipsTable.id, blitzCampaignMembersTable.teamMembershipId),
        eq(teamMembershipsTable.teamId, context.teamId),
        eq(teamMembershipsTable.userId, context.userId),
        eq(teamMembershipsTable.status, "active"),
      ),
    )
    .innerJoin(
      blitzCampaignTargetsTable,
      and(
        eq(blitzCampaignTargetsTable.blitzCampaignId, blitzCampaignsTable.id),
        eq(blitzCampaignTargetsTable.neighborhoodId, neighborhoodId),
        inArray(blitzCampaignTargetsTable.status, ["eligible", "selected", "completed"]),
      ),
    )
    .where(
      and(
        eq(blitzCampaignsTable.workspaceId, context.workspaceId),
        eq(blitzCampaignsTable.teamId, context.teamId),
        eq(blitzCampaignsTable.status, "active"),
      ),
    )
    .orderBy(desc(blitzCampaignsTable.activatedAt))
    .limit(2);

  const campaign = candidates[0]?.campaign;
  if (!campaign) return null;
  const today = calendarDateInTimezone(campaign.timezone);
  if ((today < campaign.startDate || today > campaign.endDate) && !standingCampaign(campaign.id)) return null;
  return campaign;
}

/** Resolve an explicitly selected campaign for an operational visit. */
export async function resolveCampaignForVisit(
  context: CampaignContext,
  campaignId: number,
  neighborhoodId: number,
): Promise<BlitzCampaign> {
  const campaign = await requireCampaignInContext(campaignId, context);
  const [membership] = await db
    .select({ id: blitzCampaignMembersTable.id })
    .from(blitzCampaignMembersTable)
    .innerJoin(teamMembershipsTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
    .where(
      and(
        eq(blitzCampaignMembersTable.blitzCampaignId, campaignId),
        eq(blitzCampaignMembersTable.teamMembershipId, context.teamMembershipId),
        eq(blitzCampaignMembersTable.participationStatus, "selected"),
        eq(teamMembershipsTable.teamId, context.teamId),
        eq(teamMembershipsTable.userId, context.userId),
        eq(teamMembershipsTable.status, "active"),
      ),
    )
    .limit(1);
  if (!membership) throw new CampaignError("Campaign membership is not selected", 403, "CAMPAIGN_MEMBERSHIP_REQUIRED");

  const [target] = await db
    .select({ id: blitzCampaignTargetsTable.id })
    .from(blitzCampaignTargetsTable)
    .where(
      and(
        eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId),
        eq(blitzCampaignTargetsTable.neighborhoodId, neighborhoodId),
        inArray(blitzCampaignTargetsTable.status, ["eligible", "selected", "completed"]),
      ),
    )
    .limit(1);
  if (!target) throw new CampaignError("Neighborhood is not eligible campaign territory", 409, "CAMPAIGN_TARGET_REQUIRED");
  if (campaign.status !== "active") throw new CampaignError("Campaign is not active for operational visits", 409, "CAMPAIGN_NOT_ACTIVE");

  const today = calendarDateInTimezone(campaign.timezone);
  if ((today < campaign.startDate || today > campaign.endDate) && !standingCampaign(campaign.id)) {
    throw new CampaignError("Campaign is outside its operating window", 409, "CAMPAIGN_OUTSIDE_WINDOW");
  }
  return campaign;
}

async function requireActiveCampaignMembers(teamMembershipIds: number[], teamId: number) {
  if (teamMembershipIds.length === 0) return [];
  const memberships = await db
    .select()
    .from(teamMembershipsTable)
    .where(inArray(teamMembershipsTable.id, teamMembershipIds));
  if (memberships.length !== teamMembershipIds.length) {
    throw new CampaignError("One or more selected team memberships do not exist");
  }
  for (const membership of memberships) {
    if (membership.teamId !== teamId) {
      throw new CampaignError("Selected team membership does not belong to the campaign team", 403, "TEAM_SCOPE_VIOLATION");
    }
    if (membership.status !== "active") {
      throw new CampaignError("Paused or deactivated team members cannot be selected for campaign work", 409, "MEMBER_NOT_ACTIVE");
    }
  }
  return memberships;
}

const VERIFIED_SOURCE_VERACITY = new Set([
  "parcel_verified",
  "public_record_verified",
  "tract_estimate",
  "proxy",
  "door_confirmed",
  "unavailable",
  "dev_only",
]);

function sourceVeracityForLegacySource(source: unknown): string | null {
  if (typeof source !== "string") return null;
  if (source === "parcel") return "parcel_verified";
  if (source === "tract") return "tract_estimate";
  if (source === "door") return "door_confirmed";
  return VERIFIED_SOURCE_VERACITY.has(source) ? source : null;
}

function hvacReadiness(neighborhood: NeighborhoodTargetingInput): ProductScore {
  const breakdown = parseLegacyBreakdown(neighborhood.scoreBreakdown);
  const model = typeof breakdown?.model === "string" ? breakdown.model : null;
  const rows = Array.isArray(breakdown?.rows) ? breakdown.rows : [];
  const hasVerifiedModel = model === "parcel-tract-8factor" && rows.length > 0 && rows.every((row) => {
    if (!row || typeof row !== "object") return false;
    const value = row as Record<string, unknown>;
    return typeof value.key === "string"
      && typeof value.value === "number"
      && typeof value.max === "number"
      && sourceVeracityForLegacySource(value.source) !== null;
  });
  const sourceVeracity = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const source = sourceVeracityForLegacySource((row as Record<string, unknown>).source);
    if (source) sourceVeracity.add(source);
  }
  if (sourceVeracity.size === 0) sourceVeracity.add("unavailable");

  return {
    productCode: "hvac",
    profileKey: "route-erica-hvac",
    modelVersion: "parcel-tract-8factor-v1",
    approvedForTargeting: true,
    status: hasVerifiedModel ? "available" : "partial",
    sourceVeracity: [...sourceVeracity],
    coverage: hasVerifiedModel ? 1 : 0,
    confidence: hasVerifiedModel ? "high" : "low",
    warnings: hasVerifiedModel
      ? []
      : [{
          key: "hvac:legacy-score-breakdown-unavailable",
          message: "HVAC targeting model is approved, but this neighborhood lacks a complete verified legacy score breakdown.",
          acknowledgementRequired: false,
        }],
    score: hasVerifiedModel && neighborhood.knockScore !== null ? Math.max(0, Math.min(100, neighborhood.knockScore)) : null,
    scoreTier: hasVerifiedModel ? neighborhood.scoreTier : null,
    scoreBreakdown: breakdown,
  };
}

function unavailableReadiness(productCode: "solar" | "battery"): ProductScore {
  const isSolar = productCode === "solar";
  return {
    productCode,
    profileKey: `${productCode}-readiness`,
    modelVersion: `${productCode}-readiness-v1`,
    approvedForTargeting: false,
    status: "unavailable",
    sourceVeracity: ["unavailable"],
    coverage: 0,
    confidence: "none",
    warnings: [{
      key: makeWarningKey(productCode),
      message: isSolar
        ? "No verified solar targeting factors are connected. Solar receives no targeting score."
        : "No approved battery targeting model is connected. Battery receives no targeting score.",
      acknowledgementRequired: true,
    }],
    score: null,
    scoreTier: null,
    scoreBreakdown: {
      productCode,
      status: "unavailable",
      reason: isSolar ? "verified_solar_sources_not_connected" : "approved_battery_model_not_available",
    },
  };
}

function unscoredSolarReadiness(): ProductScore {
  return {
    productCode: "solar",
    profileKey: "solar-unscored-manual",
    modelVersion: "manual-unscored-v1",
    approvedForTargeting: true,
    status: "available",
    sourceVeracity: ["manager_selected_manual"],
    coverage: 1,
    confidence: "high",
    warnings: [],
    score: null,
    scoreTier: null,
    scoreBreakdown: null,
  };
}

export const productTargetingAdapters: Readonly<Record<"hvac" | "solar" | "battery", ProductTargetingAdapter>> = {
  hvac: {
    productCode: "hvac",
    profileKey: "route-erica-hvac",
    modelVersion: "parcel-tract-8factor-v1",
    scoreNeighborhood: hvacReadiness,
  },
  solar: {
    productCode: "solar",
    profileKey: "solar-readiness",
    modelVersion: "solar-readiness-v1",
    scoreNeighborhood: () => unavailableReadiness("solar"),
  },
  battery: {
    productCode: "battery",
    profileKey: "battery-readiness",
    modelVersion: "battery-readiness-v1",
    scoreNeighborhood: () => unavailableReadiness("battery"),
  },
};

export function computeCombinedScore(productScores: Array<{ score: number | null; weight: number; approvedForTargeting: boolean }>) {
  let weightedTotal = 0;
  let scoredWeight = 0;
  for (const productScore of productScores) {
    if (!productScore.approvedForTargeting || productScore.score === null) continue;
    weightedTotal += productScore.score * productScore.weight;
    scoredWeight += productScore.weight;
  }
  return {
    score: scoredWeight > 0 ? Math.round(weightedTotal / 100) : null,
    scoredWeight,
    coverage: scoredWeight === 100 ? "complete" : scoredWeight > 0 ? "partial" : "unavailable",
  } as const;
}

function productScoreForNeighborhood(productCode: string, neighborhood: NeighborhoodTargetingInput): ProductScore {
  const adapter = productTargetingAdapters[productCode as keyof typeof productTargetingAdapters];
  if (!adapter) throw new CampaignError(`No targeting adapter is registered for product: ${productCode}`);
  return adapter.scoreNeighborhood(neighborhood);
}

async function campaignShape(campaignId: number) {
  const [campaign] = await db.select().from(blitzCampaignsTable).where(eq(blitzCampaignsTable.id, campaignId)).limit(1);
  if (!campaign) throw new CampaignError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  const [regions, productRows, memberRows] = await Promise.all([
    db.select().from(blitzCampaignRegionsTable).where(eq(blitzCampaignRegionsTable.blitzCampaignId, campaignId)).orderBy(asc(blitzCampaignRegionsTable.regionValue)),
    db
      .select({
        id: blitzCampaignProductsTable.id,
        productId: productsTable.id,
        code: productsTable.code,
        name: productsTable.name,
        role: blitzCampaignProductsTable.role,
        weight: blitzCampaignProductsTable.weight,
        scoreProfileKey: blitzCampaignProductsTable.scoreProfileKey,
      })
      .from(blitzCampaignProductsTable)
      .innerJoin(productsTable, eq(blitzCampaignProductsTable.productId, productsTable.id))
      .where(eq(blitzCampaignProductsTable.blitzCampaignId, campaignId))
      .orderBy(asc(productsTable.code)),
    db
      .select({
        id: blitzCampaignMembersTable.id,
        teamMembershipId: blitzCampaignMembersTable.teamMembershipId,
        campaignRole: blitzCampaignMembersTable.campaignRole,
        participationStatus: blitzCampaignMembersTable.participationStatus,
        userId: teamMembershipsTable.userId,
        membershipRole: teamMembershipsTable.role,
        membershipStatus: teamMembershipsTable.status,
      })
      .from(blitzCampaignMembersTable)
      .innerJoin(teamMembershipsTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
      .where(eq(blitzCampaignMembersTable.blitzCampaignId, campaignId))
      .orderBy(asc(blitzCampaignMembersTable.teamMembershipId)),
  ]);
  return {
    campaign: { ...campaign, settings: normalizedCampaignSettings(campaign.settings) },
    regions,
    products: productRows,
    members: memberRows,
  };
}

function campaignWarnings(products: Array<{ code: string; role: string }>, targetingMode: TargetingMode | null): Array<{ key: string; message: string; acknowledgementRequired: boolean }> {
  return products
    .filter((product) => product.role === "targeting")
    .filter((product) => !(product.code === "solar" && targetingMode === "unscored_neutral"))
    .flatMap((product) => productScoreForNeighborhood(product.code, {
      knockScore: null,
      scoreTier: "skip",
      scoreBreakdown: null,
    }).warnings);
}

function scoreProfileKeyForCampaignProduct(product: CampaignProductInput, targetingMode: TargetingMode | null): string | null {
  if (product.role !== "targeting") return null;
  if (product.code === "solar" && targetingMode === "unscored_neutral") return null;
  return `${product.code}-default`;
}

async function replaceCampaignRelations(
  campaignId: number,
  teamId: number,
  input: { regions?: CampaignRegionInput[]; products?: CampaignProductInput[]; teamMembershipIds?: number[] },
) {
  const existing = await campaignShape(campaignId);
  const regions = input.regions === undefined ? existing.regions.map((region) => ({
    type: region.regionType as "zip",
    value: region.regionValue,
    stateCode: region.stateCode,
    countryCode: region.countryCode,
  })) : normalizeRegions(input.regions);
  const products = input.products === undefined ? existing.products.map((product) => ({
    code: product.code as CampaignProductInput["code"],
    role: product.role as CampaignProductInput["role"],
    weight: product.weight,
  })) : normalizeProducts(input.products);
  const targetingMode = isTargetingMode(existing.campaign.settings?.targetingMode)
    ? existing.campaign.settings.targetingMode
    : null;
  const memberIds = input.teamMembershipIds === undefined
    ? existing.members.filter((member) => member.participationStatus === "selected").map((member) => member.teamMembershipId)
    : normalizeMembershipIds(input.teamMembershipIds);

  if (memberIds.length === 0) throw new CampaignError("At least one active team member must be selected");
  const activeMembers = await requireActiveCampaignMembers(memberIds, teamId);
  const catalog = await getCatalogByCode();
  for (const product of products) {
    if (!catalog.has(product.code)) throw new CampaignError(`Active catalog product missing: ${product.code}`);
  }

  await db.transaction(async (tx) => {
    await tx.delete(blitzCampaignRegionsTable).where(eq(blitzCampaignRegionsTable.blitzCampaignId, campaignId));
    await tx.insert(blitzCampaignRegionsTable).values(regions.map((region) => ({
      blitzCampaignId: campaignId,
      regionType: region.type,
      regionValue: region.value,
      stateCode: region.stateCode ?? null,
      countryCode: region.countryCode ?? "US",
    })));

    await tx.delete(blitzCampaignProductsTable).where(eq(blitzCampaignProductsTable.blitzCampaignId, campaignId));
    await tx.insert(blitzCampaignProductsTable).values(products.map((product) => ({
      blitzCampaignId: campaignId,
      productId: catalog.get(product.code)!.id,
      role: product.role,
      weight: product.weight,
      scoreProfileKey: scoreProfileKeyForCampaignProduct(product, targetingMode),
    })));

    await tx.update(blitzCampaignMembersTable)
      .set({ participationStatus: "removed", removedAt: new Date() })
      .where(and(eq(blitzCampaignMembersTable.blitzCampaignId, campaignId), ne(blitzCampaignMembersTable.participationStatus, "removed")));
    if (memberIds.length > 0) {
      for (const membershipId of memberIds) {
        await tx
          .insert(blitzCampaignMembersTable)
          .values({
            blitzCampaignId: campaignId,
            teamMembershipId: membershipId,
            campaignRole: activeMembers.find((member) => member.id === membershipId)?.role === "rep" ? "rep" : "manager",
            participationStatus: "selected",
          })
          .onConflictDoUpdate({
            target: [blitzCampaignMembersTable.blitzCampaignId, blitzCampaignMembersTable.teamMembershipId],
            set: { participationStatus: "selected", removedAt: null },
          });
      }
    }
  });
}

export async function ensureCampaignProductCatalog() {
  for (const product of PRODUCT_CATALOG) {
    await db
      .insert(productsTable)
      .values({ ...product, status: "active", metadata: { seededBy: "blitz-campaign-foundation" } })
      .onConflictDoUpdate({
        target: productsTable.code,
        set: { name: product.name, category: product.category, status: "active", updatedAt: new Date() },
      });
  }
  return db.select().from(productsTable).where(inArray(productsTable.code, PRODUCT_CATALOG.map((product) => product.code))).orderBy(asc(productsTable.code));
}

/** Owner-controlled companion to the explicit legacy team bootstrap; never run at startup. */
export async function bootstrapRouteEricaCampaignFoundation(input: Parameters<typeof bootstrapLegacyRouteEricaTeam>[0]) {
  const teamBackfill = await bootstrapLegacyRouteEricaTeam(input);
  const catalog = await ensureCampaignProductCatalog();
  const hvac = catalog.find((product) => product.code === "hvac");
  if (!hvac) throw new Error("HVAC catalog seed failed");

  const [workspaceTeam] = await db
    .select({ workspaceId: teamsTable.workspaceId, teamId: teamsTable.id })
    .from(teamsTable)
    .where(eq(teamsTable.id, teamBackfill.teamId))
    .limit(1);
  if (!workspaceTeam) throw new Error("Route Erica team backfill did not produce a team");

  const [activityBounds] = await db
    .select({
      firstActivity: sql<Date | null>`min(${neighborhoodsTable.createdAt})`,
      lastActivity: sql<Date | null>`max(${neighborhoodsTable.updatedAt})`,
    })
    .from(neighborhoodsTable);
  const startDate = isoDateOnly(activityBounds?.firstActivity);
  const endDate = isoDateOnly(activityBounds?.lastActivity ?? activityBounds?.firstActivity);
  const slug = "route-erica-atlanta-prototype";

  let [campaign] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(and(eq(blitzCampaignsTable.workspaceId, workspaceTeam.workspaceId), eq(blitzCampaignsTable.slug, slug)))
    .limit(1);
  if (!campaign) {
    [campaign] = await db
      .insert(blitzCampaignsTable)
      .values({
        workspaceId: workspaceTeam.workspaceId,
        teamId: workspaceTeam.teamId,
        marketSlug: "route-erica-atlanta-hvac",
        name: "Route Erica Atlanta Prototype",
        slug,
        objective: "Historical Route Erica Atlanta prototype backfill",
        status: "completed",
        timezone: "America/New_York",
        startDate,
        endDate: endDate < startDate ? startDate : endDate,
        settings: { historical: true, dateSource: "neighborhood_created_updated_timestamps" },
      })
      .returning();
  }

  const [zips, activeMembers] = await Promise.all([
    db.selectDistinct({ zip: neighborhoodsTable.zip }).from(neighborhoodsTable).orderBy(asc(neighborhoodsTable.zip)),
    db.select({ id: teamMembershipsTable.id, role: teamMembershipsTable.role })
      .from(teamMembershipsTable)
      .where(and(eq(teamMembershipsTable.teamId, workspaceTeam.teamId), eq(teamMembershipsTable.status, "active"))),
  ]);

  await db.transaction(async (tx) => {
    for (const row of zips) {
      if (!ZIP_RE.test(row.zip)) continue;
      await tx.insert(blitzCampaignRegionsTable)
        .values({ blitzCampaignId: campaign.id, regionType: "zip", regionValue: row.zip, stateCode: "GA", countryCode: "US" })
        .onConflictDoNothing();
    }
    await tx.insert(blitzCampaignProductsTable)
      .values({ blitzCampaignId: campaign.id, productId: hvac.id, role: "targeting", weight: 100, scoreProfileKey: "hvac-default" })
      .onConflictDoNothing();
    for (const member of activeMembers) {
      await tx.insert(blitzCampaignMembersTable)
        .values({
          blitzCampaignId: campaign.id,
          teamMembershipId: member.id,
          campaignRole: member.role === "leader" || member.role === "manager" ? "manager" : "rep",
          participationStatus: "selected",
        })
        .onConflictDoNothing();
    }
  });

  return { campaignId: campaign.id, workspaceId: workspaceTeam.workspaceId, teamId: workspaceTeam.teamId };
}

/**
 * Compatibility entry point for historical regression fixtures. This only
 * creates the Route Erica shell/campaign foundation; it never enrolls users,
 * rewrites invites, or runs during application startup.
 */
export async function backfillRouteEricaCampaignFoundation() {
  return bootstrapRouteEricaCampaignFoundation({ members: [] });
}

export async function createCampaign(context: CampaignContext, input: Required<Pick<CampaignWriteInput, "name" | "startDate">> & CampaignWriteInput) {
  const name = input.name.trim();
  if (!name || name.length > 160) throw new CampaignError("name must be a non-empty string no longer than 160 characters");
  const startDate = dateOnly(input.startDate, "startDate");
  const endDate = input.endDate ? dateOnly(input.endDate, "endDate") : addCalendarDays(startDate, 9);
  if (endDate < startDate) throw new CampaignError("endDate must be on or after startDate");
  const timezone = input.timezone?.trim() || "America/New_York";
  if (timezone.length > 100) throw new CampaignError("timezone is too long");
  const objective = input.objective?.trim() || null;
  const capacity = validCapacity(input.targetDoorsPerRepDay);
  const regions = normalizeRegions(input.regions ?? []);
  const solarFirst = solarFirstForScope(context);
  const products = normalizeProducts(newCampaignProducts(input.products, solarFirst));
  const settings = campaignSettingsForProducts(products, {
    ...input,
    targetingMode: input.targetingMode ?? (solarFirst && input.products === undefined ? "unscored_neutral" : undefined),
  }, { acknowledgedWarningKeys: [], ...(solarFirst ? { salesOfferingPolicy: "solar_first_v1" } : {}) });
  const memberIds = normalizeMembershipIds(input.teamMembershipIds ?? []);
  if (memberIds.length === 0) throw new CampaignError("At least one active team member must be selected");
  const activeMembers = await requireActiveCampaignMembers(memberIds, context.teamId);
  const catalog = await getCatalogByCode();
  for (const product of products) {
    if (!catalog.has(product.code)) throw new CampaignError(`Active catalog product missing: ${product.code}`);
  }

  const [team] = await db.select().from(teamsTable).where(eq(teamsTable.id, context.teamId)).limit(1);
  if (!team || team.workspaceId !== context.workspaceId) throw new CampaignError("Session team is not in the session workspace", 403, "TEAM_SCOPE_VIOLATION");

  const slug = slugify(name);
  const [existing] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(and(eq(blitzCampaignsTable.workspaceId, context.workspaceId), eq(blitzCampaignsTable.slug, slug)))
    .limit(1);
  if (existing) {
    if (existing.teamId !== context.teamId) {
      throw new CampaignError("Campaign slug already exists outside the current team", 409, "CAMPAIGN_SCOPE_CONFLICT");
    }
    return { ...(await campaignShape(existing.id)), idempotent: true };
  }

  const [campaign] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(blitzCampaignsTable)
      .values({
        workspaceId: context.workspaceId,
        teamId: context.teamId,
        marketSlug: slug,
        name,
        slug,
        objective,
        status: "draft",
        timezone,
        startDate,
        endDate,
        targetDoorsPerRepDay: capacity,
        settings,
        createdByUserId: context.userId,
      })
      .returning();
    const created = inserted[0];
    await tx.insert(blitzCampaignRegionsTable).values(regions.map((region) => ({
      blitzCampaignId: created.id,
      regionType: region.type,
      regionValue: region.value,
      stateCode: region.stateCode ?? null,
      countryCode: region.countryCode ?? "US",
    })));
    await tx.insert(blitzCampaignProductsTable).values(products.map((product) => ({
      blitzCampaignId: created.id,
      productId: catalog.get(product.code)!.id,
      role: product.role,
      weight: product.weight,
      scoreProfileKey: scoreProfileKeyForCampaignProduct(product, settings.targetingMode),
    })));
    if (memberIds.length > 0) {
      await tx.insert(blitzCampaignMembersTable).values(memberIds.map((membershipId) => ({
        blitzCampaignId: created.id,
        teamMembershipId: membershipId,
        campaignRole: activeMembers.find((member) => member.id === membershipId)?.role === "rep" ? "rep" : "manager",
        participationStatus: "selected",
      })));
    }
    return [created];
  });
  return { ...(await campaignShape(campaign.id)), idempotent: false };
}

export async function updateCampaign(context: CampaignContext, campaignId: number, input: CampaignWriteInput) {
  const campaign = await requireCampaignInContext(campaignId, context);
  if (["active", "completed", "archived"].includes(campaign.status)) {
    throw new CampaignError("Active, completed, and archived campaigns cannot be edited through draft configuration", 409, "CAMPAIGN_NOT_EDITABLE");
  }
  const startDate = input.startDate ? dateOnly(input.startDate, "startDate") : campaign.startDate;
  const endDate = input.endDate ? dateOnly(input.endDate, "endDate") : campaign.endDate;
  if (endDate < startDate) throw new CampaignError("endDate must be on or after startDate");
  const name = input.name === undefined ? campaign.name : input.name.trim();
  if (!name || name.length > 160) throw new CampaignError("name must be a non-empty string no longer than 160 characters");
  const capacity = input.targetDoorsPerRepDay === undefined ? campaign.targetDoorsPerRepDay : validCapacity(input.targetDoorsPerRepDay);
  const settings = campaign.settings ?? { acknowledgedWarningKeys: [] };
  const currentShape = await campaignShape(campaignId);
  const nextProducts = normalizeProducts(input.products ?? currentShape.products.map((product) => ({
    code: product.code as CampaignProductInput["code"],
    role: product.role as CampaignProductInput["role"],
    weight: product.weight,
  })));
  // Preserve the policy only on newly opted-in campaigns, not historical rows.
  if (settings.salesOfferingPolicy === "solar_first_v1" && !nextProducts.some((product) => product.code === "solar")) {
    throw new CampaignError("Solar is a standard sales offering for this campaign", 409, "SOLAR_OFFERING_REQUIRED");
  }
  const nextSettings = campaignSettingsForProducts(nextProducts, input, settings);
  const timezone = input.timezone === undefined ? campaign.timezone : input.timezone.trim();
  if (!timezone || timezone.length > 100) throw new CampaignError("timezone must be a non-empty string no longer than 100 characters");
  await db
    .update(blitzCampaignsTable)
    .set({
      name,
      slug: input.name === undefined ? campaign.slug : slugify(name),
      objective: input.objective === undefined ? campaign.objective : input.objective?.trim() || null,
      startDate,
      endDate,
      timezone,
      targetDoorsPerRepDay: capacity,
      settings: nextSettings,
      updatedAt: new Date(),
    })
    .where(eq(blitzCampaignsTable.id, campaignId));
  if (input.regions !== undefined || input.products !== undefined || input.teamMembershipIds !== undefined) {
    await replaceCampaignRelations(campaignId, context.teamId, input);
  }
  return campaignShape(campaignId);
}

export type CampaignTerritoryImpact = {
  totalHomes: number;
  zonedHomes: number;
  unzonedHomes: number;
  ownerlessZones: number;
  ownerlessZoneHomes: number;
};

async function campaignTerritoryImpact(campaignId: number): Promise<CampaignTerritoryImpact> {
  const activeZoneForHome = exists(
    db.select({ id: zoneHomesTable.id })
      .from(zoneHomesTable)
      .innerJoin(zonesTable, eq(zoneHomesTable.zoneId, zonesTable.id))
      .where(and(
        eq(zoneHomesTable.homeId, homesTable.id),
        eq(zoneHomesTable.blitzCampaignId, campaignId),
        isNull(zoneHomesTable.revokedAt),
        eq(zonesTable.status, "active"),
      )),
  );
  const ownerlessZoneForHome = exists(
    db.select({ id: zoneHomesTable.id })
      .from(zoneHomesTable)
      .innerJoin(zonesTable, eq(zoneHomesTable.zoneId, zonesTable.id))
      .where(and(
        eq(zoneHomesTable.homeId, homesTable.id),
        eq(zoneHomesTable.blitzCampaignId, campaignId),
        isNull(zoneHomesTable.revokedAt),
        eq(zonesTable.status, "active"),
        isNull(zonesTable.ownerRepUserId),
      )),
  );
  const [total, zoned, ownerless, ownerlessHomes] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(homesTable).where(eq(homesTable.blitzCampaignId, campaignId)),
    db.select({ count: sql<number>`count(*)` }).from(homesTable).where(and(eq(homesTable.blitzCampaignId, campaignId), activeZoneForHome)),
    db.select({ count: sql<number>`count(*)` }).from(zonesTable).where(and(eq(zonesTable.blitzCampaignId, campaignId), eq(zonesTable.status, "active"), isNull(zonesTable.ownerRepUserId))),
    db.select({ count: sql<number>`count(*)` }).from(homesTable).where(and(eq(homesTable.blitzCampaignId, campaignId), ownerlessZoneForHome)),
  ]);
  const totalHomes = Number(total[0]?.count ?? 0);
  const zonedHomes = Number(zoned[0]?.count ?? 0);
  return {
    totalHomes,
    zonedHomes,
    unzonedHomes: Math.max(0, totalHomes - zonedHomes),
    ownerlessZones: Number(ownerless[0]?.count ?? 0),
    ownerlessZoneHomes: Number(ownerlessHomes[0]?.count ?? 0),
  };
}

export async function getCampaignTerritoryMode(context: CampaignContext, campaignId: number) {
  const campaign = await requireCampaignInContext(campaignId, context);
  const territoryVisibilityMode = normalizeTerritoryVisibilityMode(campaign.settings?.territoryVisibilityMode);
  const impact = await campaignTerritoryImpact(campaignId);
  return {
    campaign: {
      id: campaign.id,
      workspaceId: campaign.workspaceId,
      teamId: campaign.teamId,
      status: campaign.status,
      territoryVisibilityMode,
    },
    territoryVisibilityMode,
    impact,
  };
}

/**
 * Slice 1 configuration only. This deliberately does not alter zones, homes,
 * assignments, or the rep visibility predicate; Slice 2 consumes this value.
 */
export async function updateCampaignTerritoryMode(
  context: CampaignContext,
  campaignId: number,
  mode: TerritoryVisibilityMode,
) {
  const campaign = await requireCampaignInContext(campaignId, context);
  if (["completed", "archived"].includes(campaign.status)) {
    throw new CampaignError("Completed and archived campaigns cannot change territory mode", 409, "CAMPAIGN_NOT_EDITABLE");
  }
  const [updated] = await db
    .update(blitzCampaignsTable)
    .set({
      settings: { ...(campaign.settings ?? {}), territoryVisibilityMode: mode },
      updatedAt: new Date(),
    })
    .where(and(
      eq(blitzCampaignsTable.id, campaignId),
      eq(blitzCampaignsTable.workspaceId, context.workspaceId),
      eq(blitzCampaignsTable.teamId, context.teamId),
    ))
    .returning();
  if (!updated) throw new CampaignError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  const territoryVisibilityMode = normalizeTerritoryVisibilityMode(updated.settings?.territoryVisibilityMode);
  const impact = await campaignTerritoryImpact(campaignId);
  return {
    campaign: {
      id: updated.id,
      workspaceId: updated.workspaceId,
      teamId: updated.teamId,
      status: updated.status,
      territoryVisibilityMode,
    },
    territoryVisibilityMode,
    impact,
  };
}

export async function previewCampaign(context: CampaignContext, campaignId: number) {
  const shape = await campaignShape((await requireCampaignInContext(campaignId, context)).id);
  const targetingMode = isTargetingMode(shape.campaign.settings?.targetingMode) ? shape.campaign.settings.targetingMode : null;
  const primaryProduct = shape.products.find((product) => product.role === "targeting");
  const unscoredSolar = primaryProduct?.code === "solar" && targetingMode === "unscored_neutral";
  const zips = shape.regions.filter((region) => region.regionType === "zip").map((region) => region.regionValue);
  const candidateNeighborhoods = zips.length === 0
    ? []
    : await db
        .select({
          id: neighborhoodsTable.id,
          zip: neighborhoodsTable.zip,
          knockScore: neighborhoodsTable.knockScore,
          scoreTier: neighborhoodsTable.scoreTier,
          scoreBreakdown: neighborhoodsTable.scoreBreakdown,
        })
        .from(neighborhoodsTable)
        .where(inArray(neighborhoodsTable.zip, zips));
  const territorySourceState = territoryStateForNeighborhoods(candidateNeighborhoods);
  const neighborhoods = candidateNeighborhoods.filter(
    (neighborhood) => classifyTerritorySource(neighborhood.scoreBreakdown) !== "unverified",
  );
  const homeCounts = neighborhoods.length === 0
    ? []
    : await db
        .select({ neighborhoodId: homesTable.neighborhoodId, count: sql<number>`count(*)::int` })
        .from(homesTable)
        .where(inArray(homesTable.neighborhoodId, neighborhoods.map((row) => row.id)))
        .groupBy(homesTable.neighborhoodId);
  const homeCountByNeighborhood = new Map(homeCounts.map((row) => [row.neighborhoodId, row.count]));
  const missingZips = zips.filter((zip) => !neighborhoods.some((neighborhood) => neighborhood.zip === zip));
  const estimatedDoors = neighborhoods.reduce((sum, neighborhood) => {
    const parsed = estimatedDoorsFromBreakdown(neighborhood.scoreBreakdown);
    return sum + (parsed > 0 ? parsed : homeCountByNeighborhood.get(neighborhood.id) ?? 0);
  }, 0);
  const selectedMembers = shape.members.filter((member) => member.participationStatus === "selected" && member.membershipStatus === "active");
  const capacityPerDay = (shape.campaign.targetDoorsPerRepDay ?? 0) * selectedMembers.length;
  const estimatedRepDays = capacityPerDay > 0 ? Math.ceil(estimatedDoors / capacityPerDay) : null;
  const warnings = campaignWarnings(shape.products, targetingMode);
  const perProductReadiness = shape.products.map((product) => {
    const manualUnscored = unscoredSolar && product.code === "solar" && product.role === "targeting";
    const adapterScore = manualUnscored ? {
      ...unavailableReadiness("solar"),
      approvedForTargeting: true,
      status: "available" as const,
      sourceVeracity: ["manager_selected_manual"],
      confidence: "high" as const,
      warnings: [],
    } : productScoreForNeighborhood(product.code, {
      knockScore: null,
      scoreTier: "skip",
      scoreBreakdown: null,
    });
    const scores = neighborhoods.map((neighborhood) => productScoreForNeighborhood(product.code, neighborhood));
    const scoredNeighborhoodCount = manualUnscored ? 0 : scores.filter((score) => score.score !== null).length;
    const sourceVeracity = manualUnscored ? ["manager_selected_manual"] : [...new Set(scores.flatMap((score) => score.sourceVeracity))];
    const productWarnings = [...new Map(scores.flatMap((score) => score.warnings).map((warning) => [warning.key, warning])).values()];
    const allAvailable = scores.length > 0 && scores.every((score) => score.status === "available");
    return {
      ...adapterScore,
      status: allAvailable ? "available" : scoredNeighborhoodCount > 0 ? "partial" : adapterScore.status,
      sourceVeracity: sourceVeracity.length > 0 ? sourceVeracity : adapterScore.sourceVeracity,
      coverage: neighborhoods.length > 0 ? scoredNeighborhoodCount / neighborhoods.length : 0,
      confidence: allAvailable ? "high" : scoredNeighborhoodCount > 0 ? "medium" : adapterScore.confidence,
      warnings: manualUnscored ? [] : productWarnings.length > 0 ? productWarnings : adapterScore.warnings,
      score: null,
      scoreTier: null,
      scoreBreakdown: null,
      matchedNeighborhoodCount: neighborhoods.length,
      scoredNeighborhoodCount,
    };
  });
  const scoreDistribution = { priority: 0, strong: 0, backup: 0, skip: 0, unavailable: 0 };
  for (const neighborhood of unscoredSolar ? [] : neighborhoods) {
    const productScores = shape.products.map((product) => ({
      product,
      score: productScoreForNeighborhood(product.code, neighborhood),
    }));
    const combined = computeCombinedScore(productScores.map(({ product, score }) => ({
      score: product.role === "targeting" ? score.score : null,
      weight: product.weight,
      approvedForTargeting: product.role === "targeting" && score.approvedForTargeting,
    })));
    if (combined.score === null) scoreDistribution.unavailable++;
    else scoreDistribution[calcTier(combined.score) as keyof typeof scoreDistribution]++;
  }
  const hasApprovedTargetingProduct = perProductReadiness.some((product) =>
    shape.products.some((selected) => selected.code === product.productCode && selected.role === "targeting")
      && product.approvedForTargeting,
  );
  const blockers = [
    ...(shape.regions.length === 0 ? ["At least one ZIP region is required."] : []),
    ...(territorySourceState === "territory_not_loaded" ? ["No verified or explicitly synthetic territory is loaded for the selected ZIPs."] : []),
    ...(primaryProduct?.code === "solar" && targetingMode === null ? ["Solar requires an explicit scored or unscored_neutral targeting mode."] : []),
    ...(!hasApprovedTargetingProduct ? ["No approved targeting product is selected."] : []),
    ...(shape.campaign.settings?.pilotMode === true ? ["Pilot mode must be explicitly released before campaign activation."] : []),
  ];
  return {
    campaign: shape.campaign,
    matchedZips: zips.filter((zip) => !missingZips.includes(zip)),
    missingZips,
    matchedNeighborhoodCount: neighborhoods.length,
    eligibleNeighborhoodCount: neighborhoods.length,
    estimatedDoors,
    estimatedRepDays,
    selectedActiveMemberCount: selectedMembers.length,
    selectedTeamCapacityPerDay: capacityPerDay,
    perProductReadiness,
    scoreDistribution,
    warnings,
    blockers,
    territorySourceState,
    targetingMode,
    scoresHidden: shape.campaign.settings?.hideScores === true,
  };
}

export async function buildCampaignTargets(context: CampaignContext, campaignId: number) {
  const shape = await campaignShape((await requireCampaignInContext(campaignId, context)).id);
  const targetingMode = isTargetingMode(shape.campaign.settings?.targetingMode) ? shape.campaign.settings.targetingMode : null;
  const primaryProduct = shape.products.find((product) => product.role === "targeting");
  const unscoredSolar = primaryProduct?.code === "solar" && targetingMode === "unscored_neutral";
  const zips = shape.regions.filter((region) => region.regionType === "zip").map((region) => region.regionValue);
  const candidateNeighborhoods = zips.length === 0
    ? []
    : await db
        .select({
          id: neighborhoodsTable.id,
          knockScore: neighborhoodsTable.knockScore,
          scoreTier: neighborhoodsTable.scoreTier,
          scoreBreakdown: neighborhoodsTable.scoreBreakdown,
        })
        .from(neighborhoodsTable)
        .where(inArray(neighborhoodsTable.zip, zips));
  const territorySourceState = territoryStateForNeighborhoods(candidateNeighborhoods);
  const neighborhoods = candidateNeighborhoods.filter(
    (neighborhood) => classifyTerritorySource(neighborhood.scoreBreakdown) !== "unverified",
  );
  const activeNeighborhoodIds = new Set(neighborhoods.map((neighborhood) => neighborhood.id));
  const existingTargets = await db
    .select()
    .from(blitzCampaignTargetsTable)
    .where(eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId));

  let built = 0;
  await db.transaction(async (tx) => {
    for (const target of existingTargets) {
      if (!activeNeighborhoodIds.has(target.neighborhoodId)) {
        await tx.update(blitzCampaignTargetsTable)
          .set({ status: "stale", updatedAt: new Date() })
          .where(eq(blitzCampaignTargetsTable.id, target.id));
      }
    }
    for (const neighborhood of neighborhoods) {
      const productScores = await Promise.all(shape.products.map(async (product) => ({
        product,
        score: unscoredSolar && product.code === "solar" && product.role === "targeting"
          ? unscoredSolarReadiness()
          : await productScoreForNeighborhood(product.code, neighborhood),
      })));
      const combined = computeCombinedScore(productScores.map(({ product, score }) => ({
        score: product.role === "targeting" ? score.score : null,
        weight: product.weight,
        approvedForTargeting: product.role === "targeting" && score.approvedForTargeting,
      })));
      const sourceReadiness = {
        territorySourceState,
        coverage: combined.coverage,
        scoredWeight: combined.scoredWeight,
        products: productScores.map(({ product, score }) => ({
          code: product.code,
          role: product.role,
          profileKey: score.profileKey,
          modelVersion: score.modelVersion,
          status: score.status,
          sourceVeracity: score.sourceVeracity,
          coverage: score.coverage,
          confidence: score.confidence,
          warnings: score.warnings,
        })),
      };
      const [target] = await tx
        .insert(blitzCampaignTargetsTable)
        .values({
          blitzCampaignId: campaignId,
          neighborhoodId: neighborhood.id,
          status: "eligible",
          combinedScore: combined.score,
          scoreTier: combined.score === null ? null : calcTier(combined.score),
          scoreModelVersion: "campaign-product-combined-v1",
          scoreBreakdown: unscoredSolar ? null : { combined, products: productScores.map(({ product, score }) => ({ code: product.code, role: product.role, score: score.score, weight: product.weight })) },
          sourceReadiness,
        })
        .onConflictDoUpdate({
          target: [blitzCampaignTargetsTable.blitzCampaignId, blitzCampaignTargetsTable.neighborhoodId],
          set: {
            status: "eligible",
            combinedScore: combined.score,
            scoreTier: combined.score === null ? null : calcTier(combined.score),
            scoreModelVersion: "campaign-product-combined-v1",
            scoreBreakdown: unscoredSolar ? null : { combined, products: productScores.map(({ product, score }) => ({ code: product.code, role: product.role, score: score.score, weight: product.weight })) },
            sourceReadiness,
            updatedAt: new Date(),
          },
        })
        .returning();
      for (const { product, score } of productScores) {
        await tx
          .insert(blitzCampaignTargetProductScoresTable)
          .values({
            blitzCampaignTargetId: target.id,
            productId: product.productId,
            score: product.role === "targeting" ? score.score : null,
            scoreTier: product.role === "targeting" ? score.scoreTier : null,
            weight: product.weight,
            scoreBreakdown: score.scoreBreakdown,
            sourceReadiness: {
              status: score.status,
              sourceVeracity: score.sourceVeracity,
              coverage: score.coverage,
              confidence: score.confidence,
              warnings: score.warnings,
              approvedForTargeting: score.approvedForTargeting,
            },
            modelVersion: score.modelVersion,
          })
          .onConflictDoUpdate({
            target: [
              blitzCampaignTargetProductScoresTable.blitzCampaignTargetId,
              blitzCampaignTargetProductScoresTable.productId,
              blitzCampaignTargetProductScoresTable.modelVersion,
            ],
            set: {
              score: product.role === "targeting" ? score.score : null,
              scoreTier: product.role === "targeting" ? score.scoreTier : null,
              weight: product.weight,
              scoreBreakdown: score.scoreBreakdown,
              sourceReadiness: {
                status: score.status,
                sourceVeracity: score.sourceVeracity,
                warnings: score.warnings,
                approvedForTargeting: score.approvedForTargeting,
              },
              calculatedAt: new Date(),
            },
          });
      }
      built++;
    }
  });
  return { campaignId, builtTargetCount: built, territorySourceState };
}

function acknowledgedWarningKeys(settings: Record<string, unknown> | null): string[] {
  const keys = settings?.acknowledgedWarningKeys;
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string") : [];
}

// ---------------------------------------------------------------------------
// Territory claims — the attribution ledger. A live claim records that a
// campaign currently owns a neighborhood; released claims are history. The
// ledger is append/release only so "which campaign treatment did this door
// receive, and when" is answerable from data alone.
// ---------------------------------------------------------------------------

/** Find live primary claims by OTHER active campaigns on this campaign's targets. */
async function findTerritoryClaimConflicts(
  workspaceId: number,
  campaignId: number,
  targetNeighborhoodIds: number[],
): Promise<Array<{ neighborhoodId: number; campaignId: number; campaignName: string }>> {
  if (targetNeighborhoodIds.length === 0) return [];
  const conflicts = await db
    .select({
      neighborhoodId: campaignTerritoryClaimsTable.neighborhoodId,
      campaignId: campaignTerritoryClaimsTable.campaignId,
      campaignName: blitzCampaignsTable.name,
    })
    .from(campaignTerritoryClaimsTable)
    .innerJoin(blitzCampaignsTable, eq(blitzCampaignsTable.id, campaignTerritoryClaimsTable.campaignId))
    .where(and(
      eq(campaignTerritoryClaimsTable.workspaceId, workspaceId),
      eq(campaignTerritoryClaimsTable.claimType, "primary"),
      sql`${campaignTerritoryClaimsTable.releasedAt} IS NULL`,
      ne(campaignTerritoryClaimsTable.campaignId, campaignId),
      inArray(campaignTerritoryClaimsTable.neighborhoodId, targetNeighborhoodIds),
    ));
  return conflicts;
}

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Claim all non-stale targets for a campaign (idempotent per campaign/neighborhood). */
async function claimCampaignTerritory(executor: DbExecutor, workspaceId: number, campaignId: number, targetNeighborhoodIds: number[]): Promise<void> {
  if (targetNeighborhoodIds.length === 0) return;
  await executor.insert(campaignTerritoryClaimsTable)
    .values(targetNeighborhoodIds.map((neighborhoodId) => ({
      workspaceId,
      campaignId,
      neighborhoodId,
      claimType: "primary" as const,
    })))
    .onConflictDoUpdate({
      target: [campaignTerritoryClaimsTable.campaignId, campaignTerritoryClaimsTable.neighborhoodId],
      set: { releasedAt: null, releaseReason: null, claimedAt: new Date() },
    });
}

/** Release this campaign's live claims, recording why (never delete history). */
async function releaseCampaignTerritory(campaignId: number, reason: "paused" | "completed" | "target_removed"): Promise<void> {
  await db.update(campaignTerritoryClaimsTable)
    .set({ releasedAt: new Date(), releaseReason: reason })
    .where(and(
      eq(campaignTerritoryClaimsTable.campaignId, campaignId),
      sql`${campaignTerritoryClaimsTable.releasedAt} IS NULL`,
    ));
}

export async function activateCampaign(context: CampaignContext, campaignId: number, acknowledgementKeys: string[]) {
  const campaign = await requireCampaignInContext(campaignId, context);
  if (!isCampaignStatus(campaign.status) || !["draft", "data_review", "ready", "paused"].includes(campaign.status)) {
    throw new CampaignError("Campaign cannot be activated from its current status", 409, "INVALID_CAMPAIGN_TRANSITION");
  }
  const preview = await previewCampaign(context, campaignId);
  if (preview.blockers.length > 0) throw new CampaignError(preview.blockers.join(" "), 409, "CAMPAIGN_ACTIVATION_BLOCKED");
  const targets = await db.select({ id: blitzCampaignTargetsTable.id, neighborhoodId: blitzCampaignTargetsTable.neighborhoodId })
    .from(blitzCampaignTargetsTable)
    .where(and(eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId), ne(blitzCampaignTargetsTable.status, "stale")));
  if (targets.length === 0) throw new CampaignError("Build campaign targets before activation", 409, "CAMPAIGN_TARGETS_REQUIRED");
  const members = await db.select().from(blitzCampaignMembersTable)
    .where(and(eq(blitzCampaignMembersTable.blitzCampaignId, campaignId), eq(blitzCampaignMembersTable.participationStatus, "selected")));
  if (members.length === 0) throw new CampaignError("At least one active team member must be selected", 409, "CAMPAIGN_MEMBERS_REQUIRED");
  await requireActiveCampaignMembers(members.map((member) => member.teamMembershipId), context.teamId);
  const requiredAcknowledgements = preview.warnings.filter((warning) => warning.acknowledgementRequired).map((warning) => warning.key);
  const provided = new Set(acknowledgementKeys);
  if (requiredAcknowledgements.some((key) => !provided.has(key))) {
    throw new CampaignError("Acknowledge all targeting-readiness warnings before activation", 409, "CAMPAIGN_WARNING_ACK_REQUIRED");
  }
  // Scoped territory non-overlap (replaces the old one-active-campaign-per-
  // workspace rule): another campaign's live claim on any of this campaign's
  // targets blocks activation with an actionable, owner-naming error.
  const targetNeighborhoodIds = targets.map((target) => target.neighborhoodId).filter((id): id is number => Number.isInteger(id));
  const claimConflicts = await findTerritoryClaimConflicts(context.workspaceId, campaignId, targetNeighborhoodIds);
  if (claimConflicts.length > 0) {
    const byCampaign = new Map<string, number>();
    for (const conflict of claimConflicts) {
      byCampaign.set(conflict.campaignName, (byCampaign.get(conflict.campaignName) ?? 0) + 1);
    }
    const summary = [...byCampaign.entries()].map(([name, count]) => `${name} (${count} neighborhood${count === 1 ? "" : "s"})`).join(", ");
    throw new CampaignError(
      `Territory already claimed by an active campaign: ${summary}. Pause or complete it, remove the overlapping neighborhoods, or run an explicitly declared experiment.`,
      409,
      "TERRITORY_CLAIMED",
    );
  }
  const [updated] = await db.transaction(async (tx) => {
    const [campaignRow] = await tx
      .update(blitzCampaignsTable)
      .set({
        status: "active",
        activatedAt: new Date(),
        settings: { ...(campaign.settings ?? {}), acknowledgedWarningKeys: [...provided].sort() },
        updatedAt: new Date(),
      })
      .where(eq(blitzCampaignsTable.id, campaignId))
      .returning();
    await claimCampaignTerritory(tx, context.workspaceId, campaignId, targetNeighborhoodIds);
    return [campaignRow];
  });
  return updated;
}

export async function releasePilotCampaign(
  context: CampaignContext,
  campaignId: number,
  acknowledgement: PilotReleaseAcknowledgement,
) {
  const campaign = await requireCampaignInContext(campaignId, context);
  if (!campaign.settings?.pilotMode) {
    throw new CampaignError("Only pilot-mode campaigns can use the pilot-release transition", 409, "PILOT_RELEASE_NOT_APPLICABLE");
  }
  if (!isCampaignStatus(campaign.status) || !["draft", "data_review", "ready"].includes(campaign.status)) {
    throw new CampaignError("Pilot release is only available from a protected draft/readiness state", 409, "INVALID_PILOT_RELEASE_TRANSITION");
  }
  if (acknowledgement.kind !== "pilot_release" || acknowledgement.accepted !== true || acknowledgement.reason.trim().length < 10) {
    throw new CampaignError("Pilot release requires an explicit typed acknowledgement and a reason of at least 10 characters", 400, "PILOT_RELEASE_ACK_REQUIRED");
  }
  const preview = await previewCampaign(context, campaignId);
  if (preview.targetingMode === null) {
    throw new CampaignError("Pilot release requires an explicit scored or unscored_neutral targeting mode", 409, "TARGETING_MODE_REQUIRED");
  }
  const releaseTargetingMode = preview.targetingMode;
  if (preview.territorySourceState === "territory_not_loaded") {
    throw new CampaignError("Pilot release requires verified or explicitly synthetic disposable territory", 409, "PILOT_RELEASE_TERRITORY_REQUIRED");
  }
  if (preview.targetingMode === "unscored_neutral" && (!preview.scoresHidden || campaign.settings?.routeOrdering !== "neutral")) {
    throw new CampaignError("Unscored pilot release requires hidden scores and neutral route ordering", 409, "PILOT_RELEASE_TARGETING_GUARD_FAILED");
  }
  if (calendarDateInTimezone(campaign.timezone) > campaign.endDate) {
    throw new CampaignError("Pilot dates are stale; confirm a new owner-approved window before release", 409, "PILOT_RELEASE_DATES_STALE");
  }

  const selectedMembers = await db
    .select({
      teamMembershipId: blitzCampaignMembersTable.teamMembershipId,
      membershipRole: teamMembershipsTable.role,
      membershipStatus: teamMembershipsTable.status,
      membershipTeamId: teamMembershipsTable.teamId,
    })
    .from(blitzCampaignMembersTable)
    .innerJoin(teamMembershipsTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
    .where(and(eq(blitzCampaignMembersTable.blitzCampaignId, campaignId), eq(blitzCampaignMembersTable.participationStatus, "selected")));
  if (selectedMembers.length === 0) throw new CampaignError("Pilot release requires at least one selected manager", 409, "PILOT_RELEASE_MANAGERS_REQUIRED");
  if (selectedMembers.some((member) => member.membershipTeamId !== context.teamId || member.membershipStatus !== "active" || member.membershipRole === "rep")) {
    throw new CampaignError("Pilot release rejects representatives, paused/deactivated members, and cross-team memberships", 409, "PILOT_RELEASE_MEMBER_GUARD_FAILED");
  }
  if (!selectedMembers.some((member) => member.teamMembershipId === context.teamMembershipId)) {
    throw new CampaignError("The releasing manager must be selected on the campaign", 403, "PILOT_RELEASE_ACTOR_NOT_SELECTED");
  }

  const reason = acknowledgement.reason.trim().slice(0, 1000);
  const [updated] = await db.transaction(async (tx) => {
    const [nextCampaign] = await tx
      .update(blitzCampaignsTable)
      .set({
        status: "ready",
        settings: {
          ...(campaign.settings ?? {}),
          pilotRelease: {
            transition: "draft_to_ready",
            actorUserId: context.userId,
            actorTeamMembershipId: context.teamMembershipId,
            reason,
            targetingMode: preview.targetingMode,
            territorySourceState: preview.territorySourceState,
            releasedAt: new Date().toISOString(),
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(blitzCampaignsTable.id, campaignId))
      .returning();
    await tx.insert(blitzCampaignReleaseEventsTable).values({
      blitzCampaignId: campaignId,
      actorUserId: context.userId,
      actorTeamMembershipId: context.teamMembershipId,
      transition: "draft_to_ready",
      reason,
      acknowledgement: { kind: "pilot_release", accepted: true, targetingMode: releaseTargetingMode },
    });
    return [nextCampaign];
  });
  return updated;
}

export async function transitionCampaignStatus(context: CampaignContext, campaignId: number, targetStatus: "paused" | "completed") {
  const campaign = await requireCampaignInContext(campaignId, context);
  if (targetStatus === "paused" && campaign.status !== "active") {
    throw new CampaignError("Only active campaigns can be paused", 409, "INVALID_CAMPAIGN_TRANSITION");
  }
  if (targetStatus === "completed" && !["active", "paused"].includes(campaign.status)) {
    throw new CampaignError("Only active or paused campaigns can be completed", 409, "INVALID_CAMPAIGN_TRANSITION");
  }
  const [updated] = await db
    .update(blitzCampaignsTable)
    .set({
      status: targetStatus,
      completedAt: targetStatus === "completed" ? new Date() : campaign.completedAt,
      updatedAt: new Date(),
    })
    .where(eq(blitzCampaignsTable.id, campaignId))
    .returning();
  // Release the campaign's live territory claims so another campaign may
  // claim the same neighborhoods. The claim rows remain as attribution
  // history — released, never deleted.
  await releaseCampaignTerritory(campaignId, targetStatus === "paused" ? "paused" : "completed");
  return updated;
}

export async function listCampaigns(context: CampaignContext, options?: { activeOnly?: boolean; repVisibleOnly?: boolean }) {
  const campaigns = await db
    .select()
    .from(blitzCampaignsTable)
    .where(and(
      eq(blitzCampaignsTable.workspaceId, context.workspaceId),
      eq(blitzCampaignsTable.teamId, context.teamId),
      options?.activeOnly ? eq(blitzCampaignsTable.status, "active") : undefined,
    ))
    .orderBy(desc(blitzCampaignsTable.createdAt));
  const normalizedCampaigns = campaigns.map((campaign) => ({
    ...campaign,
    settings: normalizedCampaignSettings(campaign.settings),
  }));
  if (!options?.repVisibleOnly) return normalizedCampaigns;
  const memberships = await db.select({ campaignId: blitzCampaignMembersTable.blitzCampaignId })
    .from(blitzCampaignMembersTable)
    .where(and(eq(blitzCampaignMembersTable.teamMembershipId, context.teamMembershipId), eq(blitzCampaignMembersTable.participationStatus, "selected")));
  const allowed = new Set(memberships.map((membership) => membership.campaignId));
  return normalizedCampaigns.filter((campaign) => allowed.has(campaign.id));
}

export async function getCampaignDetail(context: CampaignContext, campaignId: number) {
  await requireCampaignInContext(campaignId, context);
  return campaignShape(campaignId);
}

// ---------------------------------------------------------------------------
// Claim read models (map conflict shading + analytics provenance)
// ---------------------------------------------------------------------------

export type TerritoryClaimView = {
  id: number;
  campaignId: number;
  campaignName: string;
  campaignStatus: string;
  neighborhoodId: number;
  claimType: string;
  experimentLabel: string | null;
  claimedAt: Date;
  releasedAt: Date | null;
  releaseReason: string | null;
};

/** Claim timeline for one campaign (live + released history). */
export async function listCampaignClaims(context: CampaignContext, campaignId: number): Promise<TerritoryClaimView[]> {
  await requireCampaignInContext(campaignId, context);
  return claimsQuery().where(
    and(
      eq(campaignTerritoryClaimsTable.workspaceId, context.workspaceId),
      eq(campaignTerritoryClaimsTable.campaignId, campaignId),
    ),
  );
}

/** Claim timeline for one neighborhood across the workspace. */
export async function listNeighborhoodClaims(context: CampaignContext, neighborhoodId: number): Promise<TerritoryClaimView[]> {
  return claimsQuery().where(
    and(
      eq(campaignTerritoryClaimsTable.workspaceId, context.workspaceId),
      eq(campaignTerritoryClaimsTable.neighborhoodId, neighborhoodId),
    ),
  );
}

function claimsQuery() {
  return db
    .select({
      id: campaignTerritoryClaimsTable.id,
      campaignId: campaignTerritoryClaimsTable.campaignId,
      campaignName: blitzCampaignsTable.name,
      campaignStatus: blitzCampaignsTable.status,
      neighborhoodId: campaignTerritoryClaimsTable.neighborhoodId,
      claimType: campaignTerritoryClaimsTable.claimType,
      experimentLabel: campaignTerritoryClaimsTable.experimentLabel,
      claimedAt: campaignTerritoryClaimsTable.claimedAt,
      releasedAt: campaignTerritoryClaimsTable.releasedAt,
      releaseReason: campaignTerritoryClaimsTable.releaseReason,
    })
    .from(campaignTerritoryClaimsTable)
    .innerJoin(blitzCampaignsTable, eq(blitzCampaignsTable.id, campaignTerritoryClaimsTable.campaignId))
    .orderBy(desc(campaignTerritoryClaimsTable.claimedAt));
}
import { standingCampaign } from "./connected-staging";
