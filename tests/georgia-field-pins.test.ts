import test from "node:test";
import assert from "node:assert/strict";
import { fieldPropertyKey } from "../lib/field-presence";
import {
  fieldPins,
  addressFieldPin,
  hasOpenVisitFlag,
  type FieldPin,
} from "../artifacts/sales-outreach/src/lib/field-pins";
import type { HomeRecord } from "../artifacts/sales-outreach/src/lib/api";
const parcel = {
    countyId: "fulton_ga",
    source: "fulton_arcgis",
    parcelId: " exact-ID ",
    completeAddress: "123 TEST ST, Atlanta, GA 30303",
  } as const,
  key = fieldPropertyKey(parcel);
const home = {
  id: 1,
  parcelIdentity: key,
  latitude: 33.75,
  longitude: -84.39,
  fullAddress: parcel.completeAddress,
  currentStatus: "retry_not_home",
  lastVisitedAt: "2026-10-09T14:00:00Z",
} as HomeRecord;
const presence = {
  id: "lease",
  userId: 1,
  campaignId: 1,
  repName: "Rep",
  parcelKey: key,
  lat: 33.75001,
  lng: -84.39001,
  address: parcel.completeAddress,
  expiresAt: 100,
};
const focus: FieldPin = {
  key,
  lat: 33.75,
  lng: -84.39,
  address: parcel.completeAddress,
  status: "unvisited",
  active: true,
  kind: "provisional",
  action: "Open visit",
};
test("property identity preserves literal IDs and does not depend on tap coordinates or tokens", () => {
  assert.equal(
    key,
    JSON.stringify(["fulton_ga", "fulton_arcgis", " exact-ID ", ""]),
  );
  assert.equal(
    fieldPropertyKey({
      ...parcel,
      completeAddress: "123 Test Street, Atlanta, GA 30303",
    }),
    key,
  );
  assert.notEqual(fieldPropertyKey({ ...parcel, parcelId: "exact-ID" }), key);
});
test("different counties, sources, parcels and units remain distinct", () => {
  for (const p of [
    { ...parcel, countyId: "chatham_ga" },
    { ...parcel, source: "chatham_sagis" },
    { ...parcel, parcelId: "different" },
    { ...parcel, completeAddress: "123 TEST ST APT A, Atlanta, GA 30303" },
  ] as const)
    assert.notEqual(fieldPropertyKey(p), key);
  assert.notEqual(
    fieldPropertyKey({ ...parcel, completeAddress: "123 TEST ST UNIT A" }),
    fieldPropertyKey({ ...parcel, completeAddress: "123 TEST ST # B" }),
  );
  assert.equal(
    fieldPropertyKey({ ...parcel, completeAddress: "123 TEST ST UNIT a" }),
    fieldPropertyKey({ ...parcel, completeAddress: "123 TEST ST APT A" }),
  );
});
test("saved, presence and provisional presentations reduce to exactly one pin per verified identity", () => {
  const pins = fieldPins([home], [presence], focus, key, 0);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].lat, focus.lat);
  assert.equal(pins[0].flagOpen, true);
  assert.equal(pins[0].kind, "provisional");
});
test("saved overlay replaces provisional and home-id bridge does not weld unrelated homes", () => {
  const legacy = { ...home, parcelIdentity: null };
  const saved = {
    ...focus,
    active: false,
    status: "not_home",
    kind: "saved" as const,
    homeId: 1,
  };
  assert.equal(fieldPins([legacy], [], saved, key, 0).length, 1);
  assert.equal(fieldPins([{ ...legacy, id: 2 }], [], saved, key, 0).length, 2);
});
test("imported unvisited targets create no status pins; expired activity creates no phantom pins", () => {
  assert.deepEqual(
    fieldPins(
      [{ ...home, lastVisitedAt: null }],
      [{ ...presence, expiresAt: 0 }],
      null,
      null,
      1,
    ),
    [],
  );
});
test("one address flag, stable saved anchor under presence, distinct neighboring roof/unit pins", () => {
  const second = {
    ...home,
    id: 2,
    parcelIdentity: fieldPropertyKey({
      ...parcel,
      completeAddress: "123 TEST ST UNIT B",
    }),
  };
  const pins = fieldPins([home, second], [presence], null, key, 0);
  assert.equal(pins.length, 2);
  assert.equal(pins.filter((p) => p.flagOpen).length, 1);
  assert.equal(pins.find((p) => p.key === key)?.lat, home.latitude);
});
test("address lookup makes one stable temporary pin, never a lease, home or save identity", () => {
  const address = { latitude: 33.75, longitude: -84.39, matchedAddress: "123 TEST ST, ATLANTA, GA, 30303", source: "census" as const };
  const pin = addressFieldPin(address, []);
  assert.equal(pin?.kind, "address");assert.equal(pin?.active, false);
  assert.equal(pin?.homeId, undefined);assert.equal(pin?.action, "Choose actual roof");
  assert.notEqual(pin?.key, key);
  assert.equal(addressFieldPin({ ...address, latitude: 33.76, matchedAddress: "456 OTHER ST, ATLANTA, GA, 30303" }, [])?.key, pin?.key);
  assert.equal(addressFieldPin(null, []), null);
});
test("address preview cannot duplicate an already marked identical address or merge different units by location", () => {
  const address = { latitude: 33.75, longitude: -84.39, matchedAddress: "123 TEST ST, ATLANTA, GA, 30303", source: "census" as const };
  assert.equal(addressFieldPin(address, fieldPins([home], [], null, null, 0)), null);
  assert.equal(addressFieldPin(address, [focus]), null);
  assert.ok(addressFieldPin({ ...address, matchedAddress: "123 TEST ST UNIT B, ATLANTA, GA, 30303" }, [focus]));
  assert.ok(addressFieldPin({ ...address, matchedAddress: "125 TEST ST, ATLANTA, GA, 30303" }, [focus]));
});
test("Open visit flag suppresses competing geolocate only while that flag is visible", () => {
  assert.equal(hasOpenVisitFlag(undefined), false);
  assert.equal(hasOpenVisitFlag([]), false);
  assert.equal(hasOpenVisitFlag([{ ...focus, flagOpen: false }]), false);
  assert.equal(hasOpenVisitFlag([{ ...focus, flagOpen: true }]), true);
  assert.equal(hasOpenVisitFlag([{ ...focus, flagOpen: true, kind: "saved" }]), true);
  assert.equal(hasOpenVisitFlag([{ ...focus, flagOpen: true, action: "Add note" }]), false);
  assert.equal(hasOpenVisitFlag([{ ...focus, flagOpen: true, kind: "address", action: "Choose actual roof" }]), false);
});
