import crypto from "node:crypto";
import { z } from "zod/v4";
import { credentialMatches } from "./mindvault-connector";
import type { KnowledgePromotionEnvelope } from "./knowledge-capture";

export const KNOWLEDGE_TRANSFER_SCOPE = "field_sales.knowledge:submit" as const;
const TransferConfigSchema = z.object({
  id: z.string().min(1).max(120),
  credential_hash: z.string().regex(/^[a-f0-9]{64}$/i),
  endpoint: z.string().url(),
  workspace_id: z.number().int().positive(),
  team_id: z.number().int().positive(),
  target_corpus: z.string().min(1).max(160),
  status: z.enum(["active", "revoked", "expired"]),
  source_environment: z.string().min(1).max(80),
  source_version: z.string().min(1).max(160),
  max_payload_bytes: z.number().int().min(1024).max(2 * 1024 * 1024).default(512 * 1024),
});

type TransferConfig = z.infer<typeof TransferConfigSchema>;

export type TransferResult = {
  status: "received" | "in_review";
  reference: string | null;
  correlationId: string;
};

export function parseKnowledgeTransferConfig(raw = process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_JSON ?? ""): { configured: boolean; config: TransferConfig | null } {
  if (!raw.trim()) return { configured: false, config: null };
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Knowledge transfer configuration must be an object");
  return { configured: true, config: TransferConfigSchema.parse(parsed) };
}

export function knowledgeTransferEnabled(): boolean {
  return ["1", "true", "yes", "on"].includes((process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_ENABLED ?? "false").toLowerCase());
}

export function knowledgeTransferPayloadBytes(envelope: KnowledgePromotionEnvelope): number {
  return Buffer.byteLength(JSON.stringify(envelope), "utf8");
}

export function validateKnowledgeTransferEnvelope(envelope: KnowledgePromotionEnvelope, config: TransferConfig): void {
  if (envelope.workspace_ref !== `workspace:${config.workspace_id}` || envelope.team_ref !== `team:${config.team_id}`) throw new Error("Knowledge transfer mapping rejected");
  if (envelope.target_corpus !== config.target_corpus) throw new Error("Knowledge transfer corpus mapping rejected");
  if (knowledgeTransferPayloadBytes(envelope) > config.max_payload_bytes) throw new Error("Knowledge transfer payload exceeds configured maximum");
}

export async function submitKnowledgeToMindVault(envelope: KnowledgePromotionEnvelope): Promise<TransferResult> {
  if (!knowledgeTransferEnabled()) throw new Error("MindVault knowledge transfer is disabled");
  const { config } = parseKnowledgeTransferConfig();
  if (!config || config.status !== "active") throw new Error("MindVault knowledge transfer is not configured");
  const token = process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_TOKEN ?? "";
  if (!token || !credentialMatches(token, config.credential_hash)) throw new Error("MindVault knowledge transfer credential is not configured");
  validateKnowledgeTransferEnvelope(envelope, config);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(`${config.endpoint.replace(/\/$/, "")}/api/integrations/mindvault/v1/knowledge/submissions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Request-ID": envelope.correlation_id,
        "X-Integration-Scope": KNOWLEDGE_TRANSFER_SCOPE,
        "Idempotency-Key": envelope.idempotency_key,
      },
      body: JSON.stringify(envelope),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`MindVault knowledge receiver rejected submission (${response.status})`);
    const payload = await response.json().catch(() => ({})) as { status?: unknown; reference?: unknown };
    return {
      status: payload.status === "in_review" ? "in_review" : "received",
      reference: typeof payload.reference === "string" ? payload.reference : null,
      correlationId: envelope.correlation_id,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function makeTransferIdempotencyKey(captureId: number, revision: number): string {
  return `route-blitzer-knowledge:${captureId}:v${revision}`;
}

export function hashTransferEnvelope(envelope: KnowledgePromotionEnvelope): string {
  return crypto.createHash("sha256").update(JSON.stringify(envelope), "utf8").digest("hex");
}
