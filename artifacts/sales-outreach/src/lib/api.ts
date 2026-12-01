const API_BASE = "/api";

export async function fetchAPI<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options?.headers) {
    if (options.headers instanceof Headers) {
      options.headers.forEach((v, k) => {
        headers[k] = v;
      });
    } else if (Array.isArray(options.headers)) {
      for (const [k, v] of options.headers) {
        headers[k] = v;
      }
    } else {
      Object.assign(headers, options.headers);
    }
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });
  if (!res.ok) {
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const json = await res
        .json()
        .catch(() => null as { error?: string } | null);
      const message =
        json?.error || JSON.stringify(json) || `Request failed (${res.status})`;
      throw new Error(`${res.status}: ${message}`);
    }
    const text = await res.text().catch(() => "Unknown error");
    throw new Error(`${res.status}: ${text}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// Rep name flows from the local auth session (chosen at sign-in) via the
// session cookie, which the API middleware attaches to req.userId/repName.

// Types
export interface Neighborhood {
  id: number;
  name: string;
  city: string;
  zip: string;
  county: string | null;
  startAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  knockScore: number;
  scoreTier: string;
  yearBuiltAvg: number | null;
  isGas: boolean | null;
  ownerOccupancyPct: number | null;
  medianIncome: number | null;
  medianHomeValue: number | null;
  longOwnershipPct: number | null;
  roofScore: number | null;
  englishSpeakingPct: number | null;
  scoreBreakdown: string | null;
  lastKnockedAt: string | null;
  doorsKnocked: number;
  notes: string | null;
  parcelContext?: CampaignParcelContext[];
}

export interface CampaignParcelContext {
  id: number;
  parcelId: string;
  propertyType: string | null;
  landUseCode: number | null;
  situsAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  boundary: number[][][];
  isQualified: number;
  sourceLabel: string;
}

export interface NeighborhoodAssignee {
  assignmentId: number;
  userId: number;
  name: string;
  assignmentType: "primary" | "shared";
}

export interface NeighborhoodAccessRequest {
  requestId: number;
  requestedByUserId: number;
  requestedByName: string;
  requestedAt: string;
  note: string | null;
}

export interface NeighborhoodAssignmentSummary {
  primaryRep: NeighborhoodAssignee | null;
  sharedReps: NeighborhoodAssignee[];
  pendingRequests: NeighborhoodAccessRequest[];
  currentUserCanLogDoors: boolean;
  currentUserIsAssigned: boolean;
  currentUserHasPendingRequest: boolean;
}

export interface TerritoryCoverage {
  totalHomes: number;
  visitedHomes: number;
  remainingHomes: number;
  coveragePct: number;
  suggestedStatus:
    | "not_started"
    | "active"
    | "paused"
    | "completed"
    | "needs_revisit";
  overrideStatus:
    | "not_started"
    | "active"
    | "paused"
    | "completed"
    | "needs_revisit"
    | null;
  effectiveStatus:
    | "not_started"
    | "active"
    | "paused"
    | "completed"
    | "needs_revisit";
  overrideUpdatedAt: string | null;
  overrideUpdatedByName: string | null;
  lastVisitAt: string | null;
}

export interface TerritoryRepSummary {
  userId: number;
  name: string;
  initials: string | null;
}

export interface ManagerTerritoryNeighborhood {
  id: number;
  name: string;
  city: string;
  zip: string;
  county: string | null;
  latitude: number | null;
  longitude: number | null;
  knockScore: number | null;
  scoreTier: string;
  doorsKnocked: number;
  lastKnockedAt: string | null;
  ownerRep: TerritoryRepSummary | null;
  approvedReps: TerritoryRepSummary[];
  pendingRequestCount: number;
  coverage: TerritoryCoverage;
}

export interface ManagerZoneNeighborhood {
  id: number;
  name: string;
  zip: string;
  latitude: number | null;
  longitude: number | null;
  scoreTier: string;
  knockScore: number | null;
  estimatedKnocks: number;
  hull: number[][] | null; // [lng, lat][] parcel-level polygon ring
}

export interface ManagerZone {
  id: number;
  name: string;
  color: string;
  planningScopeKey: string;
  status: string;
  sortOrder: number;
  ownerRep: TerritoryRepSummary | null;
  neighborhoodCount: number;
  estimatedKnocks: number;
  neighborhoods: ManagerZoneNeighborhood[];
  hullPolygon: number[][] | null;
  /** Drawn boundary ring [lng, lat][] (unclosed); null when not drawn. */
  boundary: number[][] | null;
  /** Campaign this zone belongs to; null for legacy (pre-campaign) zones. */
  blitzCampaignId?: number | null;
}

/** S67: campaign zone with home-sliced membership (zone_homes). */
export interface CampaignZone extends ManagerZone {
  blitzCampaignId: number;
  /** Active zone_homes count — operational door count when sliced. */
  homeCount: number;
}

/** S68: rep zone tint payload — owned zones + sliced home coords + unsliced coords. */
export interface RepZoneTintZone {
  zoneId: number;
  name: string;
  color: string;
  /** Drawn boundary ring [lng, lat][] (unclosed); null when not drawn. */
  boundary: number[][] | null;
  /** Owned home coordinates [lng, lat][], index-aligned with homeIds. */
  points: number[][];
  /** Home ids index-aligned with points — joins onto /api/homes rows. */
  homeIds: number[];
}

export interface RepZoneTint {
  campaignId: number;
  territoryVisibilityMode: TerritoryVisibilityMode;
  zones: RepZoneTintZone[];
  /** Zone ids with at least one active sliced home owned by the rep. */
  slicedZoneIds: number[];
  /** Un-sliced homes in the rep's assigned neighborhoods, [lng, lat][]. */
  unslicedPoints: number[][];
}

export interface CampaignBoundaryPreview {
  homesInRing: number;
  homesWithCoordinates: number;
  totalCampaignHomes: number;
  overlap: {
    homeCount: number;
    zones: Array<{ zoneId: number; zoneName: string; homeCount: number }>;
  };
}

export interface RouteStop {
  stopOrder: number;
  driveTimeFromPrevMin: number | null;
  driveDistFromPrevMiles: number | null;
  neighborhood: Omit<Neighborhood, "knockScore" | "scoreTier"> & {
    knockScore: number | null;
    scoreTier: string | null;
  };
}

export interface RoutePlan {
  id: number;
  repName: string;
  routeDate: string;
  status: string;
  scoresHidden?: boolean;
  stops: RouteStop[];
}

export interface HomeVisit {
  id: number;
  neighborhoodId: number;
  homeId: number | null;
  appointmentId?: number | null;
  blitzCampaignId?: number | null;
  clientRequestId?: string | null;
  idempotent?: boolean;
  neighborhoodName?: string;
  repName: string | null;
  streetAddress: string | null;
  visitedAt: string;
  outcome: string;
  contactName: string | null;
  contactNameRestricted?: boolean;
  noAdvertisingMail?: boolean;
  contactPhone: string | null;
  /** Private individual visit detail; absent from bulk/shared field history. */
  contactEmail?: string | null;
  hvacAge: string | null;
  hvacBrand: string | null;
  hvacCondition: string | null;
  roofCondition: string | null;
  hasGas: boolean | null;
  heareEligible: string | null;
  financingStatus: string | null;
  productContext: string | null;
  solarDisposition: string | null;
  doorContactObservation: string | null;
  solarPitchStatus: string | null;
  homeownerStatus: string | null;
  hoaStatus: string | null;
  financingReadiness: string | null;
  shadeConcern: string | null;
  propertyType: string | null;
  nextActionDate: string | null;
  notes: string | null;
  noteCount?: number;
  productInterestCount?: number;
}

export interface HomeTask {
  id: number;
  homeId: number;
  sourceVisitId?: number | null;
  repName?: string | null;
  taskType: string;
  status: string;
  title: string;
  details: string | null;
  dueAt: string | null;
  createdAt: string;
}

export interface HomeRecord {
  id: number;
  neighborhoodId: number;
  blitzCampaignId?: number | null;
  displayAddress: string;
  fullAddress: string;
  normalizedAddress: string;
  currentStatus: string;
  derivedStatus?: string;
  statusOverride?: string | null;
  statusOverrideAt?: string | null;
  statusOverrideByUserId?: number | null;
  statusOverrideReason?: string | null;
  currentStatusUpdatedAt: string;
  lastVisitedAt: string | null;
  lastOutcome: string | null;
  bookedForAt: string | null;
  lastRepName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  heareEligible: string | null;
  hasGas: boolean | null;
  hvacAge: string | null;
  productContext: string | null;
  solarDisposition: string | null;
  doorContactObservation: string | null;
  solarPitchStatus: string | null;
  homeownerStatus: string | null;
  hoaStatus: string | null;
  financingReadiness: string | null;
  shadeConcern: string | null;
  propertyType: string | null;
  latitude: number | null;
  longitude: number | null;
  parcelId: string | null;
  parcelIdentity?: string | null;
  parcelBoundary: number[][][] | null;
  buildingBoundary: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  } | null;
  buildingSourceLabel: string | null;
  buildingSourceVersion: string | null;
  buildingMatchMethod: string | null;
  buildingMatchDistanceMeters: number | null;
  buildingMatchConfidence: number | null;
  buildingMatchStatus: "matched" | "unmatched" | "ambiguous" | string | null;
  notesSummary: string | null;
  neighborhoodName: string;
  openTask: HomeTask | null;
  openTaskCount: number;
}

export interface HomeDetail extends Omit<
  HomeRecord,
  "openTask" | "openTaskCount"
> {
  tasks: HomeTask[];
  visits: HomeVisit[];
}

export interface VisitNote {
  id: number;
  homeVisitId: number;
  type: string;
  content: string | null;
  audioUrl: string | null;
  durationSeconds: number | null;
  createdAt: string;
}

export interface VisitMedia {
  id: number;
  homeVisitId: number;
  type: string;
  url: string;
  filename: string;
  caption: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  transcript: string | null;
  transcriptionStatus: "none" | "processing" | "done" | "error" | string;
  transcriptionError: string | null;
  aiStructured: {
    summary?: string;
    score?: number | null;
    strengths?: string[];
    improvements?: string[];
    objections?: string[];
    nextStep?: string;
    keyInsight?: string;
    closerHandoff?: string;
    escalation?: string;
  } | null;
  createdAt: string;
}

export interface VisitDetail extends Omit<HomeVisit, "notes"> {
  notes: VisitNote[];
  media: VisitMedia[];
  productInterests: VisitProductInterest[];
}

export interface VisitProductInterest {
  id: number;
  homeVisitId: number;
  productId: number;
  productCode: string;
  productName: string;
  interestLevel: "high" | "medium" | "low" | "unknown" | null;
  result: "interested" | "not_interested" | "callback" | "booked" | null;
  createdAt: string;
  updatedAt: string;
}

export interface VisitProductInterestInput {
  productId: number;
  interestLevel?: "high" | "medium" | "low" | "unknown" | null;
  result?: "interested" | "not_interested" | "callback" | "booked" | null;
}

export interface KnowledgeCaptureRecord {
  id: number;
  originType: string;
  sourceMediaId: number | null;
  sourceVisitId: number | null;
  recordingDate: string;
  sourceKind: string;
  privacyState: string;
  privacyFindings: Record<string, boolean> | null;
  consentState: string | null;
  targetCorpus: string | null;
  originalFilename: string | null;
  rawTranscript?: string | null;
  cleanedTranscript: string | null;
  sanitizedTranscript: string | null;
  structuredDraft: Record<string, unknown> | null;
  editedDraft: Record<string, unknown> | null;
  transcriptionStatus: string;
  analysisStatus: string;
  approvalState: string;
  reviewerUserId: number | null;
  reviewerNotes: string | null;
  revision: number;
  analysisModel: string | null;
  transferStatus: string;
  lastError: string | null;
  sourceState: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeCaptureDraftPatch {
  sourceKind?: string;
  consentState?: string | null;
  privacyState?: string;
  sanitizedTranscript?: string | null;
  editedDraft?: Record<string, unknown> | null;
  targetCorpus?: string | null;
  reviewerNotes?: string | null;
}

export interface KnowledgeCaptureUpload {
  base64: string;
  filename: string;
  mimeType: string;
  recordingDate?: string;
  sourceKind?: string;
  consentState?: string;
  targetCorpus?: string;
}

export interface KnowledgeCaptureSubmitResult extends KnowledgeCaptureRecord {
  transferStatus: string;
}

// --- Manager summary types ---
export interface ManagerOverview {
  totalVisits: number;
  bookedCount: number;
  callbackCount: number;
  notHomeCount: number;
  notInterestedCount: number;
  conversionRate: number;
  contactRate: number;
  distinctHomes: number;
  distinctNeighborhoods: number;
  openTaskCount: number;
  overdueTaskCount: number;
  upcomingAppointmentCount: number;
  /** Sum of deal_value_cents across closed-won appointments (scoped). */
  revenueCents: number;
  /** Count of closed-won appointments (scoped). */
  closedWonCount: number;
}

export interface ManagerRepStat {
  repName: string;
  visits: number;
  booked: number;
  callbacks: number;
  conversion: number;
  distinctHomes: number;
}

export interface ManagerNeighborhoodStat {
  neighborhoodId: number;
  name: string;
  zip: string;
  knockScore: number;
  scoreTier: string;
  doorsKnocked: number;
  visits: number;
  booked: number;
  callbacks: number;
  conversion: number;
  lastVisit: string | null;
}

export interface ManagerAppointment {
  id: number;
  displayAddress: string;
  neighborhoodName: string;
  neighborhoodId: number;
  bookedForAt: string;
  contactName: string | null;
  contactPhone: string | null;
  lastRepName: string | null;
}

export interface ManagerTask {
  id: number;
  homeId: number;
  taskType: string;
  title: string;
  dueAt: string | null;
  createdAt: string;
  displayAddress: string;
  neighborhoodName: string;
}

export interface ManagerSummary {
  overview: ManagerOverview;
  byRep: ManagerRepStat[];
  byNeighborhood: ManagerNeighborhoodStat[];
  upcomingAppointments: ManagerAppointment[];
  openTasks: ManagerTask[];
  overdueTasks: ManagerTask[];
}

// --- Invite types ---
export interface InviteInfo {
  firstName: string;
  lastName: string;
  role: "manager" | "rep";
  expiresAt: string;
}

// --- Team management types ---
export interface TeamUser {
  id: number;
  username: string;
  firstName: string | null;
  lastName: string | null;
  role: "manager" | "rep";
  mustReset: boolean;
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
}

export interface PendingInvite {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  role: "manager" | "rep";
  shortCode: string;
  expiresAt: string;
}

export interface TeamData {
  users: TeamUser[];
  pendingInvites: PendingInvite[];
}

// --- Canonical roster and Blitz Campaign types ---
export type TeamMembershipStatus = "active" | "paused" | "deactivated";
export type TeamMembershipRole = "leader" | "manager" | "rep";

export interface CurrentTeam {
  id: number;
  workspaceId: number;
  name: string;
  slug: string;
  leaderUserId: number | null;
  status: string;
}

export interface CurrentTeamResponse {
  team: CurrentTeam;
  campaignDefaults?: { solarFirst: boolean };
  membership: {
    id: number;
    role: TeamMembershipRole;
    status: TeamMembershipStatus;
  };
}

export interface CanonicalTeamMember {
  id: number;
  teamId: number;
  userId: number;
  role: TeamMembershipRole;
  status: TeamMembershipStatus;
  hiredAt: string | null;
  statusChangedAt: string | null;
  pausedAt: string | null;
  deactivatedAt: string | null;
  statusReason: string | null;
  username: string;
  firstName: string | null;
  lastName: string | null;
  lastLoginAt: string | null;
}

export interface TeamMemberStatusEvent {
  id: number;
  fromStatus: TeamMembershipStatus | null;
  toStatus: TeamMembershipStatus;
  reason: string | null;
  changedByUserId: number | null;
  changedAt: string;
}

export interface TeamMemberUpdateResponse {
  member: CanonicalTeamMember;
  statusEvents: TeamMemberStatusEvent[];
}

export type CampaignStatus =
  | "draft"
  | "data_review"
  | "ready"
  | "active"
  | "paused"
  | "completed"
  | "archived";
export type CampaignProductRole = "targeting" | "offer_only";
export type CampaignTargetingMode = "scored" | "unscored_neutral";

export interface CampaignProductCatalogItem {
  id: number;
  code: "hvac" | "solar" | "battery";
  name: string;
  category: string;
  status: string;
  metadata: Record<string, unknown> | null;
}

export interface CampaignRegion {
  id: number;
  blitzCampaignId: number;
  regionType: "zip";
  regionValue: string;
  stateCode: string | null;
  countryCode: string | null;
  createdAt: string;
}

export interface CampaignProduct {
  id: number;
  productId: number;
  code: "hvac" | "solar" | "battery";
  name: string;
  role: CampaignProductRole;
  weight: number;
  scoreProfileKey: string | null;
}

export interface CampaignMember {
  id: number;
  teamMembershipId: number;
  campaignRole: "manager" | "rep";
  participationStatus: "selected" | "paused" | "removed";
  userId: number;
  membershipRole: TeamMembershipRole;
  membershipStatus: TeamMembershipStatus;
}

export interface BlitzCampaign {
  id: number;
  workspaceId: number;
  teamId: number;
  marketSlug: string;
  name: string;
  slug: string;
  objective: string | null;
  status: CampaignStatus;
  timezone: string;
  startDate: string;
  endDate: string;
  targetDoorsPerRepDay: number | null;
  settings: Record<string, unknown> | null;
  createdByUserId: number | null;
  activatedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TerritoryVisibilityMode = "shared_pool" | "exclusive_zones";

export interface CampaignTerritoryImpact {
  totalHomes: number;
  zonedHomes: number;
  unzonedHomes: number;
  ownerlessZones: number;
  ownerlessZoneHomes: number;
}

export interface CampaignTerritoryMode {
  campaign: {
    id: number;
    workspaceId: number;
    teamId: number;
    status: CampaignStatus;
    territoryVisibilityMode: TerritoryVisibilityMode;
  };
  territoryVisibilityMode: TerritoryVisibilityMode;
  impact: CampaignTerritoryImpact;
}

export interface BlitzCampaignDetail {
  campaign: BlitzCampaign;
  regions: CampaignRegion[];
  products: CampaignProduct[];
  members: CampaignMember[];
}

export interface CampaignWritePayload {
  name: string;
  objective: string | null;
  startDate: string;
  endDate: string;
  timezone: string;
  regions: Array<{
    type: "zip";
    value: string;
    stateCode?: string | null;
    countryCode?: string | null;
  }>;
  products: Array<{
    code: "hvac" | "solar" | "battery";
    role: CampaignProductRole;
    weight: number;
  }>;
  teamMembershipIds: number[];
  targetDoorsPerRepDay: number | null;
  qualificationProfile?: "all_residential" | "detached_residential";
  marketCity?: string | null;
  marketStateCode?: string | null;
  pilotMode?: boolean;
  targetingMode?: CampaignTargetingMode;
}

export interface CampaignProductReadiness {
  productCode: string;
  profileKey: string;
  modelVersion: string;
  approvedForTargeting: boolean;
  status: "available" | "partial" | "unavailable";
  sourceVeracity: string[];
  coverage: number;
  confidence: "high" | "medium" | "low" | "none";
  warnings: Array<{
    key: string;
    message: string;
    acknowledgementRequired: boolean;
  }>;
  score: number | null;
  scoreTier: string | null;
  scoreBreakdown: Record<string, unknown> | null;
  matchedNeighborhoodCount: number;
  scoredNeighborhoodCount: number;
}

export interface CampaignPreview {
  campaign: BlitzCampaign;
  matchedZips: string[];
  missingZips: string[];
  matchedNeighborhoodCount: number;
  eligibleNeighborhoodCount: number;
  estimatedDoors: number;
  estimatedRepDays: number | null;
  selectedActiveMemberCount: number;
  selectedTeamCapacityPerDay: number;
  perProductReadiness: CampaignProductReadiness[];
  scoreDistribution: {
    priority: number;
    strong: number;
    backup: number;
    skip: number;
    unavailable: number;
  };
  warnings: Array<{
    key: string;
    message: string;
    acknowledgementRequired: boolean;
  }>;
  blockers: string[];
  territorySourceState: "territory_not_loaded" | "synthetic" | "verified";
  targetingMode: CampaignTargetingMode | null;
  scoresHidden: boolean;
}

export interface CampaignSummaryCounts {
  visits: number;
  doorsVisited: number;
  conversations: number;
  callbacks: number;
  appointmentsBooked: number;
  bookRate: number;
  closedWonCount: number;
  soldValueCents: number;
}

export interface CampaignSummary {
  campaign: BlitzCampaign & {
    currentDay: {
      today: string;
      dayNumber: number | null;
      totalDays: number;
      daysRemaining: number;
      state: "upcoming" | "active" | "completed" | "expired";
    };
  };
  context: { workspaceId: number; teamId: number };
  regions: CampaignRegion[];
  products: Array<CampaignProduct & { productId: number }>;
  members: Array<
    CampaignMember & {
      username: string;
      firstName: string | null;
      lastName: string | null;
      displayName: string;
      membershipRole: TeamMembershipRole;
      membershipStatus: TeamMembershipStatus;
    }
  >;
  progress: CampaignSummaryCounts & {
    targetNeighborhoodCount: number;
    builtTargetCount: number;
    estimatedDoors: number;
    selectedMemberCount: number;
    attributedVisits: number;
    bookRateDenominator: string;
  };
  byRep: Array<
    CampaignSummaryCounts & { repUserId: number | null; repName: string }
  >;
  byZip: Array<CampaignSummaryCounts & { zip: string }>;
  byProduct: Array<{
    productId: number;
    code: string;
    name: string;
    explicitInterestRows: number;
    visits: number;
    high: number;
    medium: number;
    low: number;
    unknown: number;
    results: Record<string, number>;
  }>;
  productInterest: {
    capturedVisitCount: number;
    notCapturedVisitCount: number;
    missingDataLabel: string;
    rows: number;
  };
  limitations: string[];
}

export interface CampaignTerritoryNeighborhood {
  id: number;
  name: string;
  city: string;
  zip: string;
  county: string | null;
  latitude: number | null;
  longitude: number | null;
  scoreTier: string | null;
  combinedScore: number | null;
  targetStatus: string;
  estimatedKnocks: number;
  hull: number[][] | null;
}

export interface CampaignTerritory {
  campaignId: number;
  readiness: "ready" | "territory_not_loaded";
  territorySourceState: "territory_not_loaded" | "synthetic" | "verified";
  scoresHidden: boolean;
  neighborhoods: CampaignTerritoryNeighborhood[];
}

// --- Calendar / Appointments / Availability types ---
export type AvailabilityWindow = "morning" | "afternoon" | "evening";

export interface AvailabilitySlot {
  id: number;
  dayOfWeek: number; // 0=Sun .. 6=Sat
  window: AvailabilityWindow;
}

export interface UnavailabilityBlock {
  id: number;
  userId: number;
  startAt: string;
  endAt: string;
  reason: string | null;
}

export type AppointmentStatus =
  | "scheduled"
  | "completed"
  | "cancelled"
  | "no_show"
  | "rescheduled"
  | "closed_won"
  | "lost";

/** Closer outcome actions exposed in the appointment detail UI. */
export type CloserOutcome = "closed_won" | "lost" | "rescheduled";

export interface Appointment {
  selfGen?: boolean;
  timezone?: string;
  attention?:
    | import("../../../../lib/appointment-attention").AppointmentAttention
    | null;
  id: number;
  homeVisitId: number | null;
  homeId: number | null;
  campaignId?: number | null;
  closerUserId: number | null;
  closerName: string | null;
  closerFirstName: string | null;
  closerLastName: string | null;
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  locationAddress: string | null;
  contactName: string | null;
  notes: string | null;
  /** Free-text closer outcome (why lost, why rescheduled, terms of close). */
  outcomeNotes: string | null;
  /** When rescheduled, points to the new follow-up appointment row id. */
  rescheduledToAppointmentId: number | null;
  /** Deal value at close (USD cents). 0 when unset/unknown. */
  dealValueCents: number;
  createdByUserId: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentConflict {
  available: boolean;
  reasons: string[];
}

export interface AppointmentAttribution {
  setter: {
    id: number;
    username: string;
    firstName: string;
    lastName: string;
  } | null;
  appointmentCreator: {
    id: number;
    username: string;
    firstName: string;
    lastName: string;
  } | null;
  deal: {
    id: number;
    homeId: number | null;
    originatingVisitId: number | null;
    originatingAppointmentId: number;
    status: string;
    grossValueCents: number;
    currency: string;
    closedAt: string;
  } | null;
  participants: Array<{
    userId: number;
    role: string;
    assignedAt: string;
    endedAt: string | null;
    source: string;
    user: {
      id: number;
      username: string;
      firstName: string;
      lastName: string;
    } | null;
  }>;
  assignmentEvents: Array<{
    id: number;
    fromCloserUserId: number | null;
    toCloserUserId: number | null;
    changedByUserId: number | null;
    reason: string | null;
    createdAt: string;
    fromCloser: {
      username: string;
      firstName: string;
      lastName: string;
    } | null;
    toCloser: { username: string; firstName: string; lastName: string } | null;
    changedBy: { username: string; firstName: string; lastName: string } | null;
  }>;
}

export interface HandoffBrief {
  id: number;
  title: string;
  body: string;
  systemSummary: string | null;
  homeownerPriorities: string[];
  objections: string[];
  recommendedApproach: string | null;
  visitId: number;
  createdAt: string;
}

export type ReturnVisitOutcome =
  | "closed_won"
  | "closed_lost"
  | "follow_up_required"
  | "rescheduled"
  | "no_show"
  | "customer_not_ready"
  | "not_interested";

export interface ReturnVisitBrief {
  productInterests: VisitProductInterest[];
  appointment: Appointment & { sourceNeighborhoodId: number | null };
  home: (HomeRecord & { createdAt: string; updatedAt: string }) | null;
  neighborhood: { id: number; name: string } | null;
  visits: HomeVisit[];
  appointments: Appointment[];
  tasks: HomeTask[];
  media: VisitMedia[];
  coaching: Array<{
    id: number;
    title: string;
    body: string;
    data: Record<string, unknown> | null;
    createdAt: string;
  }>;
}

export interface InviteResult {
  inviteId: number;
  username: string;
  email: string;
  shortCode: string;
  token: string;
  expiresAt: string;
}

// --- Jobs (sales tracing pipeline) types ---

export type JobStageType = "site_survey" | "installation";
export type JobStageStatus = "scheduled" | "completed" | "cancelled";
export type InstallationOutcome = "installed" | "failed" | "delayed";

/** A single stage row (site_survey or installation) on a job. */
export interface JobStageRow {
  id: number;
  appointmentId: number;
  homeId: number | null;
  stageType: JobStageType;
  status: JobStageStatus;
  scheduledAt: string;
  completedAt: string | null;
  notes: string | null;
  outcome: InstallationOutcome | null;
  /** Final install deal value (cents). Seed = appointment deal value. */
  dealValueCents: number;
  ownerUserId?: number;
  createdAt?: string;
  updatedAt?: string;
}

/** Stage row as returned in the job list (subset). */
export interface JobStageSummary {
  id: number;
  stageType: JobStageType;
  status: JobStageStatus;
  scheduledAt: string;
  completedAt: string | null;
  notes: string | null;
  outcome: InstallationOutcome | null;
  dealValueCents: number;
}

/** A job (closed-won appointment + its stages) as returned by GET /api/jobs. */
export interface Job {
  appointmentId: number;
  homeVisitId: number | null;
  homeId: number | null;
  closerUserId: number | null;
  closerFirstName: string | null;
  closerLastName: string | null;
  closerUsername: string | null;
  closedAt: string;
  locationAddress: string | null;
  contactName: string | null;
  outcomeNotes: string | null;
  /** Deal value at close (USD cents). */
  dealValueCents: number;
  /** Current lifecycle position: site_survey | installation | done. */
  currentStage: JobStageType | "done" | null;
  allStagesDone: boolean;
  hasOpenStages: boolean;
  stages: JobStageSummary[];
}

/** Full job detail (GET /api/jobs/:id) appointment object. */
export interface JobDetail {
  appointmentId: number;
  homeVisitId: number | null;
  homeId: number | null;
  closerUserId: number | null;
  closerFirstName: string | null;
  closerLastName: string | null;
  closerUsername: string | null;
  scheduledAt: string;
  status: string;
  closedAt: string;
  locationAddress: string | null;
  contactName: string | null;
  notes: string | null;
  outcomeNotes: string | null;
  dealValueCents: number;
}

/** Stage row as returned in job detail. */
export interface JobStageDetail extends JobStageRow {}

// API functions
export const api = {
  // Neighborhoods
  getNeighborhoods: (params?: {
    zip?: string;
    minScore?: number;
    tier?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.zip) qs.set("zip", params.zip);
    if (params?.minScore != null) qs.set("minScore", String(params.minScore));
    if (params?.tier) qs.set("tier", params.tier);
    const q = qs.toString();
    return fetchAPI<Neighborhood[]>(`/neighborhoods${q ? `?${q}` : ""}`);
  },

  getNeighborhood: (id: number, campaignId?: number) =>
    fetchAPI<
      Neighborhood & {
        visits: HomeVisit[];
        hull: number[][] | null;
        zoneColor: string | null;
        zoneName: string | null;
      }
    >(`/neighborhoods/${id}${campaignId ? `?campaignId=${campaignId}` : ""}`),

  getMyZones: () => fetchAPI<{ zones: ManagerZone[] }>("/my-zones"),

  getNeighborhoodAssignments: (id: number) =>
    fetchAPI<NeighborhoodAssignmentSummary>(`/neighborhoods/${id}/assignments`),

  requestNeighborhoodAccess: (id: number, note?: string) =>
    fetchAPI<{ requestId: number; status: string }>(
      `/neighborhoods/${id}/access-requests`,
      {
        method: "POST",
        body: JSON.stringify(note ? { note } : {}),
      },
    ),

  assignNeighborhoodRep: (
    neighborhoodId: number,
    data: { repUserId: number; assignmentType: "primary" | "shared" },
  ) =>
    fetchAPI<NeighborhoodAssignmentSummary>(
      `/manager/neighborhoods/${neighborhoodId}/assignments`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),

  removeNeighborhoodAssignment: (
    neighborhoodId: number,
    assignmentId: number,
  ) =>
    fetchAPI<void>(
      `/manager/neighborhoods/${neighborhoodId}/assignments/${assignmentId}`,
      {
        method: "DELETE",
      },
    ),

  approveNeighborhoodRequest: (
    requestId: number,
    assignmentType: "primary" | "shared" = "shared",
  ) =>
    fetchAPI<NeighborhoodAssignmentSummary>(
      `/manager/neighborhood-requests/${requestId}/approve`,
      {
        method: "POST",
        body: JSON.stringify({ assignmentType }),
      },
    ),

  denyNeighborhoodRequest: (requestId: number) =>
    fetchAPI<{ ok: true }>(`/manager/neighborhood-requests/${requestId}/deny`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  getZips: () => fetchAPI<string[]>("/neighborhoods/meta/zips"),

  // Homes / board state
  getHomes: (params?: {
    neighborhoodId?: number;
    status?: string;
    repName?: string;
    campaignId?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.neighborhoodId != null)
      qs.set("neighborhoodId", String(params.neighborhoodId));
    if (params?.status) qs.set("status", params.status);
    if (params?.repName) qs.set("repName", params.repName);
    if (params?.campaignId != null)
      qs.set("campaignId", String(params.campaignId));
    const q = qs.toString();
    return fetchAPI<HomeRecord[]>(`/homes${q ? `?${q}` : ""}`);
  },

  getHome: (id: number, campaignId?: number) =>
    fetchAPI<HomeDetail>(
      `/homes/${id}${campaignId ? `?campaignId=${campaignId}` : ""}`,
    ),

  // Routes
  getRoutes: (startDate: string, endDate?: string) => {
    const qs = new URLSearchParams({ startDate });
    if (endDate) qs.set("endDate", endDate);
    return fetchAPI<RoutePlan[]>(`/routes?${qs}`);
  },

  generateRoutes: (startDate: string) =>
    fetchAPI<RoutePlan[]>("/routes/generate", {
      method: "POST",
      body: JSON.stringify({ startDate }),
    }),

  updateRouteStatus: (id: number, status: string) =>
    fetchAPI<RoutePlan>(`/routes/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    }),

  // Visits
  getVisits: (neighborhoodId?: number, campaignId?: number) => {
    const qs = new URLSearchParams();
    if (neighborhoodId) qs.set("neighborhoodId", String(neighborhoodId));
    if (campaignId) qs.set("campaignId", String(campaignId));
    const query = qs.toString();
    return fetchAPI<HomeVisit[]>(`/visits${query ? `?${query}` : ""}`);
  },

  getVisitDetail: (id: number) => fetchAPI<VisitDetail>(`/visits/${id}`),

  createVisit: (
    data: Partial<HomeVisit> & {
      neighborhoodId: number;
      homeId?: number;
      campaignId?: number;
      appointmentId?: number;
      outcomeNotes?: string;
      dealValueCents?: number;
      rescheduleTo?: string;
      productInterests?: VisitProductInterestInput[];
    },
  ) =>
    fetchAPI<HomeVisit>("/visits", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateVisit: (
    id: number,
    data: Partial<HomeVisit> & { reason?: string | null },
  ) =>
    fetchAPI<{ visit: HomeVisit; revised: boolean; changedFields: string[] }>(
      `/visits/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
    ),

  deleteVisit: (id: number) =>
    fetchAPI<void>(`/visits/${id}`, { method: "DELETE" }),

  // Notes
  createNote: (visitId: number, content: string) =>
    fetchAPI(`/visits/${visitId}/notes`, {
      method: "POST",
      body: JSON.stringify({ type: "text", content }),
    }),

  getNotes: (visitId: number) =>
    fetchAPI<VisitNote[]>(`/visits/${visitId}/notes`),

  // Media
  getMedia: (visitId: number) =>
    fetchAPI<VisitMedia[]>(`/visits/${visitId}/media`),

  uploadMedia: (
    visitId: number,
    data: {
      type: "photo" | "audio";
      base64: string;
      filename: string;
      mimeType?: string;
      caption?: string;
      consentConfirmed?: boolean;
    },
  ) =>
    fetchAPI<VisitMedia>(`/visits/${visitId}/media/upload`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Home tasks
  updateHomeTask: (
    id: number,
    data: { status?: string; dueAt?: string | null },
  ) =>
    fetchAPI<HomeTask>(`/home-tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Manager home status correction. Clearing status returns to visit-derived state.
  setHomeStatusOverride: (
    id: number,
    data: { status: string | null; reason?: string },
  ) =>
    fetchAPI<{
      home: {
        id: number;
        statusOverride: string | null;
        statusOverrideAt: string | null;
        statusOverrideByUserId: number | null;
        statusOverrideReason: string | null;
        derivedStatus: string;
      };
    }>(`/manager/homes/${id}/status-override`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Manager summary
  getManagerSummary: (params?: {
    since?: string;
    repName?: string;
    campaignId?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.since) qs.set("since", params.since);
    if (params?.repName) qs.set("repName", params.repName);
    if (params?.campaignId != null)
      qs.set("campaignId", String(params.campaignId));
    const q = qs.toString();
    return fetchAPI<ManagerSummary>(`/manager/summary${q ? `?${q}` : ""}`);
  },

  getManagerTerritory: () =>
    fetchAPI<{ neighborhoods: ManagerTerritoryNeighborhood[] }>(
      "/manager/territory",
    ),

  getManagerZones: (params?: { planningScopeKey?: string }) => {
    const qs = new URLSearchParams();
    if (params?.planningScopeKey)
      qs.set("planningScopeKey", params.planningScopeKey);
    const q = qs.toString();
    return fetchAPI<{ zones: ManagerZone[] }>(
      `/manager/zones${q ? `?${q}` : ""}`,
    );
  },

  setZoneOwner: (zoneId: number, ownerRepUserId: number | null) =>
    fetchAPI<{ zone: ManagerZone }>(`/manager/zones/${zoneId}/owner`, {
      method: "PATCH",
      body: JSON.stringify({ ownerRepUserId }),
    }),

  updateZoneBoundary: (zoneId: number, boundary: number[][] | null) =>
    fetchAPI<{ zone: ManagerZone }>(`/manager/zones/${zoneId}/boundary`, {
      method: "PATCH",
      body: JSON.stringify({ boundary }),
    }),

  previewZoneBoundary: (boundary: number[][]) =>
    fetchAPI<{
      neighborhoodIds: number[];
      counts: {
        neighborhoods: number;
        estimatedDoors: number;
        /** in_ring_homes = counted real homes inside the ring; estimate = legacy fallback; none = no data. */
        doorsSource?: "in_ring_homes" | "estimate" | "none";
      };
    }>("/manager/zones/boundary-preview", {
      method: "POST",
      body: JSON.stringify({ boundary }),
    }),

  setNeighborhoodCoverageOverride: (
    neighborhoodId: number,
    status: TerritoryCoverage["overrideStatus"],
  ) =>
    fetchAPI<ManagerTerritoryNeighborhood>(
      `/manager/neighborhoods/${neighborhoodId}/coverage-override`,
      {
        method: "POST",
        body: JSON.stringify({ status }),
      },
    ),

  // Geocode
  geocode: (address: string) =>
    fetchAPI<{ latitude: number; longitude: number }>("/geocode", {
      method: "POST",
      body: JSON.stringify({ address }),
    }),

  reverseGeocode: (latitude: number, longitude: number) =>
    fetchAPI<{ address: string }>("/reverse-geocode", {
      method: "POST",
      body: JSON.stringify({ latitude, longitude }),
    }),

  // Auth helpers (mirror use-session.ts for non-hook contexts)
  getInvite: (tokenOrCode: string) =>
    fetchAPI<InviteInfo>(`/auth/invite/${encodeURIComponent(tokenOrCode)}`),

  redeemInvite: (tokenOrCode: string, password: string) =>
    fetchAPI<{
      userId: number;
      username: string;
      role: string;
      mustReset: boolean;
    }>("/auth/redeem", {
      method: "POST",
      body: JSON.stringify({ tokenOrCode, password }),
    }),

  changePassword: (
    currentPassword: string | undefined,
    newPassword: string,
  ) => {
    const body: Record<string, string> = { newPassword };
    if (currentPassword !== undefined) {
      body.currentPassword = currentPassword;
    }
    return fetchAPI<{
      userId: number;
      username: string;
      role: string;
      mustReset: boolean;
    }>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  // --- Auth: team roles (all roles) ---
  // Lightweight endpoint for calendar coloring -- returns just {id, role} for
  // active users. Available to reps (unlike /manager/users which is manager-only).
  getTeamRoles: () =>
    fetchAPI<{ users: { id: number; role: string }[] }>("/auth/team-roles"),

  // --- Team management ---
  getTeamData: () => fetchAPI<TeamData>("/manager/users"),

  updateTeamUser: (
    userId: number,
    data: { deactivated?: boolean; role?: string },
  ) =>
    fetchAPI<{ user: TeamUser }>(`/manager/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  createInvite: (data: {
    firstName: string;
    lastName: string;
    email: string;
    role: "manager" | "rep";
  }) =>
    fetchAPI<InviteResult>("/manager/invites", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  resendInvite: (inviteId: number) =>
    fetchAPI<{ shortCode: string; expiresAt: string }>(
      `/manager/invites/${inviteId}/resend`,
      {
        method: "POST",
      },
    ),

  revokeInvite: (inviteId: number) =>
    fetchAPI<void>(`/manager/invites/${inviteId}`, { method: "DELETE" }),

  // --- Canonical team / Blitz Campaign Builder ---
  getCurrentTeam: () => fetchAPI<CurrentTeamResponse>("/teams/current"),

  getCanonicalTeamMembers: (teamId: number) =>
    fetchAPI<{ members: CanonicalTeamMember[] }>(`/teams/${teamId}/members`),

  updateCanonicalTeamMember: (
    teamId: number,
    teamMembershipId: number,
    data: {
      status?: TeamMembershipStatus;
      role?: TeamMembershipRole;
      reason?: string;
    },
  ) =>
    fetchAPI<TeamMemberUpdateResponse>(
      `/teams/${teamId}/members/${teamMembershipId}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
    ),

  getProducts: () =>
    fetchAPI<{ products: CampaignProductCatalogItem[] }>("/products"),

  getCampaigns: () =>
    fetchAPI<{ campaigns: BlitzCampaign[] }>("/blitz-campaigns"),

  getActiveCampaign: () =>
    fetchAPI<{ campaigns: BlitzCampaign[]; campaign: BlitzCampaign | null }>(
      "/blitz-campaigns/active",
    ),

  getCampaign: (id: number) =>
    fetchAPI<{ campaign: BlitzCampaignDetail }>(`/blitz-campaigns/${id}`),

  createCampaign: (data: CampaignWritePayload) =>
    fetchAPI<{ campaign: BlitzCampaignDetail }>("/blitz-campaigns", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateCampaign: (id: number, data: Partial<CampaignWritePayload>) =>
    fetchAPI<{ campaign: BlitzCampaignDetail }>(`/blitz-campaigns/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  previewCampaign: (id: number) =>
    fetchAPI<{ preview: CampaignPreview }>(`/blitz-campaigns/${id}/preview`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  buildCampaignTargets: (id: number) =>
    fetchAPI<{ result: { campaignId: number; builtTargetCount: number } }>(
      `/blitz-campaigns/${id}/build-targets`,
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    ),

  activateCampaign: (id: number, acknowledgedWarningKeys: string[]) =>
    fetchAPI<{ campaign: BlitzCampaign }>(`/blitz-campaigns/${id}/activate`, {
      method: "POST",
      body: JSON.stringify({ acknowledgedWarningKeys }),
    }),

  releasePilotCampaign: (id: number, reason: string) =>
    fetchAPI<{ campaign: BlitzCampaign }>(
      `/blitz-campaigns/${id}/release-pilot`,
      {
        method: "POST",
        body: JSON.stringify({
          acknowledgement: { kind: "pilot_release", accepted: true, reason },
        }),
      },
    ),

  pauseCampaign: (id: number) =>
    fetchAPI<{ campaign: BlitzCampaign }>(`/blitz-campaigns/${id}/pause`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  completeCampaign: (id: number) =>
    fetchAPI<{ campaign: BlitzCampaign }>(`/blitz-campaigns/${id}/complete`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  getCampaignTerritory: (id: number) =>
    fetchAPI<{ territory: CampaignTerritory }>(
      `/blitz-campaigns/${id}/territory`,
    ),

  getCampaignTerritoryMode: (id: number) =>
    fetchAPI<CampaignTerritoryMode>(`/blitz-campaigns/${id}/territory-mode`),

  updateCampaignTerritoryMode: (id: number, mode: TerritoryVisibilityMode) =>
    fetchAPI<CampaignTerritoryMode>(`/blitz-campaigns/${id}/territory-mode`, {
      method: "PATCH",
      body: JSON.stringify({ mode }),
    }),

  getCampaignZones: (id: number) =>
    fetchAPI<{ zones: CampaignZone[] }>(`/blitz-campaigns/${id}/zones`),

  // S67 campaign zone planner (draw-to-create with home slicing)
  setCampaignZoneOwner: (
    campaignId: number,
    zoneId: number,
    ownerRepUserId: number | null,
  ) =>
    fetchAPI<{ zone: CampaignZone }>(
      `/blitz-campaigns/${campaignId}/zones/${zoneId}/owner`,
      {
        method: "PATCH",
        body: JSON.stringify({ ownerRepUserId }),
      },
    ),

  createCampaignZone: (
    campaignId: number,
    body: {
      name: string;
      color: string;
      sortOrder: number;
      ownerRepUserId?: number | null;
      neighborhoodIds?: number[];
      boundary?: number[][] | null;
    },
  ) =>
    fetchAPI<{ zone: CampaignZone }>(`/blitz-campaigns/${campaignId}/zones`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateCampaignZoneBoundary: (
    campaignId: number,
    zoneId: number,
    boundary: number[][] | null,
  ) =>
    fetchAPI<{ zone: CampaignZone }>(
      `/blitz-campaigns/${campaignId}/zones/${zoneId}/boundary`,
      {
        method: "POST",
        body: JSON.stringify({ boundary }),
      },
    ),

  /** S69: hard-delete a campaign zone; returns the updated zone list. */
  deleteCampaignZone: (campaignId: number, zoneId: number) =>
    fetchAPI<{ zones: CampaignZone[] }>(
      `/blitz-campaigns/${campaignId}/zones/${zoneId}`,
      {
        method: "DELETE",
      },
    ),

  previewCampaignZoneBoundary: (campaignId: number, boundary: number[][]) =>
    fetchAPI<{ preview: CampaignBoundaryPreview }>(
      `/blitz-campaigns/${campaignId}/zones/boundary-preview`,
      {
        method: "POST",
        body: JSON.stringify({ boundary }),
      },
    ),

  /** Compact [lng, lat][] home coordinates for the campaign draw planner. */
  getCampaignHomePoints: (campaignId: number) =>
    fetchAPI<{ points: number[][] }>(
      `/blitz-campaigns/${campaignId}/homes-points`,
    ),

  /** S68: rep zone tint — owned zones (color/boundary/sliced homes) + unsliced homes. */
  getMyZoneHomes: (campaignId: number) =>
    fetchAPI<RepZoneTint>(`/blitz-campaigns/${campaignId}/my-zone-homes`),

  getCampaignRoutes: (id: number) =>
    fetchAPI<{ routes: RoutePlan[] }>(`/blitz-campaigns/${id}/routes`),

  getCampaignSummary: (id: number) =>
    fetchAPI<{ summary: CampaignSummary }>(`/blitz-campaigns/${id}/summary`),

  // --- Calendar: Appointments ---
  getAppointments: (params?: {
    closerUserId?: number;
    status?: AppointmentStatus;
    from?: string;
    to?: string;
    scope?: "mine" | "team";
    campaignId?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.closerUserId != null)
      qs.set("closerUserId", String(params.closerUserId));
    if (params?.status) qs.set("status", params.status);
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.scope) qs.set("scope", params.scope);
    if (params?.campaignId != null)
      qs.set("campaignId", String(params.campaignId));
    const q = qs.toString();
    return fetchAPI<Appointment[]>(`/appointments${q ? `?${q}` : ""}`);
  },

  getAppointment: (id: number) => fetchAPI<Appointment>(`/appointments/${id}`),

  getAppointmentAttribution: (id: number) =>
    fetchAPI<AppointmentAttribution>(`/appointments/${id}/attribution`),

  getHandoffBrief: (appointmentId: number) =>
    fetchAPI<HandoffBrief | null>(`/appointments/${appointmentId}/handoff`),

  getReturnVisitBrief: (appointmentId: number) =>
    fetchAPI<ReturnVisitBrief>(`/appointments/${appointmentId}/brief`),

  /** S68: count of scheduled appointments with no closer — manager nav flag. */
  getUnassignedAppointmentCount: () =>
    fetchAPI<{ count: number }>("/appointments/unassigned-count"),
  getAppointmentAttentionCount: (params?: {
    scope?: "mine" | "team";
    campaignId?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.scope) q.set("scope", params.scope);
    if (params?.campaignId) q.set("campaignId", String(params.campaignId));
    return fetchAPI<
      ReturnType<
        typeof import("../../../../lib/appointment-attention").appointmentAttentionCounts
      >
    >("/appointments/attention-count?" + q);
  },

  createAppointment: (data: {
    homeVisitId: number;
    closerUserId?: number;
    scheduledAt: string;
    durationMinutes?: number;
    notes?: string;
  }) =>
    fetchAPI<{
      appointment: Appointment;
      conflict: AppointmentConflict | null;
    }>("/appointments", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateAppointment: (
    id: number,
    data: {
      closerUserId?: number | null;
      scheduledAt?: string;
      durationMinutes?: number;
      status?: AppointmentStatus;
      notes?: string | null;
      /** Free-text closer outcome. Sent with closed_won / lost / rescheduled. */
      outcomeNotes?: string | null;
      /**
       * Deal value in USD cents. Sent with closed_won (the close value).
       * Frontend converts dollars -> cents before sending.
       */
      dealValueCents?: number;
      /**
       * Reschedule target time. Sent with status="rescheduled". The server
       * auto-creates a new scheduled appointment row and links it back.
       */
      rescheduleTo?: string;
      assignmentReason?: string | null;
    },
  ) =>
    fetchAPI<{
      appointment: Appointment;
      conflict: AppointmentConflict | null;
      /** Present when status=rescheduled and a new row was auto-created. */
      rescheduledTo?: { id: number; scheduledAt: string } | null;
    }>(`/appointments/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  cancelAppointment: (id: number) =>
    fetchAPI<void>(`/appointments/${id}`, { method: "DELETE" }),

  // --- Calendar: Availability ---
  getAvailability: (userId?: number) =>
    fetchAPI<AvailabilitySlot[]>(
      userId ? `/availability/${userId}` : "/availability",
    ),

  updateAvailability: (
    slots: { dayOfWeek: number; window: AvailabilityWindow }[],
  ) =>
    fetchAPI<AvailabilitySlot[]>("/availability", {
      method: "PUT",
      body: JSON.stringify({ slots }),
    }),

  getUnavailability: (userId?: number) => {
    const qs = new URLSearchParams();
    if (userId != null) qs.set("userId", String(userId));
    const q = qs.toString();
    return fetchAPI<UnavailabilityBlock[]>(
      `/unavailability${q ? `?${q}` : ""}`,
    );
  },

  addUnavailability: (data: {
    startAt: string;
    endAt: string;
    reason?: string;
  }) =>
    fetchAPI<UnavailabilityBlock>("/unavailability", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  removeUnavailability: (id: number) =>
    fetchAPI<void>(`/unavailability/${id}`, { method: "DELETE" }),

  // --- Closers (for visit form picker) ---
  getClosers: () =>
    fetchAPI<{
      closers: Array<{
        id: number;
        username: string;
        firstName: string;
        lastName: string;
        role: string;
      }>;
      currentUserId: number;
      currentRepName: string | null;
    }>("/closers"),

  // --- Jobs (sales tracing pipeline) ---
  getJobs: (params?: {
    status?: "open" | "completed" | "all";
    stage?: "site_survey" | "installation";
    closerUserId?: number;
    campaignId?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.stage) qs.set("stage", params.stage);
    if (params?.closerUserId != null)
      qs.set("closerUserId", String(params.closerUserId));
    if (params?.campaignId != null)
      qs.set("campaignId", String(params.campaignId));
    const q = qs.toString();
    return fetchAPI<{ jobs: Job[] }>(`/jobs${q ? `?${q}` : ""}`);
  },

  getJob: (appointmentId: number) =>
    fetchAPI<{ appointment: JobDetail; stages: JobStageDetail[] }>(
      `/jobs/${appointmentId}`,
    ),

  updateJobStage: (
    id: number,
    data: {
      status?: "scheduled" | "completed" | "cancelled";
      scheduledAt?: string;
      notes?: string | null;
      outcome?: "installed" | "failed" | "delayed" | null;
      /** Final install deal value (cents). */
      dealValueCents?: number;
    },
  ) =>
    fetchAPI<{
      stage: JobStageRow;
      createdInstallation?: { id: number; scheduledAt: string } | null;
    }>(`/job-stages/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  listKnowledgeCaptures: () =>
    fetchAPI<KnowledgeCaptureRecord[]>("/knowledge-captures"),
  promoteKnowledgeCaptureFromMedia: (
    mediaId: number,
    data: {
      sourceKind: string;
      consentState?: string | null;
      sanitizedTranscript?: string | null;
      targetCorpus: string;
    },
  ) =>
    fetchAPI<KnowledgeCaptureRecord>(
      `/knowledge-captures/from-media/${mediaId}`,
      { method: "POST", body: JSON.stringify(data) },
    ),
  getKnowledgeCapture: (id: number) =>
    fetchAPI<KnowledgeCaptureRecord>(`/knowledge-captures/${id}`),
  uploadKnowledgeCapture: (data: KnowledgeCaptureUpload) =>
    fetchAPI<KnowledgeCaptureRecord>("/knowledge-captures/upload", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateKnowledgeDraft: (id: number, data: KnowledgeCaptureDraftPatch) =>
    fetchAPI<KnowledgeCaptureRecord>(`/knowledge-captures/${id}/draft`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  submitKnowledgeCapture: (id: number, data: KnowledgeCaptureDraftPatch = {}) =>
    fetchAPI<KnowledgeCaptureSubmitResult>(`/knowledge-captures/${id}/submit`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  approveKnowledgeCapture: (id: number, reviewerNotes?: string) =>
    fetchAPI<KnowledgeCaptureRecord>(`/knowledge-captures/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ reviewerNotes }),
    }),
  rejectKnowledgeCapture: (id: number, reviewerNotes?: string) =>
    fetchAPI<KnowledgeCaptureRecord>(`/knowledge-captures/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reviewerNotes }),
    }),
  retryKnowledgeAnalysis: (id: number) =>
    fetchAPI<{ id: number; status: string }>(
      `/knowledge-captures/${id}/retry-analysis`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  retryKnowledgeTransfer: (id: number) =>
    fetchAPI<{ id: number; transferStatus: string }>(
      `/knowledge-captures/${id}/retry-transfer`,
      { method: "POST", body: JSON.stringify({}) },
    ),
};
