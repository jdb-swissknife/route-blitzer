import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validateConnectedConfig, type ConnectedConfig} from '../src/lib/connected-staging';
const now=Date.now();
test('standing mode is explicit, has no deadline, and retains strict boundaries',()=>{
 const c=fixture();Object.assign(c,{version:2,lifecycle:'standing-private',profile:'staging',expiresAt:null,hrnOrigin:'https://pulsia-hrn-connected-test.trustmvs.com',fieldOrigin:'https://pulsia-field-connected-test.trustmvs.com'});
 assert.equal(validateConnectedConfig(c,now+365*24*3600000).expiresAt,null);
 for(const patch of [{version:1},{lifecycle:undefined},{expiresAt:new Date(now+60000).toISOString()},{profile:'local'},{startsAt:new Date(now+60000).toISOString()}]) assert.throws(()=>validateConnectedConfig({...c,...patch} as ConnectedConfig,now));
});
const fixture=():ConnectedConfig=>({version:1,environmentId:'rehearsal-unit',profile:'local',startsAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString(),hrnOrigin:'https://hrn.localhost:18443',fieldOrigin:'https://field.localhost:18444',hrnDatabase:'pulsia_hrn_connected_unit',fieldDatabase:'pulsia_field_connected_unit',databaseSocket:'/private/test/socket',bindings:[{reference:'rehearsal-unit',hrnCompanyId:'11111111-1111-4111-8111-111111111111',hrnUserId:'22222222-2222-4222-8222-222222222222',hrnCandidateId:'33333333-3333-4333-8333-333333333333',userId:1,workspaceId:2,teamId:3,membershipId:4,campaignId:5,installerRef:'rehearsal-installer-unit',region:'99998',stateCode:'GA',productCodes:['solar','hvac']}]});
test('connected configuration accepts explicit local HTTPS and exact public staging profiles',()=>{assert.equal(validateConnectedConfig(fixture(),now).version,1);const c=fixture();c.profile='staging';c.hrnOrigin='https://pulsia-hrn-connected-test.trustmvs.com';c.fieldOrigin='https://pulsia-field-connected-test.trustmvs.com';assert.equal(validateConnectedConfig(c,now).profile,'staging')});
test('connected configuration fails closed on scope, origins, time, duplicate identity and products',()=>{
 const changes:Array<(c:ConnectedConfig)=>void>=[c=>{c.version=2},c=>{c.fieldOrigin='http://field.localhost:1'},c=>{c.fieldOrigin='https://evil.invalid'},c=>{c.hrnOrigin+='/?x=1'},c=>{c.expiresAt=new Date(now-1).toISOString()},c=>{c.startsAt=new Date(now+10000).toISOString()},c=>{c.expiresAt=new Date(now+7200000).toISOString()},c=>{c.bindings=[]},c=>{c.bindings.push({...c.bindings[0]})},c=>{c.bindings[0].teamId=0},c=>{c.bindings[0].hrnUserId='bad-id'},c=>{c.bindings[0].productCodes=['hvac']},c=>{c.bindings[0].productCodes=['solar','solar']},c=>{c.fieldDatabase='route_blitzer_pulsia_field_test'},c=>{c.bindings[0].installerRef='real-installer'},c=>{c.bindings[0].region='9999'},c=>{(c as any).bearerToken='not-accepted'},c=>{(c.bindings[0] as any).extra='not-accepted'}];
 for(const change of changes){const c=fixture();change(c);assert.throws(()=>validateConnectedConfig(c,now));}
});
