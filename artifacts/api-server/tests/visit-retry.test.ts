import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitRequestFingerprint, matchesVisitRetry } from '../src/lib/visit-retry';

const scope = {workspaceId:1,teamId:2,campaignId:3,neighborhoodId:4};
const hash = (body: Record<string, unknown>) => visitRequestFingerprint(body,scope);
test('canonical retry equality: catalog order, optional defaults, numeric IDs, and timezone instants', () => {
  assert.equal(hash({campaignId:3,contactName:null,nextActionDate:'2026-09-25T11:00:00-04:00',productInterests:[{productId:2},{productId:1,interestLevel:'high'}]}),
    hash({campaignId:'3',nextActionDate:'2026-09-25T15:00:00Z',productInterests:[{productId:1,interestLevel:'high',result:null},{productId:2,result:null}]}));
  assert.equal(hash({}),hash({heareEligible:'unknown',productInterests:[],visitedAt:null}));
});
test('canonical equality distinguishes false, zero, explicit visit time, and whitespace in notes', () => {
  for (const body of [{hasGas:false},{dealValueCents:0},{visitedAt:'2026-09-21T12:00:00Z'},{notes:' '}]) assert.notEqual(hash({}),hash(body));
  assert.equal(hash({streetAddress:' Fixture '}),hash({streetAddress:'Fixture'}));
});
test('canonical retry equality includes authorized campaign/team/workspace scope', () => {
  for (const field of ['workspaceId','teamId','campaignId','neighborhoodId']) assert.notEqual(hash({}),visitRequestFingerprint({}, {...scope,[field]:99}));
});
test('replay authorization cannot match another account or historical fingerprint', () => {
  const fingerprint=hash({});
  assert.equal(matchesVisitRetry({repUserId:1,requestFingerprint:fingerprint},1,fingerprint),true);
  assert.equal(matchesVisitRetry({repUserId:2,requestFingerprint:fingerprint},1,fingerprint),false);
  assert.equal(matchesVisitRetry({repUserId:null,requestFingerprint:fingerprint},undefined,fingerprint),false);
  assert.equal(matchesVisitRetry({repUserId:1,requestFingerprint:null},1,fingerprint),false);
});
