import crypto from "node:crypto";
import { z } from "zod/v4";
import { ROUTE_BLITZER_FIELD_SALES_CONTRACT_VERSION } from "./mindvault-connector-contract";

export const MINDVAULT_SCOPES = [
  "field_sales.snapshot:read",
  "field_sales.health:read",
] as const;
export type MindVaultScope = (typeof MINDVAULT_SCOPES)[number];

const IntegrationConfigSchema = z.object({
  id: z.string().min(1).max(120),
  credential_hash: z.string().regex(/^[a-f0-9]{64}$/i),
  status: z.enum(["active", "revoked", "expired"]),
  workspace_id: z.number().int().positive(),
  team_id: z.number().int().positive(),
  member_ids: z.array(z.number().int().positive()).min(1).max(100),
  scopes: z.array(z.enum(MINDVAULT_SCOPES)).min(1),
  source_environment: z.string().min(1).max(80),
  source_version: z.string().min(1).max(160),
  source_base_url: z.string().url(),
  created_at: z.string().datetime({ offset: true }),
  rotated_at: z.string().datetime({ offset: true }).nullable().optional(),
  revoked_at: z.string().datetime({ offset: true }).nullable().optional(),
  expires_at: z.string().datetime({ offset: true }).nullable().optional(),
  owner_ref: z.string().min(1).max(160),
  audit_ref: z.string().min(1).max(160),
  // These are owner-approved per-integration safeguards. Defaults preserve the
  // isolated-test contract while making the limits explicit in production
  // configuration rather than relying on proxy defaults.
  rate_limit_per_minute: z.number().int().min(1).max(600).default(60),
  concurrency_limit: z.number().int().min(1).max(32).default(4),
}).superRefine((value, ctx) => {
  const uniqueMembers = new Set(value.member_ids);
  if (uniqueMembers.size !== value.member_ids.length) {
    ctx.addIssue({ code: "custom", message: "member_ids must be unique", path: ["member_ids"] });
  }
  try {
    const url = new URL(value.source_base_url);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.username || url.password || (url.protocol !== "https:" && !localHttp)) {
      ctx.addIssue({ code: "custom", message: "source_base_url must be HTTPS or local HTTP without embedded credentials", path: ["source_base_url"] });
    }
  } catch {
    ctx.addIssue({ code: "custom", message: "source_base_url is invalid", path: ["source_base_url"] });
  }
});

export type MindVaultIntegrationConfig = z.infer<typeof IntegrationConfigSchema>;

export type IntegrationRequestContext = {
  integrationId: string;
  workspaceId: number;
  teamId: number;
  memberIds: number[];
  scopes: MindVaultScope[];
  sourceEnvironment: string;
  sourceVersion: string;
  sourceBaseUrl: string;
  ownerRef: string;
  auditRef: string;
  rateLimitPerMinute: number;
  concurrencyLimit: number;
  requestId: string;
};

export const CONNECTOR_CONTRACT_VERSION = ROUTE_BLITZER_FIELD_SALES_CONTRACT_VERSION;

export function parseMindVaultIntegrationConfig(raw = process.env.ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON ?? ""):
  { integrations: MindVaultIntegrationConfig[]; configured: boolean } {
  if (!raw.trim()) return { integrations: [], configured: false };
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed)) throw new Error("Route Blitzer connector configuration must be an array");
  const integrations = parsed.map((item) => IntegrationConfigSchema.parse(item));
  const ids = new Set<string>();
  for (const integration of integrations) {
    if (ids.has(integration.id)) throw new Error("Route Blitzer connector integration IDs must be unique");
    ids.add(integration.id);
    const scopes = new Set(integration.scopes);
    if (![...scopes].every((scope) => MINDVAULT_SCOPES.includes(scope))) {
      throw new Error("Route Blitzer connector contains an unsupported scope");
    }
  }
  return { integrations, configured: integrations.length > 0 };
}

export function hashIntegrationCredential(credential: string): string {
  return crypto.createHash("sha256").update(credential, "utf8").digest("hex");
}

export function credentialMatches(credential: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashIntegrationCredential(credential), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function integrationContext(config: MindVaultIntegrationConfig, requestId: string): IntegrationRequestContext {
  return {
    integrationId: config.id,
    workspaceId: config.workspace_id,
    teamId: config.team_id,
    memberIds: [...config.member_ids],
    scopes: [...config.scopes],
    sourceEnvironment: config.source_environment,
    sourceVersion: config.source_version,
    sourceBaseUrl: config.source_base_url.replace(/\/$/, ""),
    ownerRef: config.owner_ref,
    auditRef: config.audit_ref,
    rateLimitPerMinute: config.rate_limit_per_minute,
    concurrencyLimit: config.concurrency_limit,
    requestId,
  };
}

export function hasScope(context: IntegrationRequestContext, scope: MindVaultScope): boolean {
  return context.scopes.includes(scope);
}

export function sourceReference(context: IntegrationRequestContext, path: string, sourceRecordId: string) {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("..") || !sourceRecordId) {
    throw new Error("Invalid server-built source reference");
  }
  return {
    source_system: "route_blitzer",
    source_record_id: sourceRecordId,
    url: `${context.sourceBaseUrl}${path}`,
  };
}

export function isExpired(config: MindVaultIntegrationConfig, now = new Date()): boolean {
  return !!config.expires_at && new Date(config.expires_at).getTime() <= now.getTime();
}

export const BROWSER_SCOPE_SELECTOR_KEYS = new Set([
  "workspace",
  "workspaceId",
  "team",
  "teamId",
  "member",
  "memberId",
  "teamMembershipId",
  "campaign",
  "campaignId",
  "campaignRef",
  "repName",
  "source",
  "sourceUrl",
  "sourceVersion",
]);
