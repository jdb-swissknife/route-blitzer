import { and, asc, desc, eq, gte, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import {
  blitzCampaignMembersTable,
  blitzCampaignTargetsTable,
  blitzCampaignsTable,
  db,
  homeVisitsTable,
  neighborhoodsTable,
  routePlanNeighborhoodsTable,
  routePlansTable,
  teamMembershipsTable,
  usersTable,
} from "@workspace/db";
import { parseEstimatedKnocksFromScoreBreakdown } from "./zones";
import { CampaignError, type CampaignContext } from "./blitz-campaigns";

const GENERATION_TARGET_STATUSES = ["eligible", "selected"] as const;
const ACTIVE_ROUTE_STATUSES = ["planned", "active"] as const;
const ROUTE_STATUSES = ["planned", "active", "completed"] as const;
const DEFAULT_MAX_STOPS = 6;
const MAX_ALLOWED_STOPS = 100;
const RECENT_KNOCK_DAYS = 14;
const OSRM_BASE = "http://router.project-osrm.org/route/v1/driving";

export type RouteCandidate = {
  id: number;
  targetId: number;
  name: string;
  latitude: number;
  longitude: number;
  combinedScore: number | null;
  scoreTier: string | null;
  scoreBreakdown: string | null;
};

export type DriveEstimate = { minutes: number; miles: number };
export type DriveEstimator = (from: RouteCandidate | { latitude: number; longitude: number }, to: RouteCandidate) => Promise<DriveEstimate>;

export type CampaignRouteGenerationInput = {
  teamMembershipId: number;
  routeDate: string;
  maxStops?: number;
  startLat?: number;
  startLng?: number;
};

export class CampaignRouteError extends CampaignError {
  constructor(message: string, statusCode = 400, code = "CAMPAIGN_ROUTE_VALIDATION_FAILED") {
    super(message, statusCode, code);
  }
}

function dateOnly(value: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new CampaignRouteError(`${field} must use YYYY-MM-DD`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new CampaignRouteError(`${field} is not a valid calendar date`);
  }
  return value;
}

function finiteCoordinate(value: number | undefined, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isFinite(value) || value < -180 || value > 180) {
    throw new CampaignRouteError(`${field} must be a finite coordinate`);
  }
  return value;
}

function normalizeInput(input: CampaignRouteGenerationInput): Required<Pick<CampaignRouteGenerationInput, "routeDate" | "maxStops">> & CampaignRouteGenerationInput {
  if (!Number.isInteger(input.teamMembershipId) || input.teamMembershipId <= 0) {
    throw new CampaignRouteError("teamMembershipId must be a positive integer");
  }
  const routeDate = dateOnly(input.routeDate, "routeDate");
  const maxStops = input.maxStops ?? DEFAULT_MAX_STOPS;
  if (!Number.isInteger(maxStops) || maxStops < 1 || maxStops > MAX_ALLOWED_STOPS) {
    throw new CampaignRouteError(`maxStops must be a whole number from 1 to ${MAX_ALLOWED_STOPS}`);
  }
  const startLat = finiteCoordinate(input.startLat, "startLat");
  const startLng = finiteCoordinate(input.startLng, "startLng");
  if ((startLat === undefined) !== (startLng === undefined)) {
    throw new CampaignRouteError("startLat and startLng must be provided together");
  }
  if (startLat !== undefined && (startLat < -90 || startLat > 90)) {
    throw new CampaignRouteError("startLat must be between -90 and 90");
  }
  return { ...input, routeDate, maxStops, startLat, startLng };
}

export function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const earthRadiusMiles = 3959;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return earthRadiusMiles * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function candidateTieBreak(a: RouteCandidate, b: RouteCandidate, scoreDriven = true): number {
  return (scoreDriven ? (b.combinedScore ?? -1) - (a.combinedScore ?? -1) : 0)
    || a.name.localeCompare(b.name)
    || a.id - b.id;
}

