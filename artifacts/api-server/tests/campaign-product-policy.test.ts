import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newCampaignProducts, solarFirstForScope } from '../src/lib/campaign-product-policy';

test('Solar-first scope is explicit, exact and disabled by default', () => {
  const scope={workspaceId:7,teamId:9};
  assert.equal(solarFirstForScope(scope,''),false);
  assert.equal(solarFirstForScope(scope,'[]'),false);
  assert.equal(solarFirstForScope(scope,'[{"workspaceId":7,"teamId":9}]'),true);
  assert.equal(solarFirstForScope(scope,'[{"workspaceId":8,"teamId":9}]'),false);
  assert.equal(solarFirstForScope(scope,'[{"workspaceId":7,"teamId":10}]'),false);
});
test('Malformed or wildcard Solar-first scope fails closed', () => {
  for(const raw of ['null','{}','[null]','[{"workspaceId":"7","teamId":9}]','[{"workspaceId":7}]','[{"workspaceId":0,"teamId":9}]','[{"workspaceId":7,"teamId":9,"all":true}]','*']) {
    assert.throws(()=>solarFirstForScope({workspaceId:7,teamId:9},raw));
  }
});
test('Solar-first products preserve scoring roles without changing input/history', () => {
  const hvac=[{code:'hvac',role:'targeting',weight:100}] as const;
  const input=hvac.map(p=>({...p}));
  assert.deepEqual(newCampaignProducts(undefined,true),[{code:'solar',role:'targeting',weight:100}]);
  assert.deepEqual(newCampaignProducts(input,true),[...input,{code:'solar',role:'offer_only',weight:0}]);
  assert.deepEqual(input,hvac);
  assert.equal(newCampaignProducts(input,false),input);
  assert.deepEqual(newCampaignProducts(undefined,false),[]);
  assert.deepEqual(newCampaignProducts([],true),[]);
  const solar=[{code:'solar',role:'targeting',weight:100}] as const;
  assert.deepEqual(newCampaignProducts(solar.map(p=>({...p})),true),solar);
});
