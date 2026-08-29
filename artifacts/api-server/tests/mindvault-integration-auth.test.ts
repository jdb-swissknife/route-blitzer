import assert from "node:assert/strict";
import { describe, it, afterEach } from "node:test";
import {
  credentialMatches,
  hashIntegrationCredential,
  parseMindVaultIntegrationConfig,
} from "../src/lib/mindvault-connector";
import { ConnectorRateLimiter, requireMindVaultIntegration, resetMindVaultConnectorLimiters } from "../src/middlewares/mindvault-integration-auth";

const credential = "synthetic-connector-credential-2026";
const baseConfig = (overrides: Record<string, unknown> = {}) => JSON.stringify([{
  id: "synthetic-mindvault-connector",
  credential_hash: hashIntegrationCredential(credential),
  status: "active",
  workspace_id: 101,
  team_id: 202,
  member_ids: [303],
  scopes: ["field_sales.snapshot:read", "field_sales.health:read"],
  source_environment: "isolated-synthetic",
  source_version: "synthetic-route-blitzer.v1",
  source_base_url: "http://127.0.0.1:8099",
  created_at: "2026-08-18T00:00:00Z",
  owner_ref: "owner:synthetic-test",
  audit_ref: "audit:synthetic-test",
  ...overrides,
}]);

type MockResponse = {
  statusCode: number;
  body: unknown;
  headers: Map<string, string>;
  status: (code: number) => MockResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string | number) => void;
  getHeader: (name: string) => string | undefined;
  once: (event: string, listener: () => void) => void;
};
function request(overrides: Record<string, unknown> = {}) {
  const headers = new Map(Object.entries((overrides.headers ?? {}) as Record<string, string>).map(([key, value]) => [key.toLowerCase(), value]));
  const req = {
    query: {},
    id: "synthetic-request",
    get(name: string) { return headers.get(name.toLowerCase()); },
    ...overrides,
  } as any;
  const res: MockResponse = {
    statusCode: 200,
    body: null,
    headers: new Map(),
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; },
    setHeader(name, value) { this.headers.set(name.toLowerCase(), String(value)); },
    getHeader(name) { return this.headers.get(name.toLowerCase()); },
    once() { /* no response lifecycle in this unit mock */ },
  };
  return { req, res };
}

function run(scope: "field_sales.snapshot:read" | "field_sales.health:read", env: string | undefined, overrides: Record<string, unknown> = {}) {
  if (env === undefined) delete process.env.ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON;
  else process.env.ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON = env;
  const { req, res } = request({ headers: { authorization: `Bearer ${credential}`, "x-request-id": "synthetic-correlation" }, ...overrides });
  let called = false;
  requireMindVaultIntegration(scope)(req, res as any, () => { called = true; });
  return { req, res, called };
}

afterEach(() => { delete process.env.ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON; resetMindVaultConnectorLimiters(); });

describe("MindVault connector integration authentication", () => {
  it("hashes credentials and uses constant-time-equivalent matching", () => {
    const hash = hashIntegrationCredential(credential);
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(credentialMatches(credential, hash), true);
    assert.equal(credentialMatches("different-synthetic-credential", hash), false);
  });

  it("accepts a valid scoped credential and attaches only server-owned context", () => {
    const result = run("field_sales.snapshot:read", baseConfig());
    assert.equal(result.called, true);
    assert.equal(result.req.mindVaultIntegration.workspaceId, 101);
    assert.equal(result.req.mindVaultIntegration.teamId, 202);
    assert.deepEqual(result.req.mindVaultIntegration.memberIds, [303]);
    assert.equal(result.req.mindVaultIntegration.requestId, "synthetic-correlation");
    assert.equal(result.res.headers.get("cache-control"), "no-store, no-cache, must-revalidate, proxy-revalidate");
  });

  it("enforces configured rate and concurrency limits", () => {
    const limiter = new ConnectorRateLimiter(1, 1);
    const lease = limiter.tryAcquire(10_000);
    assert.ok(lease);
    assert.equal(limiter.tryAcquire(10_001), null, "concurrency/rate must reject the second request");
    lease.release();
    assert.equal(limiter.tryAcquire(10_002), null, "rate window must remain enforced after release");
    assert.ok(limiter.tryAcquire(70_001));
  });

  it("rejects missing, malformed, invalid, revoked, expired, and disabled credentials", () => {
    const missing = request();
    process.env.ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON = baseConfig();
    requireMindVaultIntegration("field_sales.health:read")(missing.req, missing.res as any, () => assert.fail("missing auth must not continue"));
    assert.equal(missing.res.statusCode, 401);

    const malformed = run("field_sales.health:read", baseConfig(), { headers: { authorization: "Basic malformed" } });
    assert.equal(malformed.res.statusCode, 401);

    const invalid = run("field_sales.health:read", baseConfig(), { headers: { authorization: "Bearer invalid-synthetic-credential" } });
    assert.equal(invalid.res.statusCode, 401);

    const revoked = run("field_sales.health:read", baseConfig({ status: "revoked" }));
    assert.equal(revoked.res.statusCode, 401);

    const expired = run("field_sales.health:read", baseConfig({ expires_at: "2020-01-01T00:00:00Z" }));
    assert.equal(expired.res.statusCode, 401);

    const disabled = run("field_sales.health:read", undefined);
    assert.equal(disabled.res.statusCode, 503);
    assert.equal((disabled.res.body as { code: string }).code, "CONNECTOR_DISABLED");
  });

  it("rejects wrong scope and unsafe server mapping", () => {
    const wrongScope = run("field_sales.snapshot:read", baseConfig({ scopes: ["field_sales.health:read"] }));
    assert.equal(wrongScope.res.statusCode, 403);
    assert.equal((wrongScope.res.body as { code: string }).code, "INTEGRATION_SCOPE_DENIED");

    const missingMapping = run("field_sales.health:read", baseConfig({ member_ids: [] }));
    assert.equal(missingMapping.res.statusCode, 503);

    const browserOverride = run("field_sales.health:read", baseConfig(), { query: { teamId: "999" } });
    assert.equal(browserOverride.res.statusCode, 403);
    assert.equal((browserOverride.res.body as { code: string }).code, "INTEGRATION_SCOPE_VIOLATION");
  });

  it("does not put credential material in an auth error response", () => {
    const result = run("field_sales.health:read", baseConfig(), { headers: { authorization: `Bearer ${credential} extra` } });
    assert.equal(result.res.statusCode, 401);
    assert.doesNotMatch(JSON.stringify(result.res.body), new RegExp(credential));
  });

  it("parses duplicate integration IDs as invalid configuration", () => {
    assert.throws(() => parseMindVaultIntegrationConfig(`${baseConfig()}\n${baseConfig()}`.replace(/^\[/, "[").replace(/\]\n\[/, ",").replace(/\]$/, "]")), /unique/);
  });

  it("rejects insecure or credential-bearing source base URLs", () => {
    const insecure = baseConfig().replace("http://127.0.0.1:8099", "http://route-erica.trustmvs.com");
    assert.throws(() => parseMindVaultIntegrationConfig(insecure), /HTTPS/);
    const embeddedCredential = baseConfig().replace("http://127.0.0.1:8099", "https://user:password@route-erica.trustmvs.com");
    assert.throws(() => parseMindVaultIntegrationConfig(embeddedCredential), /embedded credentials/);
  });
});