export function orderCampaignCandidates(
  candidates: RouteCandidate[],
  start?: { latitude: number; longitude: number },
  scoreDriven = true,
): RouteCandidate[] {
  const pool = [...candidates].sort((a, b) => candidateTieBreak(a, b, scoreDriven));
  if (pool.length <= 1) return pool;
  const ordered: RouteCandidate[] = [];
  if (start) {
    let bestIndex = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < pool.length; index += 1) {
      const candidate = pool[index]!;
      const distance = haversineMiles(start.latitude, start.longitude, candidate.latitude, candidate.longitude);
      if (distance < bestDistance || (distance === bestDistance && candidateTieBreak(candidate, pool[bestIndex]!, scoreDriven) < 0)) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    ordered.push(pool.splice(bestIndex, 1)[0]!);
  } else {
    ordered.push(pool.shift()!);
  }
  while (pool.length > 0) {
    const previous = ordered[ordered.length - 1]!;
    let bestIndex = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < pool.length; index += 1) {
      const candidate = pool[index]!;
      const distance = haversineMiles(previous.latitude, previous.longitude, candidate.latitude, candidate.longitude);
      if (distance < bestDistance || (distance === bestDistance && candidateTieBreak(candidate, pool[bestIndex]!, scoreDriven) < 0)) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    ordered.push(pool.splice(bestIndex, 1)[0]!);
  }
  return ordered;
}

export const deterministicDriveEstimator: DriveEstimator = async (from, to) => {
  const miles = haversineMiles(from.latitude, from.longitude, to.latitude, to.longitude);
  return { minutes: Math.max(1, Math.round((miles / 30) * 60)), miles: Number(miles.toFixed(1)) };
};

export function createDriveEstimator(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): DriveEstimator {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 8000;
  const cache = new Map<string, DriveEstimate>();
  return async (from, to) => {
    const key = `${from.longitude.toFixed(5)},${from.latitude.toFixed(5)};${to.longitude.toFixed(5)},${to.latitude.toFixed(5)}`;
    const cached = cache.get(key);
    if (cached) return cached;
    try {
      const url = `${OSRM_BASE}/${from.longitude.toFixed(6)},${from.latitude.toFixed(6)};${to.longitude.toFixed(6)},${to.latitude.toFixed(6)}?overview=false`;
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`OSRM HTTP ${response.status}`);
      const data = await response.json() as { routes?: Array<{ duration: number; distance: number }> };
      if (!data.routes?.[0]) throw new Error("No OSRM route");
      const estimate = {
        minutes: Math.max(1, Math.round(data.routes[0].duration / 60)),
        miles: Number((data.routes[0].distance / 1609.34).toFixed(1)),
      };
      cache.set(key, estimate);
      return estimate;
    } catch {
      const estimate = await deterministicDriveEstimator(from, to);
      cache.set(key, estimate);
      return estimate;
    }
  };
}

function defaultDriveEstimator(): DriveEstimator {
  return process.env.NODE_ENV === "test" ? deterministicDriveEstimator : createDriveEstimator();
}

async function requireCampaignForRoute(context: CampaignContext, campaignId: number) {
  const [campaign] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(and(
      eq(blitzCampaignsTable.id, campaignId),
      eq(blitzCampaignsTable.workspaceId, context.workspaceId),
      eq(blitzCampaignsTable.teamId, context.teamId),
    ))
    .limit(1);
  if (!campaign) throw new CampaignRouteError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  return campaign;
}

