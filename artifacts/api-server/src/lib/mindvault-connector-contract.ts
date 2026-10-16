import { z } from "zod/v4";

export const ROUTE_BLITZER_FIELD_SALES_CONTRACT_VERSION = "route_blitzer_field_sales.v1" as const;
export const ROUTE_BLITZER_SOURCE_SYSTEM = "route_blitzer" as const;
export const CONNECTOR_COMPLETENESS_STATES = ["complete", "partial"] as const;
export const CONNECTOR_SOURCE_STATES = ["source_observed", "pending", "stale", "rejected", "unmapped"] as const;

const nullableDateTime = z.string().datetime({ offset: true }).nullable();
const sourceState = z.enum(CONNECTOR_SOURCE_STATES);
const factReference = z.object({
  source_system: z.literal(ROUTE_BLITZER_SOURCE_SYSTEM),
  source_record_id: z.string().min(1),
  url: z.string().url(),
}).strict();
const correction = z.object({
  identity: z.string().min(1),
  revision: z.number().int().positive(),
  status: z.enum(["original", "corrected"]),
  observed_at: z.string().datetime({ offset: true }),
}).strict();

function validateCorrection(
  factRef: string,
  value: { identity: string; revision: number; status: "original" | "corrected" },
  ctx: z.RefinementCtx,
  path: (string | number)[],
): void {
  if (value.identity !== `${factRef}:revision:${value.revision}`) {
    ctx.addIssue({ code: "custom", message: "correction identity must match fact reference and revision", path: [...path, "identity"] });
  }
}

const memberFact = z.object({
  route_blitzer_member_ref: z.string().regex(/^membership:\d+$/),
  route_blitzer_user_ref: z.string().regex(/^user:\d+$/),
  mapped_mindvault_member_ref: z.string().nullable(),
  role: z.enum(["leader", "manager", "rep"]),
  status: z.enum(["active", "paused", "deactivated"]),
  effective_from: z.string().datetime({ offset: true }),
  effective_to: nullableDateTime,
  source_state: sourceState,
  correction,
  authoritative_source: factReference,
}).strict();

const campaignFact = z.object({
  campaign_ref: z.string().regex(/^campaign:\d+$/),
  campaign_name: z.string().min(1),
  status: z.string().min(1),
  reporting: z.object({ start: z.string().date(), end: z.string().date(), timezone: z.string().min(1) }).strict(),
  approved_product_refs: z.array(z.object({ code: z.string(), role: z.string(), weight: z.number().int() }).strict()),
  territory_refs: z.array(z.object({ type: z.string(), value: z.string(), state_code: z.string().nullable() }).strict()),
  market: z.object({ city: z.string().nullable(), state_code: z.string().nullable() }).strict(),
  readiness: z.object({
    pilot_mode: z.boolean(), territory_source_state: z.enum(["territory_not_loaded", "synthetic", "verified"]),
    scores_hidden: z.boolean(), route_ordering: z.string(), targeting_mode: z.enum(["scored", "unscored_neutral"]).nullable(), built_target_count: z.number().int().nonnegative(),
  }).strict(),
  target_doors_per_rep_day: z.number().int().positive().nullable(),
  selected_member_count: z.number().int().nonnegative(),
  capacity_member_refs: z.array(z.string().regex(/^membership:\d+$/)),
  excluded_capacity_member_refs: z.array(z.string().regex(/^membership:\d+$/)),
  workable_dates: z.array(z.string().date()),
  planned_units: z.number().nonnegative().nullable(),
  observed_units: z.number().nonnegative(),
  capacity_per_day: z.number().nonnegative().nullable(),
  source_freshness: z.string().datetime({ offset: true }),
  source_state: sourceState,
  correction,
  authoritative_source: factReference,
}).strict();

