import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { fieldAddressUrl, validFieldAddress } from "../../../lib/field-address";
import { locateFieldAddress, AddressLocationError } from "../src/lib/field-address-location";
import { fieldAddressRouter } from "../src/routes/field-address-location";
import { allowedParcelUrl, createParcelEgressGuard } from "../src/lib/parcel-egress-policy";

const input = { street: "123 Fictional Ln", city: "Atlanta", zip: "30303" };
const match = { matchedAddress: "123 FICTIONAL LN, ATLANTA, GA, 30303", addressComponents: { state: "GA", zip: "30303" }, coordinates: { y: 33.75, x: -84.39 } };
const result = (matches: unknown[] = [match]) => Response.json({ result: { addressMatches: matches } });
const flags = { pilot: true, rehearsal: false, parcel: true, chatham: false };

test("address input requires numbered street and city, ZIP optional; only explicit fields leave the server", () => {
  assert.equal(validFieldAddress(input), true);
  for (const street of ["", "Fictional Ln", "PO Box 123", "123\nFictional Ln", "123 <script>", "123 " + "x".repeat(161)]) assert.equal(validFieldAddress({ ...input, street }), false);
  for (const city of ["", "A", "Atlanta\n", "https://evil.test"]) assert.equal(validFieldAddress({ ...input, city }), false);
  for (const zip of ["3030", "303030", "30303-1234", "ABCDE", "30303\n"]) assert.equal(validFieldAddress({ ...input, zip }), false);
  const url = fieldAddressUrl({ ...input, campaignId: 99 } as typeof input);
  assert.equal(url.searchParams.get("state"), "GA");
  assert.equal(url.searchParams.has("campaignId"), false);
  assert.equal([...url.searchParams].length, 6);
  for (const zip of [undefined, ""]) {
    assert.equal(validFieldAddress({ ...input, zip }), true);
    const noZip = fieldAddressUrl({ ...input, zip });
    assert.equal(noZip.searchParams.has("zip"), false);
    assert.equal([...noZip.searchParams].length, 5);
  }
});
test("ZIP-free Census lookup still requires one Georgia match with the exact house number", async () => {
  for (const zip of [undefined, ""]) {
    const noZip = { ...input, zip };
    const actual = await locateFieldAddress(noZip, async url => {
      assert.equal(new URL(String(url)).searchParams.has("zip"), false);
      return result();
    });
    assert.equal(actual.matchedAddress, match.matchedAddress);
    await assert.rejects(locateFieldAddress(noZip, async () => result([match, match])), (e: any) => e.status === 409);
    await assert.rejects(locateFieldAddress(noZip, async () => result([{ ...match, addressComponents: { state: "AL" } }])), (e: any) => e.status === 404);
    await assert.rejects(locateFieldAddress(noZip, async () => result([{ ...match, matchedAddress: "124 FICTIONAL LN" }])), (e: any) => e.status === 404);
  }
});
test("single valid Census Georgia match is map orientation only, without a signed parcel or visit", async () => {
  const actual = await locateFieldAddress(input, async (url, init) => {
    assert.equal(String(url), String(fieldAddressUrl(input)));
    assert.equal(init?.redirect, "error"); assert.ok(init?.signal);
    return result();
  });
  assert.deepEqual(actual, { latitude: 33.75, longitude: -84.39, matchedAddress: match.matchedAddress, source: "census" });
  assert.equal("confirmationToken" in actual, false);
});
test("no match, wrong state/ZIP/number, invalid/outside point and ambiguous matches fail closed", async () => {
  for (const matches of [[], [{ ...match, addressComponents: { state: "AL", zip: "30303" } }], [{ ...match, addressComponents: { state: "GA", zip: "99999" } }], [{ ...match, matchedAddress: "124 FICTIONAL LN" }], [{ ...match, coordinates: { x: -93, y: 44 } }], [{ ...match, coordinates: { x: "-84.39", y: 33.75 } }], [{ ...match, coordinates: { x: -84.39, y: null } }]]) {
    await assert.rejects(locateFieldAddress(input, async () => result(matches)), (e: any) => e instanceof AddressLocationError && e.status === 404);
  }
  await assert.rejects(locateFieldAddress(input, async () => result([match, match])), (e: any) => e.status === 409);
});
test("provider failure and malformed replies return honest errors, not invented coordinates", async () => {
  for (const fetcher of [async () => { throw new Error("timeout"); }, async () => new Response("down", { status: 503 }), async () => new Response("not JSON"), async () => Response.json({ result: {} })]) {
    await assert.rejects(locateFieldAddress(input, fetcher), (e: any) => e.status === 502);
  }
});
test("egress permits only precise Georgia Census address queries in flagged pilot; no general geocoder or redirects", async () => {
  const url = fieldAddressUrl(input);
  assert.ok(allowedParcelUrl(url, undefined, flags));
  assert.ok(allowedParcelUrl(fieldAddressUrl({ ...input, zip: "" }), undefined, flags));
  const badZip = fieldAddressUrl({ ...input, zip: "" });badZip.searchParams.set("zip", "3030");
  assert.equal(allowedParcelUrl(badZip, undefined, flags), undefined);
  const missingCity = fieldAddressUrl({ ...input, zip: "" });missingCity.searchParams.delete("city");
  assert.equal(allowedParcelUrl(missingCity, undefined, flags), undefined);
  for (const disabled of [{ ...flags, pilot: false }, { ...flags, rehearsal: true }, { ...flags, parcel: false }]) assert.equal(allowedParcelUrl(url, undefined, disabled), undefined);
  for (const mutate of [(u: URL) => u.searchParams.set("state", "AL"), (u: URL) => u.searchParams.set("street", "Atlanta"), (u: URL) => u.searchParams.set("format", "jsonp"), (u: URL) => u.searchParams.set("benchmark", "Other"), (u: URL) => u.searchParams.append("zip", "30303"), (u: URL) => u.searchParams.set("callback", "x"), (u: URL) => { u.hostname = "geocoding.geo.census.gov.evil.test"; }, (u: URL) => { u.pathname = "/geocoder/locations/onelineaddress"; }, (u: URL) => { u.protocol = "http:"; }, (u: URL) => { u.port = "8443"; }]) {
    const altered = new URL(url); mutate(altered); assert.equal(allowedParcelUrl(altered, undefined, flags), undefined);
  }
  assert.equal(allowedParcelUrl(url, { method: "POST" }, flags), undefined);
  let calls = 0;
  const guard = createParcelEgressGuard(async (u, init) => {
    calls++; assert.equal(init?.redirect, "error");
    assert.equal(guard.socketAllowed({ host: new URL(String(u)).hostname, port: 443 }), true);
    assert.equal(guard.socketAllowed({ host: "127.0.0.1", port: 443 }), false);
    return result();
  }, () => flags, "/tmp/address-test/.s.PGSQL.5432");
  await guard.fetch(url, { redirect: "follow" });
  assert.equal(guard.socketAllowed({ host: url.hostname, port: 443 }), false);
  await assert.rejects(guard.fetch("https://nominatim.openstreetmap.org/search?q=Atlanta"));
  assert.equal(calls, 1);
});
test("HTTP route validates, authorizes campaign before provider calls, keeps output private and rate limits", async () => {
  let authorized = true, calls = 0;
  const app = express(); app.use(express.json());
  // Explicitly synthetic authentication/campaign authorization, no database.
  app.use((req, _res, next) => { if (!req.get('x-fictional-anonymous')) (req as typeof req & {userId?:number}).userId = 1; next(); });
  app.use(fieldAddressRouter(async (_req, campaignId) => authorized && campaignId === 1, async () => { calls++; return result(); }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address(); assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/field-capture/address-location`;
  const post = (body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    assert.equal((await fetch(url, {method:'POST',headers:{'Content-Type':'application/json','x-fictional-anonymous':'yes'},body:JSON.stringify({...input,campaignId:1})})).status,404);
    assert.equal((await post({ ...input, campaignId: 1, latitude: 33.75 })).status, 400);
    assert.equal((await post({ ...input, campaignId: 2 })).status, 404);
    authorized = false; assert.equal((await post({ ...input, campaignId: 1 })).status, 404);
    assert.equal(calls, 0); authorized = true;
    for (let i = 0; i < 10; i++) {
      const response = await post({ ...input, zip: i === 0 ? undefined : i === 1 ? "" : input.zip, campaignId: 1 }); assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal((await response.json()).source, "census");
    }
    assert.equal((await post({ ...input, campaignId: 1 })).status, 429);
    assert.equal(calls, 10);
  } finally { await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())); }
});
