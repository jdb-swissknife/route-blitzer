import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BROWSER_SCOPE_SELECTOR_KEYS, sourceReference } from "../src/lib/mindvault-connector";
import { parseWindow } from "../src/routes/mindvault-integration";

describe("MindVault connector v1 contract helpers", () => {
  it("accepts bounded reporting windows and rejects unbounded or malformed ranges", () => {
    const valid = parseWindow({ from: "2026-08-18T00:00:00Z", to: "2026-08-19T00:00:00Z", limit: "50" });
    assert.equal("error" in valid, false);
    assert.equal((valid as { limit: number }).limit, 50);

    assert.match(String((parseWindow({ from: "not-a-date" }) as { error: string }).error), /valid/);
    assert.match(String((parseWindow({ from: "2026-08-01T00:00:00Z", to: "2026-09-02T00:00:00Z" }) as { error: string }).error), /31 days/);
    assert.match(String((parseWindow({ limit: "501" }) as { error: string }).error), /500/);
  });

  it("builds source links only from server-owned relative paths", () => {
    const context = {
      sourceBaseUrl: "https://route.example.test",
    } as any;
    assert.deepEqual(sourceReference(context, "/appointments/12", "12"), {
      source_system: "route_blitzer",
      source_record_id: "12",
      url: "https://route.example.test/appointments/12",
    });
    assert.throws(() => sourceReference(context, "https://other.example.test/12", "12"));
    assert.throws(() => sourceReference(context, "/../private", "12"));
  });

  it("reserves browser-controlled tenant, member, source, and identity selectors", () => {
    for (const key of ["workspaceId", "teamId", "memberId", "repName", "sourceVersion", "sourceUrl"]) {
      assert.equal(BROWSER_SCOPE_SELECTOR_KEYS.has(key), true, `${key} must be rejected as an authorization input`);
    }
  });
});