const routeFact = z.object({
  route_ref: z.string().regex(/^route:\d+$/), campaign_ref: z.string().regex(/^campaign:\d+$/).nullable(), territory_ref: z.string().nullable(),
  member_ref: z.string().regex(/^membership:\d+$/).nullable(), route_date: z.string().date(), status: z.string(), planned_stop_count: z.number().int().nonnegative(),
  completion_summary: z.object({ planned_doors: z.number().int().nullable() }).strict(), freshness: z.string().datetime({ offset: true }), source_state: sourceState,
  correction, authoritative_source: factReference,
}).strict();

const visitFact = z.object({
  visit_ref: z.string().regex(/^visit:\d+$/), member_ref: z.string().regex(/^membership:\d+$/), campaign_ref: z.string().regex(/^campaign:\d+$/),
  neighborhood_ref: z.string().regex(/^neighborhood:\d+$/), observed_at: z.string().datetime({ offset: true }), normalized_outcome: z.enum(["not_home", "callback", "book", "not_interested"]),
  callback_at: nullableDateTime, appointment_ref: z.string().regex(/^appointment:\d+$/).nullable(), approved_product_disposition: z.string().nullable(),
  restrictions: z.object({ noAdvertisingMail: z.literal(true) }).strict().optional(),
  source_state: sourceState, correction, authoritative_source: factReference,
}).strict();

const appointmentFact = z.object({
  appointment_ref: z.string().regex(/^appointment:\d+$/), originating_visit_ref: z.string().regex(/^visit:\d+$/).nullable(), setter_member_ref: z.string().regex(/^membership:\d+$/),
  closer_member_ref: z.string().regex(/^membership:\d+$/).nullable(), handoff_acceptance_state: z.enum(["unassigned", "assigned_unconfirmed", "pending", "accepted", "declined"]),
  handoff_preparation_state: z.enum(["unavailable", "pending", "incomplete", "complete"]), state: z.enum(["scheduled", "completed", "cancelled", "no_show", "rescheduled", "closed_won", "lost"]),
  scheduled_at: nullableDateTime, completed_at: nullableDateTime, closed_won_value_cents: z.number().int().nonnegative().nullable(), observed_at: z.string().datetime({ offset: true }),
  deal_ref: z.string().regex(/^deal:\d+$/).nullable(), source_state: sourceState, correction, authoritative_source: factReference,
}).strict();

const attributionFact = z.object({
  appointment_ref: z.string().regex(/^appointment:\d+$/), setter_member_ref: z.string().regex(/^membership:\d+$/), closer_member_ref: z.string().regex(/^membership:\d+$/).nullable(),
  deal_ref: z.string().regex(/^deal:\d+$/).nullable(), setter_preserved_through_close: z.boolean(), closer_preserved_through_close: z.boolean(), source_state: sourceState,
  correction, authoritative_source: factReference,
}).strict();

const dealFact = z.object({
  deal_ref: z.string().regex(/^deal:\d+$/), appointment_ref: z.string().regex(/^appointment:\d+$/), lifecycle_state: z.string(), gross_value_cents: z.number().int().nonnegative(),
  closed_at: nullableDateTime, source_state: sourceState, correction, authoritative_source: factReference,
}).strict();

const jobStageFact = z.object({
  job_stage_ref: z.string().regex(/^job-stage:\d+$/), appointment_ref: z.string().regex(/^appointment:\d+$/), owner_member_ref: z.string().regex(/^membership:\d+$/), stage: z.string(), state: z.string(),
  scheduled_at: nullableDateTime, completed_at: nullableDateTime, outcome: z.string().nullable(), source_state: sourceState, correction, authoritative_source: factReference,
}).strict();

