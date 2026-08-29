export type VisitOutcome = "not_home" | "callback" | "book" | "not_interested";
export type ReturnVisitOutcome =
  | "closed_won"
  | "closed_lost"
  | "follow_up_required"
  | "rescheduled"
  | "no_show"
  | "customer_not_ready"
  | "not_interested";
export type HomeCurrentStatus = "unreviewed" | "to_knock" | "retry_not_home" | "callback_due" | "booked" | "not_interested";
export type HomeTaskType = "callback" | "appointment" | "retry_visit" | "manager_review";

export interface HomeTaskDraft {
  taskType: HomeTaskType;
  title: string;
  dueAt: Date | null;
  details: string | null;
}

export interface VisitWorkflowInput {
  outcome: VisitOutcome;
  streetAddress: string | null | undefined;
  nextActionDate?: Date | null;
  /** The creating rep's userId (source of truth for ownership) */
  userId?: number | null;
  /** The creating rep's display name (denormalized for queries) */
  username?: string | null;
}

export interface VisitWorkflowResult {
  normalizedAddress: string;
  currentStatus: HomeCurrentStatus;
  bookedForAt: Date | null;
  taskToCreate: HomeTaskDraft | null;
}

function asValidDate(value: Date | null | undefined): Date | null {
  if (!value) return null;
  return Number.isNaN(value.getTime()) ? null : value;
}

export function normalizeAddress(address: string): string {
  return address
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function deriveVisitWorkflow(input: VisitWorkflowInput): VisitWorkflowResult {
  const streetAddress = input.streetAddress?.trim() ?? "";
  if (!streetAddress) {
    throw new Error("Street address is required to log a home visit.");
  }

  const normalizedAddress = normalizeAddress(streetAddress);
  const nextActionDate = asValidDate(input.nextActionDate);

  switch (input.outcome) {
    case "not_home":
      return {
        normalizedAddress,
        currentStatus: "retry_not_home",
        bookedForAt: null,
        taskToCreate: null,
      };

    case "callback":
      return {
        normalizedAddress,
        currentStatus: "callback_due",
        bookedForAt: null,
        taskToCreate: {
          taskType: "callback",
          title: "Callback homeowner",
          dueAt: nextActionDate,
          details: null,
        },
      };

    case "book":
      if (!nextActionDate) {
        throw new Error("Appointment date and time are required when marking a home as Book.");
      }
      return {
        normalizedAddress,
        currentStatus: "booked",
        bookedForAt: nextActionDate,
        taskToCreate: {
          taskType: "appointment",
          title: "Booked appointment",
          dueAt: nextActionDate,
          details: null,
        },
      };

    case "not_interested":
      return {
        normalizedAddress,
        currentStatus: "not_interested",
        bookedForAt: null,
        taskToCreate: null,
      };

    default: {
      const exhaustiveCheck: never = input.outcome;
      throw new Error(`Unsupported outcome: ${exhaustiveCheck}`);
    }
  }
}

/**
 * Maps a raw visit outcome string to the home's currentStatus.
 * Used when re-deriving state after a visit is edited or deleted.
 */
export function outcomeToStatus(outcome: string): HomeCurrentStatus {
  switch (outcome) {
    case "book": return "booked";
    case "callback": return "callback_due";
    case "not_interested": return "not_interested";
    case "not_home": return "retry_not_home";
    // Return/closing visits are still part of an active booked-home workflow.
    // Appointment status carries the terminal sales outcome; the home status
    // remains useful for the field board and historical re-derivation.
    case "closed_won":
    case "closed_lost":
    case "lost":
    case "follow_up_required":
    case "rescheduled":
    case "no_show":
    case "customer_not_ready":
      return "booked";
    // Imported campaign homes are neutral until a real visit outcome exists.
    // Keep unknown legacy outcomes neutral rather than silently presenting
    // them as an owner-approved To Knock designation.
    default: return "unreviewed";
  }
}

/**
 * Minimal visit shape for re-deriving home state.
 */
export interface VisitRowForRederive {
  outcome: string;
  visitedAt: Date;
  nextActionDate: Date | null;
  repName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  notes: string | null;
  hvacAge: string | null;
  hvacCondition: string | null;
  roofCondition: string | null;
  hasGas: boolean | null;
  heareEligible: string | null;
  productContext: string | null;
  solarDisposition: string | null;
  doorContactObservation: string | null;
  solarPitchStatus: string | null;
  homeownerStatus: string | null;
  hoaStatus: string | null;
  financingReadiness: string | null;
  shadeConcern: string | null;
  propertyType: string | null;
}

export interface RederivedHomeState {
  currentStatus: HomeCurrentStatus;
  lastVisitedAt: Date | null;
  lastOutcome: string | null;
  bookedForAt: Date | null;
  lastRepName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  notesSummary: string | null;
  hvacAge: string | null;
  hasGas: boolean | null;
  heareEligible: string | null;
  productContext: string | null;
  solarDisposition: string | null;
  doorContactObservation: string | null;
  solarPitchStatus: string | null;
  homeownerStatus: string | null;
  hoaStatus: string | null;
  financingReadiness: string | null;
  shadeConcern: string | null;
  propertyType: string | null;
}

/**
 * Re-derives a home's current state from its remaining visits.
 * Takes visits sorted newest-first (or any order -- this function sorts internally).
 * If there are no visits, returns a neutral "unreviewed" default state.
 */
export function rederiveHomeState(
  visits: VisitRowForRederive[],
  emptyStatus: HomeCurrentStatus = "unreviewed",
): RederivedHomeState {
  const empty: RederivedHomeState = {
    currentStatus: emptyStatus,
    lastVisitedAt: null,
    lastOutcome: null,
    bookedForAt: null,
    lastRepName: null,
    contactName: null,
    contactPhone: null,
    notesSummary: null,
    hvacAge: null,
    hasGas: null,
    heareEligible: null,
    productContext: null,
    solarDisposition: null,
    doorContactObservation: null,
    solarPitchStatus: null,
    homeownerStatus: null,
    hoaStatus: null,
    financingReadiness: null,
    shadeConcern: null,
    propertyType: null,
  };

  if (visits.length === 0) return empty;

  // Sort newest-first by visitedAt
  const sorted = [...visits].sort(
    (a, b) => new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime(),
  );

  const latest = sorted[0];
  const status = outcomeToStatus(latest.outcome);

  // bookedForAt comes from the latest visit's nextActionDate only if outcome is "book"
  const bookedForAt =
    latest.outcome === "book" && latest.nextActionDate
      ? latest.nextActionDate
      : null;

  return {
    currentStatus: status,
    lastVisitedAt: latest.visitedAt,
    lastOutcome: latest.outcome,
    bookedForAt,
    lastRepName: latest.repName,
    contactName: latest.contactName,
    contactPhone: latest.contactPhone,
    notesSummary: latest.notes,
    hvacAge: latest.hvacAge,
    hasGas: latest.hasGas,
    heareEligible: latest.heareEligible ?? "unknown",
    productContext: latest.productContext,
    solarDisposition: latest.solarDisposition,
    doorContactObservation: latest.doorContactObservation,
    solarPitchStatus: latest.solarPitchStatus,
    homeownerStatus: latest.homeownerStatus,
    hoaStatus: latest.hoaStatus,
    financingReadiness: latest.financingReadiness,
    shadeConcern: latest.shadeConcern,
    propertyType: latest.propertyType,
  };
}
