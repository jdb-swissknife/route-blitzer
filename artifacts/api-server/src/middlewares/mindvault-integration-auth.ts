import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger";
import {
  BROWSER_SCOPE_SELECTOR_KEYS,
  credentialMatches,
  hasScope,
  integrationContext,
  isExpired,
  parseMindVaultIntegrationConfig,
  type IntegrationRequestContext,
  type MindVaultScope,
} from "../lib/mindvault-connector";
import { setConnectorNoStore } from "../lib/mindvault-connector-http";
import { performance } from "node:perf_hooks";

declare global {
  namespace Express {
    interface Request {
      mindVaultIntegration?: IntegrationRequestContext;
    }
  }
}

function requestId(req: Request): string {
  const supplied = req.get("x-request-id")?.trim();
  return supplied && supplied.length <= 128 ? supplied : String(req.id ?? "connector-request");
}

function fail(req: Request, res: Response, status: number, code: string, error: string): void {
  logger.warn({ requestId: requestId(req), method: req.method, endpoint: req.path, statusCode: status, code }, "MindVault connector request rejected");
  res.status(status).json({ error, code });
}

type LimiterLease = { release: () => void };

/** A process-local backstop; production must also enforce equivalent limits at the approved edge. */
export class ConnectorRateLimiter {
  private readonly timestamps: number[] = [];
  private inFlight = 0;

  constructor(private readonly perMinute: number, private readonly concurrency: number) {}

  tryAcquire(now = Date.now()): LimiterLease | null {
    while (this.timestamps.length > 0 && this.timestamps[0] <= now - 60_000) this.timestamps.shift();
    if (this.timestamps.length >= this.perMinute || this.inFlight >= this.concurrency) return null;
    this.timestamps.push(now);
    this.inFlight += 1;
    let released = false;
    return {
      release: () => {
        if (!released) {
          released = true;
          this.inFlight = Math.max(0, this.inFlight - 1);
        }
      },
    };
  }
}

const limiterRegistry = new Map<string, ConnectorRateLimiter>();

function limiterFor(context: IntegrationRequestContext): ConnectorRateLimiter {
  const key = `${context.integrationId}:${context.rateLimitPerMinute}:${context.concurrencyLimit}`;
  let limiter = limiterRegistry.get(key);
  if (!limiter) {
    limiter = new ConnectorRateLimiter(context.rateLimitPerMinute, context.concurrencyLimit);
    limiterRegistry.set(key, limiter);
  }
  return limiter;
}

export function resetMindVaultConnectorLimiters(): void {
  limiterRegistry.clear();
}

function resultClass(statusCode: number): "success" | "client_error" | "server_error" {
  if (statusCode >= 500) return "server_error";
  if (statusCode >= 400) return "client_error";
  return "success";
}

async function persistAccessAudit(context: IntegrationRequestContext, scope: MindVaultScope, req: Request, res: Response, startedAt: number): Promise<void> {
  // Unit tests and disabled local setups do not have a database. Deployed
  // connector reads have DATABASE_URL and therefore use the durable table.
  if (!process.env.DATABASE_URL) return;
  try {
    const { db, mindvaultConnectorAccessEventsTable } = await import("@workspace/db");
    const rawBytes = res.getHeader("content-length");
    const responseBytes = typeof rawBytes === "number" ? rawBytes : typeof rawBytes === "string" ? Number(rawBytes) : null;
    await db.insert(mindvaultConnectorAccessEventsTable).values({
      integrationId: context.integrationId,
      workspaceId: context.workspaceId,
      teamId: context.teamId,
      memberRefs: context.memberIds.map((id) => `membership:${id}`),
      endpoint: `${req.method} ${req.path}`,
      scope,
      requestId: context.requestId,
      resultClass: resultClass(res.statusCode),
      statusCode: res.statusCode,
      responseBytes: Number.isFinite(responseBytes) ? responseBytes : null,
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    });
  } catch (error) {
    // Audit failure must be visible and must not turn a completed read into a
    // payload/error leak. No request or response body is logged.
    logger.error({ err: error, integrationId: context.integrationId, requestId: context.requestId }, "MindVault connector access audit persistence failed");
  }
}

function attachAccessAudit(context: IntegrationRequestContext, scope: MindVaultScope, req: Request, res: Response, startedAt: number): void {
  let recorded = false;
  const record = () => {
    if (recorded) return;
    recorded = true;
    void persistAccessAudit(context, scope, req, res, startedAt);
  };
  res.once("finish", record);
  res.once("close", record);
}

export function requireMindVaultIntegration(scope: MindVaultScope) {
  return (req: Request, res: Response, next: NextFunction): void => {
    setConnectorNoStore(res);
    const startedAt = performance.now();
    let parsed: ReturnType<typeof parseMindVaultIntegrationConfig>;
    try {
      parsed = parseMindVaultIntegrationConfig();
    } catch {
      fail(req, res, 503, "CONNECTOR_DISABLED", "Field Sales Connector is disabled");
      return;
    }
    if (!parsed.configured) {
      fail(req, res, 503, "CONNECTOR_DISABLED", "Field Sales Connector is disabled");
      return;
    }

    for (const key of Object.keys(req.query)) {
      if (BROWSER_SCOPE_SELECTOR_KEYS.has(key)) {
        fail(req, res, 403, "INTEGRATION_SCOPE_VIOLATION", "Authorization scope is server-owned");
        return;
      }
    }

    const authorization = req.get("authorization");
    if (!authorization || !authorization.startsWith("Bearer ")) {
      fail(req, res, 401, "INTEGRATION_AUTH_REQUIRED", "Integration authentication required");
      return;
    }
    const credential = authorization.slice("Bearer ".length).trim();
    if (!credential || /\s/.test(credential) || credential.length > 4096) {
      fail(req, res, 401, "INTEGRATION_AUTH_INVALID", "Invalid integration credential");
      return;
    }

    const config = parsed.integrations.find((candidate) => credentialMatches(credential, candidate.credential_hash));
    if (!config || config.status !== "active" || isExpired(config)) {
      fail(req, res, 401, "INTEGRATION_AUTH_INVALID", "Invalid integration credential");
      return;
    }
    const context = integrationContext(config, requestId(req));
    if (!hasScope(context, scope)) {
      fail(req, res, 403, "INTEGRATION_SCOPE_DENIED", "Integration scope is not enabled");
      return;
    }

    const lease = limiterFor(context).tryAcquire();
    if (!lease) {
      res.setHeader("Retry-After", "60");
      fail(req, res, 429, "INTEGRATION_RATE_LIMITED", "Connector rate or concurrency limit reached");
      return;
    }
    req.mindVaultIntegration = context;
    attachAccessAudit(context, scope, req, res, startedAt);
    const release = () => lease.release();
    res.once("finish", release);
    res.once("close", release);
    // Deliberately log only non-secret correlation metadata. Credential hashes,
    // bearer values, and browser selectors never enter the log object.
    logger.info({ integrationId: context.integrationId, requestId: context.requestId, scope }, "MindVault connector request authorized");
    next();
  };
}