export const ConnectorSnapshotV1Schema = z.object({
  contract_version: z.literal(ROUTE_BLITZER_FIELD_SALES_CONTRACT_VERSION),
  source_system: z.literal(ROUTE_BLITZER_SOURCE_SYSTEM), source_environment: z.string().min(1), source_version: z.string().min(1),
  workspace_ref: z.string().regex(/^workspace:\d+$/), team_ref: z.string().regex(/^team:\d+$/), generated_at: z.string().datetime({ offset: true }), data_as_of: z.string().datetime({ offset: true }),
  requested_window: z.object({ from: z.string().datetime({ offset: true }), to: z.string().datetime({ offset: true }) }).strict(),
  completeness: z.enum(CONNECTOR_COMPLETENESS_STATES), next_cursor: z.string().nullable(),
  continuation: z.object({ supported: z.literal(false), truncated_collections: z.array(z.string()), retry_with_limit_at_most: z.number().int().positive() }).strict(),
  members: z.array(memberFact), campaign_facts: z.array(campaignFact), routes_summary: z.array(routeFact), visit_facts: z.array(visitFact), appointment_facts: z.array(appointmentFact),
  attribution_facts: z.array(attributionFact), deal_facts: z.array(dealFact), job_stage_facts: z.array(jobStageFact),
  authoritative_report: factReference,
  excluded_fields: z.array(z.string()),
}).strict().superRefine((snapshot, ctx) => {
  if (snapshot.completeness === "complete" && snapshot.continuation.truncated_collections.length !== 0) ctx.addIssue({ code: "custom", message: "complete snapshots cannot have truncated collections", path: ["completeness"] });
  if (snapshot.completeness === "partial" && snapshot.continuation.truncated_collections.length === 0) ctx.addIssue({ code: "custom", message: "partial snapshots must name truncated collections", path: ["continuation"] });
  const validateIdentity = (ref: string, reference: { source_record_id: string }, path: (string | number)[]) => {
    if (ref !== reference.source_record_id) ctx.addIssue({ code: "custom", message: "fact and authoritative source identities must match", path });
  };
  const validateFact = (ref: string, fact: { authoritative_source: { source_record_id: string }; correction: z.infer<typeof correction> }, path: (string | number)[]) => {
    validateIdentity(ref, fact.authoritative_source, [...path, "authoritative_source"]);
    validateCorrection(ref, fact.correction, ctx, [...path, "correction"]);
  };
  snapshot.members.forEach((fact, i) => validateFact(fact.route_blitzer_member_ref, fact, ["members", i]));
  snapshot.campaign_facts.forEach((fact, i) => validateFact(fact.campaign_ref, fact, ["campaign_facts", i]));
  snapshot.routes_summary.forEach((fact, i) => validateFact(fact.route_ref, fact, ["routes_summary", i]));
  snapshot.visit_facts.forEach((fact, i) => validateFact(fact.visit_ref, fact, ["visit_facts", i]));
  snapshot.appointment_facts.forEach((fact, i) => validateFact(fact.appointment_ref, fact, ["appointment_facts", i]));
  snapshot.attribution_facts.forEach((fact, i) => validateFact(fact.appointment_ref, fact, ["attribution_facts", i]));
  snapshot.deal_facts.forEach((fact, i) => validateFact(fact.deal_ref, fact, ["deal_facts", i]));
  snapshot.job_stage_facts.forEach((fact, i) => validateFact(fact.job_stage_ref, fact, ["job_stage_facts", i]));
});

export type ConnectorSnapshotV1 = z.infer<typeof ConnectorSnapshotV1Schema>;

export const CONNECTOR_EXCLUDED_FIELDS = [
  "addresses", "credentials", "home_records", "homeowner_contact", "maps", "media", "notes", "recordings", "route_geometry", "transcripts",
] as const;

export function canonicalFactRef(kind: "workspace" | "team" | "membership" | "user" | "campaign" | "route" | "visit" | "appointment" | "deal" | "job-stage" | "neighborhood" | "report", id: number | string): string {
  return `${kind}:${String(id)}`;
}

export function sourceCorrection(kind: string, factRef: string, observedAt: Date, revision = 1, status?: "original" | "corrected") {
  if (!Number.isInteger(revision) || revision < 1) throw new Error("source correction revision must be a positive integer");
  void kind;
  return { identity: `${factRef}:revision:${revision}`, revision, status: status ?? (revision > 1 ? "corrected" as const : "original" as const), observed_at: observedAt.toISOString() };
}