async function requireCampaignRouteReader(context: CampaignContext, campaignId: number) {
  const campaign = await requireCampaignForRoute(context, campaignId);
  if (context.teamMembershipRole !== "rep") return campaign;
  const [member] = await db
    .select({ id: blitzCampaignMembersTable.id })
    .from(blitzCampaignMembersTable)
    .innerJoin(teamMembershipsTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
    .where(and(
      eq(blitzCampaignMembersTable.blitzCampaignId, campaignId),
      eq(blitzCampaignMembersTable.teamMembershipId, context.teamMembershipId),
      eq(blitzCampaignMembersTable.participationStatus, "selected"),
      eq(teamMembershipsTable.teamId, context.teamId),
      inArray(teamMembershipsTable.status, ["active", "paused"]),
    ))
    .limit(1);
  if (!member) throw new CampaignRouteError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  return campaign;
}

async function requireEligibleRep(context: CampaignContext, campaignId: number, teamMembershipId: number) {
  const campaign = await requireCampaignForRoute(context, campaignId);
  if (campaign.status !== "active") {
    throw new CampaignRouteError("Routes can only be generated for active campaigns", 409, "CAMPAIGN_NOT_ROUTEABLE");
  }
  const [member] = await db
    .select({ membershipId: teamMembershipsTable.id, userId: teamMembershipsTable.userId, username: usersTable.username, role: teamMembershipsTable.role })
    .from(teamMembershipsTable)
    .innerJoin(usersTable, eq(teamMembershipsTable.userId, usersTable.id))
    .innerJoin(blitzCampaignMembersTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
    .where(and(
      eq(teamMembershipsTable.id, teamMembershipId),
      eq(teamMembershipsTable.teamId, context.teamId),
      eq(teamMembershipsTable.status, "active"),
      eq(teamMembershipsTable.role, "rep"),
      isNotNull(usersTable.id),
      eq(blitzCampaignMembersTable.blitzCampaignId, campaignId),
      eq(blitzCampaignMembersTable.participationStatus, "selected"),
    ))
    .limit(1);
  if (!member) {
    throw new CampaignRouteError("Selected member must be an active, selected rep on the campaign team", 409, "MEMBER_NOT_ELIGIBLE");
  }
  return { campaign, member };
}

function isUniqueActiveRouteConflict(error: unknown): boolean {
  const candidates = [error, (error as { cause?: unknown })?.cause, ((error as { cause?: { cause?: unknown } })?.cause)?.cause];
  return candidates.some((candidate) => {
    const databaseError = candidate as { code?: string; constraint?: string; message?: string };
    return databaseError.code === "23505"
      && (databaseError.constraint === "route_plans_campaign_member_date_active_uq"
        || /route_plans_campaign_member_date_active_uq/i.test(databaseError.message ?? ""));
  });
}

async function loadRouteStops(routePlanId: number) {
  return db
    .select({
      id: routePlanNeighborhoodsTable.id,
      neighborhoodId: routePlanNeighborhoodsTable.neighborhoodId,
      stopOrder: routePlanNeighborhoodsTable.stopOrder,
      driveTimeFromPrevMin: routePlanNeighborhoodsTable.driveTimeFromPrevMin,
      driveDistFromPrevMiles: routePlanNeighborhoodsTable.driveDistFromPrevMiles,
      targetScore: routePlanNeighborhoodsTable.targetScore,
      targetScoreTier: routePlanNeighborhoodsTable.targetScoreTier,
      estimatedKnocks: routePlanNeighborhoodsTable.estimatedKnocks,
      neighborhood: neighborhoodsTable,
    })
    .from(routePlanNeighborhoodsTable)
    .innerJoin(neighborhoodsTable, eq(routePlanNeighborhoodsTable.neighborhoodId, neighborhoodsTable.id))
    .where(eq(routePlanNeighborhoodsTable.routePlanId, routePlanId))
    .orderBy(asc(routePlanNeighborhoodsTable.stopOrder));
}

async function loadRoutePlan(context: CampaignContext, campaignId: number, routePlanId: number) {
  const filters = [
    eq(routePlansTable.id, routePlanId),
    eq(routePlansTable.blitzCampaignId, campaignId),
    context.teamMembershipRole === "rep" ? eq(routePlansTable.teamMembershipId, context.teamMembershipId) : undefined,
  ];
  const [plan] = await db
    .select({
      id: routePlansTable.id,
      blitzCampaignId: routePlansTable.blitzCampaignId,
      teamMembershipId: routePlansTable.teamMembershipId,
      repUserId: routePlansTable.repUserId,
      repName: routePlansTable.repName,
      routeDate: routePlansTable.routeDate,
      status: routePlansTable.status,
      totalDoors: routePlansTable.totalDoors,
      estimatedTimeMin: routePlansTable.estimatedTimeMin,
      createdAt: routePlansTable.createdAt,
      ownerUserId: usersTable.id,
      ownerUsername: usersTable.username,
      campaignSettings: blitzCampaignsTable.settings,
    })
    .from(routePlansTable)
    .innerJoin(blitzCampaignsTable, eq(routePlansTable.blitzCampaignId, blitzCampaignsTable.id))
    .leftJoin(usersTable, eq(routePlansTable.repUserId, usersTable.id))
    .where(and(...filters))
    .limit(1);
  if (!plan) throw new CampaignRouteError("Route plan not found", 404, "ROUTE_NOT_FOUND");
  const stops = await loadRouteStops(plan.id);
  const scoresHidden = plan.campaignSettings?.hideScores === true;
  const targetingMode = plan.campaignSettings?.targetingMode === "unscored_neutral" || plan.campaignSettings?.targetingMode === "scored"
    ? plan.campaignSettings.targetingMode
    : null;
  const { campaignSettings: _campaignSettings, ...safePlan } = plan;
  return {
    ...safePlan,
    campaignId: plan.blitzCampaignId,
    scoresHidden,
    targetingMode,
    owner: plan.teamMembershipId && plan.repUserId
      ? { teamMembershipId: plan.teamMembershipId, userId: plan.repUserId, name: plan.ownerUsername ?? plan.repName }
      : null,
    stops: scoresHidden
      ? stops.map((stop) => ({
          ...stop,
          targetScore: null,
          targetScoreTier: null,
          neighborhood: { ...stop.neighborhood, knockScore: null, scoreTier: null, scoreBreakdown: null },
        }))
      : stops,
  };
}

export async function listCampaignRoutes(context: CampaignContext, campaignId: number) {
  await requireCampaignRouteReader(context, campaignId);
  const filters = [
    eq(routePlansTable.blitzCampaignId, campaignId),
    context.teamMembershipRole === "rep" ? eq(routePlansTable.teamMembershipId, context.teamMembershipId) : undefined,
  ];
  const plans = await db
    .select({ id: routePlansTable.id })
    .from(routePlansTable)
    .where(and(...filters))
    .orderBy(desc(routePlansTable.routeDate), desc(routePlansTable.createdAt));
  return Promise.all(plans.map((plan) => loadRoutePlan(context, campaignId, plan.id)));
}

export async function getCampaignRoute(context: CampaignContext, campaignId: number, routePlanId: number) {
  await requireCampaignRouteReader(context, campaignId);
  return loadRoutePlan(context, campaignId, routePlanId);
}

export async function generateCampaignRoute(
  context: CampaignContext,
  campaignId: number,
  rawInput: CampaignRouteGenerationInput,
  estimator: DriveEstimator = defaultDriveEstimator(),
) {
  const input = normalizeInput(rawInput);
  const { campaign, member } = await requireEligibleRep(context, campaignId, input.teamMembershipId);
  const scoresHidden = campaign.settings?.hideScores === true;
  if (input.routeDate < campaign.startDate || input.routeDate > campaign.endDate) {
    throw new CampaignRouteError("routeDate must fall within the campaign start and end dates", 409, "ROUTE_DATE_OUT_OF_RANGE");
  }

  let result: { routePlanId: number; created: boolean; empty: false } | { routePlanId: null; created: false; empty: true; warning: string };
  try {
    result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: routePlansTable.id })
        .from(routePlansTable)
        .where(and(
          eq(routePlansTable.blitzCampaignId, campaignId),
          eq(routePlansTable.teamMembershipId, input.teamMembershipId),
          eq(routePlansTable.routeDate, input.routeDate),
          inArray(routePlansTable.status, [...ACTIVE_ROUTE_STATUSES]),
        ))
        .limit(1);
      if (existing) return { routePlanId: existing.id, created: false, empty: false };

      const recentlyKnockedRows = await tx
        .selectDistinct({ id: homeVisitsTable.neighborhoodId })
        .from(homeVisitsTable)
        .where(gte(homeVisitsTable.visitedAt, new Date(Date.now() - RECENT_KNOCK_DAYS * 24 * 60 * 60 * 1000)));
      const recentlyKnocked = recentlyKnockedRows.map((row) => row.id).filter((id): id is number => id !== null);
      const candidates = await tx
        .select({
          id: neighborhoodsTable.id,
          targetId: blitzCampaignTargetsTable.id,
          name: neighborhoodsTable.name,
          latitude: neighborhoodsTable.latitude,
          longitude: neighborhoodsTable.longitude,
          combinedScore: blitzCampaignTargetsTable.combinedScore,
          scoreTier: blitzCampaignTargetsTable.scoreTier,
          scoreBreakdown: neighborhoodsTable.scoreBreakdown,
        })
        .from(blitzCampaignTargetsTable)
        .innerJoin(neighborhoodsTable, eq(blitzCampaignTargetsTable.neighborhoodId, neighborhoodsTable.id))
        .where(and(
          eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId),
          inArray(blitzCampaignTargetsTable.status, [...GENERATION_TARGET_STATUSES]),
          isNotNull(neighborhoodsTable.latitude),
          isNotNull(neighborhoodsTable.longitude),
          recentlyKnocked.length > 0 ? notInArray(neighborhoodsTable.id, recentlyKnocked) : undefined,
        ))
        .orderBy(sql`${blitzCampaignTargetsTable.combinedScore} DESC NULLS LAST`, asc(blitzCampaignTargetsTable.id), asc(neighborhoodsTable.name));
      const uniqueCandidates: RouteCandidate[] = [...new Map(candidates.map((candidate) => [candidate.id, candidate])).values()].map((candidate) => ({
        ...candidate,
        latitude: candidate.latitude!,
        longitude: candidate.longitude!,
      }));
      const candidatePool = scoresHidden ? uniqueCandidates : uniqueCandidates.slice(0, input.maxStops);
      const selected = orderCampaignCandidates(
        candidatePool,
        input.startLat === undefined ? undefined : { latitude: input.startLat, longitude: input.startLng! },
        !scoresHidden,
      ).slice(0, input.maxStops);
      if (selected.length === 0) {
        return {
          routePlanId: null,
          created: false,
          empty: true,
          warning: "No eligible built campaign targets are available for this route date.",
        };
      }

      const driveEstimates: DriveEstimate[] = [];
      for (let index = 1; index < selected.length; index += 1) {
        driveEstimates.push(await estimator(selected[index - 1]!, selected[index]!));
      }
      const estimatedTimeMin = driveEstimates.reduce((sum, estimate) => sum + estimate.minutes, 0);
      const totalDoors = selected.reduce((sum, candidate) => sum + parseEstimatedKnocksFromScoreBreakdown(candidate.scoreBreakdown), 0);
      const [plan] = await tx
        .insert(routePlansTable)
        .values({
          blitzCampaignId: campaignId,
          teamMembershipId: member.membershipId,
          repUserId: member.userId,
          repName: member.username,
          routeDate: input.routeDate,
          status: "planned",
          totalDoors,
          estimatedTimeMin,
        })
        .returning({ id: routePlansTable.id });
      if (!plan) throw new CampaignRouteError("Route plan could not be created", 500, "ROUTE_CREATE_FAILED");

      await tx.insert(routePlanNeighborhoodsTable).values(selected.map((candidate, index) => ({
        routePlanId: plan.id,
        neighborhoodId: candidate.id,
        blitzCampaignTargetId: candidate.targetId,
        stopOrder: index,
        driveTimeFromPrevMin: index === 0 ? null : driveEstimates[index - 1]!.minutes,
        driveDistFromPrevMiles: index === 0 ? null : driveEstimates[index - 1]!.miles,
        targetScore: scoresHidden ? null : candidate.combinedScore,
        targetScoreTier: scoresHidden ? null : candidate.scoreTier,
        estimatedKnocks: parseEstimatedKnocksFromScoreBreakdown(candidate.scoreBreakdown),
      })));
      return { routePlanId: plan.id, created: true, empty: false };
    });
  } catch (error) {
    if (!isUniqueActiveRouteConflict(error)) throw error;
    const [existing] = await db
      .select({ id: routePlansTable.id })
      .from(routePlansTable)
      .where(and(
        eq(routePlansTable.blitzCampaignId, campaignId),
        eq(routePlansTable.teamMembershipId, input.teamMembershipId),
        eq(routePlansTable.routeDate, input.routeDate),
        inArray(routePlansTable.status, [...ACTIVE_ROUTE_STATUSES]),
      ))
      .limit(1);
    if (!existing) throw error;
    result = { routePlanId: existing.id, created: false, empty: false };
  }

  if (result.empty) {
    return {
      campaignId,
      routePlanId: null,
      teamMembershipId: input.teamMembershipId,
      routeDate: input.routeDate,
      stopCount: 0,
      readiness: "targets_required",
      warning: result.warning,
      idempotent: false,
      route: null,
    };
  }
  const route = await getCampaignRoute(context, campaignId, result.routePlanId);
  return {
    campaignId,
    routePlanId: result.routePlanId,
    teamMembershipId: input.teamMembershipId,
    routeDate: input.routeDate,
    stopCount: route.stops.length,
    readiness: "ready",
    idempotent: !result.created,
    route,
  };
}

export async function updateCampaignRouteStatus(context: CampaignContext, campaignId: number, routePlanId: number, status: string) {
  if (!(ROUTE_STATUSES as readonly string[]).includes(status)) {
    throw new CampaignRouteError("status must be planned, active, or completed");
  }
  await requireCampaignForRoute(context, campaignId);
  const [route] = await db
    .select({ id: routePlansTable.id, status: routePlansTable.status })
    .from(routePlansTable)
    .where(and(eq(routePlansTable.id, routePlanId), eq(routePlansTable.blitzCampaignId, campaignId)))
    .limit(1);
  if (!route) throw new CampaignRouteError("Route plan not found", 404, "ROUTE_NOT_FOUND");
  if (route.status !== status) {
    const valid = (route.status === "planned" && status === "active") || (route.status === "active" && status === "completed");
    if (!valid) throw new CampaignRouteError(`Cannot change route status from ${route.status} to ${status}`, 409, "INVALID_ROUTE_TRANSITION");
    await db.update(routePlansTable).set({ status }).where(eq(routePlansTable.id, routePlanId));
  }
  return getCampaignRoute(context, campaignId, routePlanId);
}
