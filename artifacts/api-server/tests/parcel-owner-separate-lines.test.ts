import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownerPersonOptions, parseOwner } from '../src/lib/parcel-owner';
import { normalizeParcel } from '../src/lib/parcel-providers';
import { ParcelLookupService, rankCandidates, type ParcelCache } from '../src/lib/parcel-lookup';
import { confirmParcelSelection, signParcel, restrictedParcelOutput, visitForReview } from '../src/lib/parcel-confirmation';
import { restoreOwnerContactChoice } from '../../../lib/parcel-owner-draft';
import type { ParcelPrefill } from '../../../lib/parcel-prefill';

// Real cached county name/address strings reproduced ONLY in isolated fixtures.
// Parcel identifier and geometry below are fictional, not the home's location.
const point = { lat: 32.0809, lon: -81.0912 };
const address = '216 LAKEPOINTE DR, SAVANNAH, GA 31407';
const context = { userId: 1, teamId: 2, campaignId: 3, point };
process.env.SESSION_SECRET = 'isolated-separate-owner-lines-test-secret';
process.env.PULSIA_GEORGIA_PILOT = 'true';
process.env.PULSIA_PARCEL_PREFILL = 'true';
process.env.PULSIA_PARCEL_CHATHAM_PILOT = 'true';
process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS = '1';
function fixture(): ParcelPrefill {
  return { ...normalizeParcel('chatham_ga', {
    PIN: ' FICTIONAL SEPARATE-LINES TEST ', Owner: 'ZHANG YONG', Owner2: 'LIU JUAN*',
    PropAddress_Full: '216 LAKEPOINTE DR', PropAddress_Num: '216',
    PropAddress_City: 'SAVANNAH', PropAddress_State: 'GA', PropAddress_Zip: '31407',
  })!, lookupMode: 'tap', geometry: { rings: [[
    [point.lon-.00005, point.lat-.00005], [point.lon+.00005, point.lat-.00005],
    [point.lon+.00005, point.lat+.00005], [point.lon-.00005, point.lat+.00005],
    [point.lon-.00005, point.lat-.00005],
  ]] } };
}
function selection(p: ParcelPrefill, personIndex = 0) {
  const confirmationToken = signParcel(p, context);
  return { confirmationToken, confirmed: true as const, ownerDisplay: p.ownerDisplay, ownerGreeting: '',
    ownerContact: { personIndex, confirmedAtDoor: true as const, confirmationToken } };
}
test('Lakepointe complete source lines offer two independent last-name-first options, never auto-greeting', () => {
  assert.deepEqual(ownerPersonOptions('ZHANG YONG', 'LIU JUAN*'), [
    { firstName: 'Yong', lastName: 'Zhang' }, { firstName: 'Juan', lastName: 'Liu' },
  ]);
  const p = fixture();
  assert.equal(p.ownerDisplay, 'Yong Zhang; Juan Liu');
  assert.equal(p.ownerGreeting, ''); assert.equal(p.ownerAmbiguous, false);
  assert.equal(p.ownerRaw, 'ZHANG YONG'); assert.equal(p.owner2Raw, 'LIU JUAN*');
  assert.equal(p.completeAddress, address); assert.equal(p.restrictions.noAdvertisingMail, true);
});
for (const [primary, secondary] of [
  ['SOUTH P', 'OINT* '], ['SMITH JOHN', 'MARY*'], ['SMITH J', 'LIU JUAN*'],
  ['SMITH JOHN ROBERT', 'LIU JUAN*'], ['DE LA CRUZ JUAN', 'LIU JUAN*'],
  ['HOMES FOR ALL LLC', 'LIU JUAN*'], ['ZHANG YONG', 'FAMILY TRUST'],
  ['ZHANG YONG', 'LIU JUAN & MARY'], ['SMITH JOHN & MARY*', 'LIU JUAN*'],
  ['ZHANG YONG', 'ZHANG YONG*'], ['ZHANG YONG', 'AND MARY'],
  ['ZHANG YONG', '123 JUAN'], ['', 'LIU JUAN*'], ['ZHANG YONG', 'LIU J'],
]) test('Unsafe separate-line source remains blocked: ' + primary + ' / ' + secondary, () => {
  assert.deepEqual(ownerPersonOptions(primary, secondary), []);
  assert.equal(parseOwner(primary, secondary).ambiguous, true);
});
test('Both independently recorded people retain their own surnames, initials and suffixes', () => {
  assert.deepEqual(ownerPersonOptions("O'NEILL JOHN A JR", 'SMITH-JONES JOSÉ*'), [
    { firstName: 'John A', lastName: "O'Neill Jr" }, { firstName: 'José', lastName: 'Smith-Jones' },
  ]);
});
test('Legacy blanket ambiguous cache flag is reinterpreted without mutating source/cache object', () => {
  const legacy = { ...fixture(), ownerDisplay: 'Zhang Yong', ownerAmbiguous: true, cached: true };
  const before = JSON.stringify(legacy);
  const p = rankCandidates([legacy], point, 150, 'tap').candidates[0];
  assert.equal(p.ownerAmbiguous, false); assert.equal(p.ownerDisplay, 'Yong Zhang; Juan Liu');
  assert.equal(p.ownerRaw, legacy.ownerRaw); assert.equal(p.owner2Raw, legacy.owner2Raw);
  assert.equal(JSON.stringify(legacy), before);
  assert.equal(p.confidence, 'inside');
});
for (const outage of [false, true]) test('Legacy persistent cache remains usable after current lookup' + (outage ? ' outage' : ''), async () => {
  const legacy = { ...fixture(), ownerDisplay: 'Zhang Yong', ownerAmbiguous: true };
  const cache: ParcelCache = { nearby: async () => [legacy], put: async () => {} };
  const provider = { countyId: 'chatham_ga' as const,
    lookup: async () => { if (outage) throw new Error('Isolated provider outage'); return { status: 'ok' as const, candidates: [fixture()] }; },
    nearby: async () => ({ status: 'empty' as const, candidates: [] }),
  };
  const svc = new ParcelLookupService(cache, { chatham_ga: provider }, async () => ({}), () => 'chatham_ga');
  const result = await svc.lookup(point, { mode: 'tap', allowChatham: true });
  assert.equal(result.candidates[0].ownerAmbiguous, false);
  assert.equal(result.candidates[0].owner2Raw, 'LIU JUAN*');
  if (outage) assert.match(result.reason!, /Explicit choice required/);
  else assert.equal(result.ambiguous, false);
});
for (const personIndex of [0, 1]) test('Explicit person ' + personIndex + ' confirms, restores, reviews and retains export/privacy restrictions', () => {
  const p = fixture(), choice = selection(p, personIndex);
  const person = ownerPersonOptions(p.ownerRaw, p.owner2Raw)[personIndex];
  const name = `${person.firstName} ${person.lastName}`;
  assert.deepEqual(restoreOwnerContactChoice(choice.ownerContact), choice.ownerContact);
  const saved = confirmParcelSelection(choice, context, address, name, true)!;
  assert.equal(saved.ownerContact!.originalFirstName, person.firstName);
  assert.equal(saved.ownerContact!.originalLastName, person.lastName);
  assert.equal(saved.ownerContact!.confirmedAtDoor, true);
  assert.equal(saved.ownerRaw, p.ownerRaw); assert.equal(saved.owner2Raw, p.owner2Raw);
  assert.equal(saved.ownerContact!.restrictions.noAdvertisingMail, true);
  assert.equal(visitForReview({ parcelPrefill: saved, contactName: null }, 1).contactName, name);
  assert.equal(visitForReview({ parcelPrefill: saved, contactName: null }, 2).contactName, null);
  assert.throws(() => restrictedParcelOutput(saved, 'advertising_mail'));
  assert.throws(() => restrictedParcelOutput(saved, 'mailer_labels'));
  assert.equal('ownerContact' in restrictedParcelOutput(saved, 'downstream_sync'), false);
});
test('Home confirmation alone never copies a resident name; stale ambiguous proof still requires fresh lookup', () => {
  const p = fixture(), { ownerContact, ...homeChoice } = selection(p);
  assert.equal(confirmParcelSelection(homeChoice, context, address, null, true)!.ownerContact, undefined);
  const stale = selection({ ...p, ownerAmbiguous: true });
  assert.throws(() => confirmParcelSelection(stale, context, address, 'Yong Zhang', true));
  assert.equal(restoreOwnerContactChoice(stale.ownerContact), null);
});
