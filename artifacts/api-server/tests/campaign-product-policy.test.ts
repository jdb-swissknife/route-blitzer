import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newCampaignProducts, solarFirstForScope } from '../src/lib/campaign-product-policy';

test('every new Field campaign defaults solar-first regardless of old deployment allowlist', () => {
  for (const scope of [{workspaceId:7,teamId:9},{workspaceId:8,teamId:10}]) {
    for (const raw of ['', '[]', '[{"workspaceId":7,"teamId":9}]', 'obsolete']) assert.equal(solarFirstForScope(scope,raw),true);
  }
});
test('Solar-first includes full HVAC availability without changing input or score roles', () => {
  const solar={code:'solar',role:'targeting',weight:100} as const;
  const hvac={code:'hvac',role:'offer_only',weight:0} as const;
  assert.deepEqual(newCampaignProducts(undefined,true),[solar,hvac]);
  const input=[{code:'hvac',role:'targeting',weight:100}] as const;
  assert.deepEqual(newCampaignProducts([...input],true),[...input,{code:'solar',role:'offer_only',weight:0}]);
  assert.deepEqual(newCampaignProducts([solar],true),[solar,hvac]);
  assert.deepEqual(newCampaignProducts([solar,hvac],true),[solar,hvac]);
  assert.deepEqual(input,[{code:'hvac',role:'targeting',weight:100}]);
  assert.deepEqual(newCampaignProducts([],true),[]);
  assert.deepEqual(newCampaignProducts(undefined,false),[]);
  const both=[solar,hvac];
  assert.equal(newCampaignProducts(both,false),both);
});
