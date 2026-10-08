import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOwner, titleCase } from '../src/lib/parcel-owner';
import { ArcGISParcelProvider, normalizeParcel, calendarDate } from '../src/lib/parcel-providers';
import { ParcelLookupService, cacheFresh, resolveParcelCounty, rankCandidates, type ParcelCache } from '../src/lib/parcel-lookup';
import { confirmParcelSelection, signParcel, restrictedParcelOutput } from '../src/lib/parcel-confirmation';
import { distanceToPolygon, parcelKey, hasCompleteAddress, type ParcelPrefill, type Point } from '../../../lib/parcel-prefill';
const center = { lat: 33.75, lon: -84.39 };
const box = (p: Point, size = 0.00005) => ({ rings: [[[p.lon-size,p.lat-size],[p.lon+size,p.lat-size],[p.lon+size,p.lat+size],[p.lon-size,p.lat+size],[p.lon-size,p.lat-size]]] });
const fixture = (id = '14 007700110014', point = center): ParcelPrefill => normalizeParcel('fulton_ga', { ParcelID: id, Address: '123 TEST ST', AddrNumber: '123', Owner: 'SMITH JOHN A & MARY B*', TaxYear: 2026, LUCode: '100', ClassCode: 'R3', LivUnits: 1 }, box(point))!;
function cache(): ParcelCache & { items: Map<string, ParcelPrefill> } {
  const items = new Map<string, ParcelPrefill>();
  return { items, nearby: async () => [...items.values()], put: async p => { items.set(parcelKey(p), p); } };
}
const locality = async () => ({ city: 'Atlanta', state: 'GA', zip: '30303' });
for (const [raw, expected] of [
  ['SMITH JOHN A & MARY B*', 'John & Mary Smith'], ['SMITH JOHN & MARY*','John & Mary Smith'],
  ['WILLIAMS TAMIKA','Tamika Williams'], ['OKAFOR CHIDI & NGOZI','Chidi & Ngozi Okafor'],
]) test('Conservative owner display: '+raw, () => { const p = parseOwner(raw); assert.equal(p.display, expected); assert.equal(p.greeting, ''); assert.equal(p.ambiguous, false); });
for (const raw of ['STATE OF GEORGIA ', 'HOMES FOR ALL LLC', 'JONES FAMILY TRUST', 'BANK N A']) test('Entity has no inferred greeting: '+raw, () => { const p=parseOwner(raw); assert.equal(p.isEntity,true); assert.equal(p.greeting,''); });
test('Full spouse, compound surname and Owner2 continuation are ambiguous', () => {
  for (const raw of ['NGUYEN LAN & TRAN MINH','DE LA CRUZ JUAN','SMITH JOHN ROBERT','SINGLE']) assert.equal(parseOwner(raw).ambiguous,true);
  const p = normalizeParcel('chatham_ga', {PIN:' A 001 ',Owner:'SOUTH P',Owner2:'OINT* ',PropAddress_Full:'151 SAN MARCO DR',PropAddress_Num:'151',PropAddress_City:'TYBEE ISLAND',PropAddress_State:'GA',PropAddress_Zip:'31328'});
  assert.equal(p!.ownerRaw,'SOUTH P'); assert.equal(p!.owner2Raw,'OINT* '); assert.equal(p!.ownerAmbiguous,true); assert.notEqual(p!.ownerDisplay,'South P Oint');
});
test('Title casing MC/MAC, apostrophes, hyphens and suffixes', () => {
  assert.equal(titleCase("MCDONALD MACARTHUR O'NEILL SMITH-JONES JR SR II III"),"McDonald MacArthur O'Neill Smith-Jones Jr Sr II III");
  assert.equal(parseOwner('SMITH JOHN JR').display,'John Smith Jr');
});
test('Chatham situs is separate from mailing, identifiers and null enrichment remain literal', () => {
  const p = normalizeParcel('chatham_ga', { PIN:'1 002',Owner:'WILLIAMS TAMIKA',Owner2:'',Mailing_City:'Wrong City',Mailing_Zip:'99999',PropAddress_Full:'151 SAN MARCO DR',PropAddress_Num:'151',PropAddress_City:'TYBEE ISLAND',PropAddress_State:'GA',PropAddress_Zip:'31328',Date_Updated:Date.UTC(2026,8,20),YearBuilt:null,Sale_Price:0,Sale_YY:2026,Sale_MM:2,Sale_DD:30,Property_Use:'R1' })!;
  assert.equal(p.completeAddress,'151 SAN MARCO DR, TYBEE ISLAND, GA 31328'); assert.equal(p.taxYear,undefined); assert.equal(p.sourceUpdatedAt,'2026-09-20T00:00:00.000Z');
  assert.equal(p.yearBuilt,undefined);assert.equal(p.salePrice,undefined);assert.equal(p.saleDate,undefined);assert.equal(p.propertyUse,'R1'); assert.equal(p.restrictions.noAdvertisingMail,true);
  assert.equal('Mailing_City' in p,false); assert.equal('mailingAddress' in p,false);
});
test('Numberless sites and street-only Fulton cannot pass complete address confirmation', () => {
  const p = normalizeParcel('chatham_ga', {PIN:'P1',PropAddress_Num:'',PropAddress_Full:'SAN MARCO DR',PropAddress_City:'TYBEE ISLAND',PropAddress_State:'GA',PropAddress_Zip:'31328'})!;
  assert.equal(hasCompleteAddress(p.completeAddress),false);assert.ok(p.badges.some(b=>b.includes('Numberless')));
  assert.equal(hasCompleteAddress('0 MAIN ST, Atlanta, GA 30303'),false);assert.equal(hasCompleteAddress(fixture().completeAddress),false);
  assert.equal(hasCompleteAddress('123 MAIN ST SW, Sandy Springs, GA 30328'),true);
});
test('Validated sale dates do not invent nonexistent calendar dates', () => {
  assert.equal(calendarDate(2024,2,29),'2024-02-29');assert.equal(calendarDate(2026,2,29),undefined);assert.equal(calendarDate(2026,13,1),undefined);assert.equal(calendarDate(null,1,1),undefined);
});
test('Fulton badges do not become filters; Chatham uses raw Property_Use only', () => {
  assert.ok(fixture().badges.includes('Single-family (county classification)'));
  const p=normalizeParcel('fulton_ga',{ParcelID:'1',Address:'300 TEST ST',AddrNumber:'300',LUCode:'999',ClassCode:'C',LivUnits:4})!;
  assert.ok(p.badges.includes('Multi-unit, confirm unit'));assert.ok(p.badges.some(b=>b.includes('999')));
});
test('County routing uses Census geometry, not Atlanta/Savannah city names', () => {
  assert.equal(resolveParcelCounty(center),'fulton_ga'); assert.equal(resolveParcelCounty({lat:32.0809,lon:-81.0912}),'chatham_ga');
  assert.equal(resolveParcelCounty({lat:33.770,lon:-84.295}),undefined); assert.equal(resolveParcelCounty({lat:32.8,lon:-83.6}),undefined);
  assert.equal(resolveParcelCounty({lat:33.960,lon:-84.360}),'fulton_ga');
});
test('Polygon distance respects holes, shells and nearest boundary, not centroid', () => {
  assert.equal(distanceToPolygon(center,box(center)),0);
  const hole=box(center,0.00001).rings[0];assert.ok(distanceToPolygon(center,{rings:[...box(center,0.0001).rings,hole]})>0);
  assert.ok(distanceToPolygon({lat:center.lat+0.0001,lon:center.lon},box(center))>5);
});
test('GPS >25m and top-two distances within10m require address-only candidate choice', () => {
  assert.equal(rankCandidates([fixture()],center,26).ambiguous,true);
  assert.equal(rankCandidates([fixture(),fixture('neighbor',{...center,lon:center.lon+0.0001})],center,10).ambiguous,true);
  assert.equal(rankCandidates([fixture()],center,10).ambiguous,false);
});
test('Lookup point empty ->30m buffer, locality and cache without auto-confirming', async () => {
  let pointCalls=0,bufferCalls=0;const c=cache();
  const provider={countyId:'fulton_ga' as const,lookup:async()=>{pointCalls++;return{status:'empty' as const,candidates:[]};},nearby:async(_p:Point,r:number)=>{assert.equal(r,30);bufferCalls++;return{status:'ok' as const,candidates:[fixture()]};}};
  const service=new ParcelLookupService(c,{fulton_ga:provider,chatham_ga:provider as any},locality,()=> 'fulton_ga');
  const first=await service.lookup(center,{mode:'gps',accuracy:10,allowChatham:false});assert.equal(first.status,'ok');assert.equal(first.candidates[0].completeAddress,'123 TEST ST, Atlanta, GA 30303');
  const second=await service.lookup(center,{mode:'gps',accuracy:40,allowChatham:false});assert.equal(second.candidates[0].cached,true);assert.equal(second.ambiguous,true);assert.equal(pointCalls,1);assert.equal(bufferCalls,1);
  assert.equal('confirmedAt' in second.candidates[0],false);
});
test('Roof taps query the exact point first; another tap sharing a cell is independently resolved', async () => {
  let calls=0;const p={countyId:'fulton_ga' as const,lookup:async()=>{calls++;return{status:'ok' as const,candidates:[fixture()]};},nearby:async()=>{throw Error('Do not expand a point hit');}};
  const service=new ParcelLookupService(cache(),{fulton_ga:p,chatham_ga:p as any},locality,()=> 'fulton_ga');
  await service.lookup(center,{mode:'tap',allowChatham:false});await service.lookup({...center,lon:center.lon+0.000001},{mode:'tap',allowChatham:false});assert.equal(calls,2);
});
test('Roof tap selects the unique containing lot despite nearby homes and unrelated poor GPS', () => {
  const home=fixture(),neighbor=fixture('neighbor',{...center,lon:center.lon+0.0001});
  const result=rankCandidates([neighbor,home],center,80,'tap');
  assert.equal(result.ambiguous,false);assert.equal(result.candidates.length,1);assert.equal(result.candidates[0].parcelId,home.parcelId);assert.equal(result.candidates[0].confidence,'inside');
  assert.equal(rankCandidates([neighbor,home],center,80,'gps').ambiguous,true);
});
test('Shared edges and overlapping parcels still require a choice for taps', () => {
  const overlapping=rankCandidates([fixture('a'),fixture('b')],center,undefined,'tap');
  assert.equal(overlapping.ambiguous,true);assert.equal(overlapping.candidates.length,2);
  const a=fixture('a',{...center,lon:center.lon-0.00005}),b=fixture('b',{...center,lon:center.lon+0.00005});
  assert.equal(rankCandidates([a,b],center,undefined,'tap').ambiguous,true);
});
test('A street tap with equally near parcels stays ambiguous, not an inferred faced house', () => {
  const a=fixture('a',{...center,lon:center.lon-0.0001}),b=fixture('b',{...center,lon:center.lon+0.0001});
  const result=rankCandidates([a,b],center,undefined,'tap');assert.equal(result.ambiguous,true);assert.ok(result.candidates.every(p=>p.distanceM>0));
});
test('Point-miss roof tap falls back to30m, chooses unique containing parcel and repeats from cache', async () => {
  let pointCalls=0,bufferCalls=0;const p={countyId:'fulton_ga' as const,lookup:async()=>{pointCalls++;return{status:'empty' as const,candidates:[]};},nearby:async()=>{bufferCalls++;return{status:'ok' as const,candidates:[fixture(),fixture('neighbor',{...center,lon:center.lon+0.0001})]};}};
  const service=new ParcelLookupService(cache(),{fulton_ga:p,chatham_ga:p as any},locality,()=> 'fulton_ga');
  for(let i=0;i<2;i++){const r=await service.lookup(center,{mode:'tap',accuracy:80,allowChatham:false});assert.equal(r.ambiguous,false);assert.equal(r.candidates.length,1);assert.equal('confirmedAt' in r.candidates[0],false);if(i)assert.equal(r.candidates[0].cached,true);}
  assert.equal(pointCalls,1);assert.equal(bufferCalls,1);
});
test('Unsupported and Chatham non-testers never call either parcel service', async () => {
  const p={countyId:'fulton_ga' as const,lookup:async()=>{throw Error('Must not query');},nearby:async()=>{throw Error('Must not query');}};
  const s=new ParcelLookupService(cache(),{fulton_ga:p,chatham_ga:p as any},locality,()=>undefined);
  assert.equal((await s.lookup(center,{mode:'gps',allowChatham:true})).status,'unsupported');
  const ch=new ParcelLookupService(cache(),{fulton_ga:p,chatham_ga:p as any},locality,()=> 'chatham_ga');assert.equal((await ch.lookup(center,{mode:'gps',allowChatham:false})).status,'unsupported');
});
test('Cached-only roof tap during provider outage still requires explicit candidate choice', async () => {
  const c=cache();await c.put(fixture());
  const p={countyId:'fulton_ga' as const,lookup:async()=>{throw Error('503');},nearby:async()=>{throw Error('503');}};
  const s=new ParcelLookupService(c,{fulton_ga:p,chatham_ga:p as any},locality,()=> 'fulton_ga');
  const r=await s.lookup(center,{mode:'tap',allowChatham:false});assert.equal(r.ambiguous,true);assert.equal(r.candidates[0].cached,true);assert.match(r.reason!,/Explicit choice required/);
});
test('4s shared budget includes transient retry; blocked endpoint cannot block manual entry', async () => {
  let calls=0;const p={countyId:'fulton_ga' as const,lookup:async()=>{calls++;throw Error('503');},nearby:async()=>{throw Error('No');}};
  let service=new ParcelLookupService(cache(),{fulton_ga:p,chatham_ga:p as any},locality,()=> 'fulton_ga',40);
  assert.equal((await service.lookup(center,{mode:'gps',allowChatham:false})).status,'unavailable');assert.equal(calls,2);
  const pending={...p,lookup:async()=>new Promise<any>(()=>{})};service=new ParcelLookupService(cache(),{fulton_ga:pending,chatham_ga:pending as any},locality,()=> 'fulton_ga',40);
  const start=performance.now();assert.equal((await service.lookup(center,{mode:'gps',allowChatham:false})).status,'unavailable');assert.ok(performance.now()-start<150);
});
test('TTL is7d Chatham/30d Fulton; January rechecks do not fake TaxYear', () => {
  const now=Date.UTC(2026,9,8),p=fixture();p.fetchedAt=new Date(now-8*86400000).toISOString();assert.equal(cacheFresh(p,now),true);
  p.countyId='chatham_ga';p.source='chatham_sagis';assert.equal(cacheFresh(p,now),false);
  p.countyId='fulton_ga';p.fetchedAt=new Date(now-30*86400000).toISOString();assert.equal(cacheFresh(p,now),false);
  p.fetchedAt='2026-12-31T12:00:00Z';assert.equal(cacheFresh(p,Date.UTC(2027,0,1)),false);assert.equal(p.taxYear,2026);
});
test('Same parcel ID is namespaced by county and source', () => {
  const a=fixture(' SAME '), b={...a,countyId:'chatham_ga' as const,source:'chatham_sagis' as const};assert.notEqual(parcelKey(a),parcelKey(b));assert.ok(parcelKey(a).includes(' SAME '));
});
test('Signed confirmation rejects unconfirmed, tampered, wrong door and preserves raw/edits/restriction', () => {
  process.env.SESSION_SECRET='isolated-parcel-signing-test-secret';process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';
  const context={userId:1,teamId:2,campaignId:3,point:center},p=fixture(),token=signParcel(p,context),selection={confirmationToken:token,confirmed:true,ownerDisplay:'Edited county owner',ownerGreeting:''};
  assert.throws(()=>confirmParcelSelection({...selection,confirmed:false},context,'123 TEST ST, Atlanta, GA 30303'));
  assert.throws(()=>confirmParcelSelection({...selection,confirmationToken:token+'x'},context,'123 TEST ST, Atlanta, GA 30303'));
  assert.throws(()=>confirmParcelSelection(selection,{...context,point:{...center,lon:-84}},'123 TEST ST, Atlanta, GA 30303'));
  const saved=confirmParcelSelection(selection,context,'124 TEST ST, Atlanta, GA 30303')!;
  assert.equal(saved.ownerRaw,p.ownerRaw);assert.equal(saved.ownerDisplay,'Edited county owner');assert.equal(saved.edits.address,true);assert.equal(saved.edits.ownerDisplay,true);assert.equal(saved.restrictions.noAdvertisingMail,true);
  assert.throws(()=>restrictedParcelOutput(saved,'advertising_mail'));assert.throws(()=>restrictedParcelOutput(saved,'mailer_labels'));
  const sync=restrictedParcelOutput(saved,'downstream_sync');assert.equal(sync.restrictions.noAdvertisingMail,true);assert.equal('ownerRaw' in sync,false);
});
test('Missing/zero county number requires explicit review, even when street text looks complete', () => {
  process.env.SESSION_SECRET='isolated-parcel-signing-test-secret';process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';
  const context={userId:1,teamId:2,campaignId:3,point:center};
  for (const addressNumber of ['', '0']) {
    const p={...fixture(),addressNumber};const selection={confirmationToken:signParcel(p,context),confirmed:true,ownerDisplay:p.ownerDisplay,ownerGreeting:''};
    assert.throws(()=>confirmParcelSelection(selection,context,'123 TEST ST, Atlanta, GA 30303'));
    const saved=confirmParcelSelection({...selection,houseNumberConfirmed:true},context,'123 TEST ST, Atlanta, GA 30303')!;
    assert.equal(saved.houseNumberConfirmed,true);assert.equal(saved.addressNumber,addressNumber);
  }
});
test('Entity cannot receive a county greeting by API request', () => {
  process.env.SESSION_SECRET='isolated-parcel-signing-test-secret';process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';
  const context={userId:1,teamId:2,campaignId:3,point:center},p={...fixture(),isEntity:true};
  assert.throws(()=>confirmParcelSelection({confirmationToken:signParcel(p,context),confirmed:true,ownerDisplay:p.ownerDisplay,ownerGreeting:'John'},context,'123 TEST ST, Atlanta, GA 30303'));
});
