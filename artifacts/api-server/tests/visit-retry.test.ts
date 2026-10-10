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
test('canonical retry intent covers optional email and confirmed parcel/location fields', () => {
  assert.equal(hash({}), hash({contactEmail:null}));
  assert.equal(hash({}), hash({contactEmail:'   '}));
  assert.equal(hash({contactEmail:' Test+Door@example.com '}),hash({contactEmail:'Test+Door@example.com'}));
  assert.notEqual(hash({}),hash({contactEmail:'Test+Door@example.com'}));
  assert.notEqual(hash({contactEmail:'Test+Door@example.com'}),hash({contactEmail:'Other@example.com'}));
  assert.throws(()=>hash({contactEmail:'invalid'}));
  const selection={confirmed:true,ownerDisplay:'Fixture Owner',ownerGreeting:''};
  assert.equal(hash({parcelSelection:selection}),hash({parcelSelection:{ownerGreeting:'',ownerDisplay:'Fixture Owner',confirmed:true}}));
  assert.notEqual(hash({}),hash({parcelSelection:selection}));
  assert.notEqual(hash({parcelSelection:selection}),hash({parcelSelection:{...selection,ownerGreeting:'Fixture'}}));
  assert.notEqual(hash({locationConfirmed:true,stateCode:'GA'}),hash({locationConfirmed:false,stateCode:'GA'}));
  assert.notEqual(hash({stateCode:'GA'}),hash({stateCode:'MN'}));
});

test('replay authorization cannot match another account or historical fingerprint', () => {
  const fingerprint=hash({});
  assert.equal(matchesVisitRetry({repUserId:1,requestFingerprint:fingerprint},1,fingerprint),true);
  assert.equal(matchesVisitRetry({repUserId:2,requestFingerprint:fingerprint},1,fingerprint),false);
  assert.equal(matchesVisitRetry({repUserId:null,requestFingerprint:fingerprint},undefined,fingerprint),false);
  assert.equal(matchesVisitRetry({repUserId:1,requestFingerprint:null},1,fingerprint),false);
});
