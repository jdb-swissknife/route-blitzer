import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { withFictionalRoofProof } from './fictional-roof-proof';
import { readSignedParcel } from '../src/lib/parcel-confirmation';
import { matchesVisitRetry, visitRequestFingerprint } from '../src/lib/visit-retry';

const base = 'https://fixture.invalid';
const scope = { workspaceId: 1, teamId: 2, campaignId: 3, neighborhoodId: 4 };
const door = {
  neighborhoodId: 4, campaignId: 3, clientRequestId: '11111111-1111-4111-8111-111111111111',
  streetAddress: '1 Fictional Retry Lane, Atlanta, GA 30303', latitude: 33.75, longitude: -84.39,
  locationConfirmed: true, stateCode: 'GA', outcome: 'callback', contactEmail: 'fixture@example.invalid',
};

type FixtureBody = Record<string, any>;
function setup(t: TestContext) {
  const names = ['DATABASE_URL', 'SESSION_SECRET'] as const;
  const previous = names.map(name => process.env[name]);
  process.env.DATABASE_URL = 'postgresql://fixture.invalid/pulsia_ga_disposable?fixture=proof-only';
  process.env.SESSION_SECRET = 'synthetic-unit-fixture-signing-key-only';
  let clock = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => clock++);
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const cookie = (init?.headers as Record<string, string>).cookie;
    return new Response(JSON.stringify({ userId: cookie === 'teammate' ? 8 : 7, teamId: cookie === 'foreign' ? 9 : 2 }));
  });
  t.after(() => names.forEach((name, index) => {
    if (previous[index] === undefined) delete process.env[name];
    else process.env[name] = previous[index];
  }));
}
const proof = async (body = door, cookie = 'rep', origin = base) =>
  await withFictionalRoofProof(origin, cookie, body) as FixtureBody;
const fingerprint = (body: FixtureBody) => visitRequestFingerprint(body, scope);

test('fictional response-loss retry submits the exact original signed roof proof', async t => {
  setup(t);
  const first = await proof();
  const retry = await proof({ ...door });
  assert.ok(first.parcelSelection.confirmationToken === retry.parcelSelection.confirmationToken, 'retry must reuse original signed bytes, not remint a proof');
  assert.equal(fingerprint(first), fingerprint(retry));
  assert.equal(matchesVisitRetry({ repUserId: 7, requestFingerprint: fingerprint(first) }, 7, fingerprint(retry)), true);
  assert.equal(readSignedParcel(first.parcelSelection.confirmationToken, {
    userId: 7, teamId: 2, campaignId: 3, point: { lat: door.latitude, lon: door.longitude },
  }).completeAddress, door.streetAddress);
  assert.equal('parcelSelection' in door, false, 'fixture never mutates the caller draft');
});

test('fictional simultaneous retries share proof without hiding materially changed payloads', async t => {
  setup(t);
  const [first, retry] = await Promise.all([proof(), proof({ ...door })]);
  assert.equal(fingerprint(first), fingerprint(retry));
  for (const change of [{ outcome: 'not_home' }, { notes: 'changed' }, { contactEmail: 'other@example.invalid' }, { productInterests: [{ productId: 5 }] }]) {
    const changed = await proof({ ...door, ...change });
    assert.ok(first.parcelSelection.confirmationToken === changed.parcelSelection.confirmationToken, 'non-context change retains proof while the production fingerprint detects changed intent');
    assert.notEqual(fingerprint(first), fingerprint(changed));
    assert.equal(matchesVisitRetry({ repUserId: 7, requestFingerprint: fingerprint(first) }, 7, fingerprint(changed)), false);
  }
});

test('fictional proofs stay bound to origin, account, team, request and signed door context', async t => {
  setup(t);
  const first = await proof();
  for (const [change, cookie, origin] of [
    [{}, 'teammate', base], [{}, 'foreign', base], [{}, 'rep', 'https://other-fixture.invalid'],
    [{ campaignId: 5 }, 'rep', base], [{ latitude: 33.76 }, 'rep', base],
    [{ longitude: -84.4 }, 'rep', base], [{ streetAddress: '2 Fictional Retry Lane, Atlanta, GA 30303' }, 'rep', base],
    [{ clientRequestId: '22222222-2222-4222-8222-222222222222' }, 'rep', base],
  ] as const) {
    const changed = await proof({ ...door, ...change }, cookie, origin);
    assert.ok(first.parcelSelection.confirmationToken !== changed.parcelSelection.confirmationToken, 'changed context must never borrow original proof');
  }
  const teammate = await proof(door, 'teammate');
  assert.throws(() => readSignedParcel(teammate.parcelSelection.confirmationToken, {
    userId: 7, teamId: 2, campaignId: 3, point: { lat: door.latitude, lon: door.longitude },
  }), /does not match/);
});

test('fictional helper preserves explicit absent or submitted proofs and return-visit payloads', async t => {
  setup(t);
  for (const body of [{ ...door, parcelSelection: null }, { ...door, parcelSelection: { confirmationToken: 'explicit-invalid' } }, { ...door, appointmentId: 1 }]) {
    assert.equal(await proof(body as typeof door), body);
  }
  process.env.DATABASE_URL = 'postgresql://fixture.invalid/not-disposable';
  await assert.rejects(() => proof(), /Disposable roof fixtures only/);
});
