export type VisitOutcome = "answered" | "not_home" | "callback" | "sale" | "book" | "not_interested";
export type HomeCurrentStatus = "to_knock" | "retry_not_home" | "callback_due" | "booked" | "not_interested";
export type HomeTaskType = "callback" | "appointment";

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
    case "answered":
      return {
        normalizedAddress,
        currentStatus: "to_knock",
        bookedForAt: null,
        taskToCreate: null,
      };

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

    case "sale":
      return {
        normalizedAddress,
        currentStatus: "booked",
        bookedForAt: nextActionDate,
        taskToCreate: nextActionDate
          ? {
              taskType: "appointment",
              title: "Booked appointment",
              dueAt: nextActionDate,
              details: null,
            }
          : null,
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

export function outcomeToStatus(outcome: string): HomeCurrentStatus {
  switch (outcome) {
    case "sale":
    case "book":
      return "booked";
    case "callback":
      return "callback_due";
    case "not_interested":
      return "not_interested";
    case "not_home":
      return "retry_not_home";
    default:
      return "to_knock";
  }
}

export interface VisitRowForRederive {
  outcome: string;
  visitedAt: Date;
  nextActionDate: Date | null;
  repName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  notes: string | null;
  hvacAge: string | null;
  hasGas: boolean | null;
  heareEligible: string | null;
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
}

export function rederiveHomeState(visits: VisitRowForRederive[]): RederivedHomeState {
  const empty: RederivedHomeState = {
    currentStatus: "to_knock",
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
  };

  if (visits.length === 0) return empty;

  const sorted = [...visits].sort(
    (a, b) => new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime(),
  );
  const latest = sorted[0];

  return {
    currentStatus: outcomeToStatus(latest.outcome),
    lastVisitedAt: latest.visitedAt,
    lastOutcome: latest.outcome,
    bookedForAt: latest.outcome === "sale" || latest.outcome === "book" ? latest.nextActionDate : null,
    lastRepName: latest.repName,
    contactName: latest.contactName,
    contactPhone: latest.contactPhone,
    notesSummary: latest.notes,
    hvacAge: latest.hvacAge,
    hasGas: latest.hasGas,
    heareEligible: latest.heareEligible ?? "unknown",
  };
}
