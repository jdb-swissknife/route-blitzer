import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeParcel, LibertyCRC, PARCEL_ENDPOINTS, PARCEL_FIELDS } from '../src/lib/parcel-providers';
import { resolveParcelCounty, ParcelLookupService, cacheFresh, type ParcelCache } from '../src/lib/parcel-lookup';
import { allowedParcelUrl, createParcelEgressGuard } from '../src/lib/parcel-egress-policy';
import { confirmParcelSelection, signParcel, visitForReview, restrictedParcelOutput, libertyTesterAllowed } from '../src/lib/parcel-confirmation';
import { parcelKey, type ParcelPrefill, type Point } from '../../../lib/parcel-prefill';
const point={lat:31.846,lon:-81.594},geometry={rings:[[[point.lon-.00004,point.lat-.00004],[point.lon+.00004,point.lat-.00004],[point.lon+.00004,point.lat+.00004],[point.lon-.00004,point.lat+.00004],[point.lon-.00004,point.lat-.00004]]]};
const attrs={Parcels_PIN:' SAME 001 ',Parcel_Number:'SAME001',Owner_Name:'WILLIAMS TAMIKA A   ',Property_Address:' 123 TEST ST ',House_No:'123',Street_Nam:'TEST',StType:'ST',last_edited_date:Date.UTC(2025,10,4),Mailing_City:'WRONG CITY',TaxYear:2099};
const fixture=(extra={})=>normalizeParcel('liberty_ga',{...attrs,...extra},geometry)!;
function flags(){process.env.SESSION_SECRET='isolated-liberty-confirmation-test-secret';process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';process.env.PULSIA_PARCEL_LIBERTY_PILOT='true';process.env.PULSIA_PARCEL_LIBERTY_TESTER_IDS='1';}
const context={userId:1,teamId:2,campaignId:3,point};
function selection(p=fixture()){const token=signParcel(p,context);return {confirmationToken:token,confirmed:true,ownerDisplay:p.ownerDisplay,ownerGreeting:'',ownerContact:{personIndex:0,confirmedAtDoor:true,confirmationToken:token}};}
const address='123 TEST ST, Hinesville, GA 31313';
test('Liberty uses a verified county polygon and does not absorb Bryan/Long/McIntosh points',()=>{
 assert.equal(resolveParcelCounty(point),'liberty_ga');
 assert.equal(resolveParcelCounty({lat:31.8251,lon:-81.4748}),'liberty_ga');
 for(const p of [{lat:31.707,lon:-81.743},{lat:31.371,lon:-81.434},{lat:31.938,lon:-81.303}])assert.equal(resolveParcelCounty(p),undefined);
 assert.equal(resolveParcelCounty({lat:32.0809,lon:-81.0912}),'chatham_ga');assert.equal(resolveParcelCounty({lat:33.75,lon:-84.39}),'fulton_ga');
});
test('Liberty preserves literal current PIN/raw owner, situs and honest GIS edit freshness',()=>{
 const p=fixture();assert.equal(p.parcelId,attrs.Parcels_PIN);assert.equal(p.ownerRaw,attrs.Owner_Name);assert.equal(p.source,'liberty_crc');assert.equal(p.situsAddress,'123 TEST ST');assert.equal(p.ownerDisplay,'Tamika Williams');assert.equal(p.ownerGreeting,'');
 assert.equal(p.sourceUpdatedAt,'2025-11-04T00:00:00.000Z');assert.equal(p.taxYear,undefined);assert.equal(p.city,undefined);assert.equal(p.zip,undefined);assert.equal(p.restrictions.noAdvertisingMail,true);assert.ok(p.badges.includes('GIS edit date is not ownership verification'));
 assert.equal(normalizeParcel('liberty_ga',{...attrs,Parcels_PIN:'',Parcel_Number:'OTHER'}),null);assert.equal(fixture({last_edited_date:null}).sourceUpdatedAt,undefined);
});
test('Liberty empty or zero house number needs explicit rep confirmation, not a street guess',()=>{
 flags();for(const House_No of ['','0']){const p=fixture({House_No});const s=selection(p);assert.throws(()=>confirmParcelSelection(s,context,address,'Tamika Williams'));assert.equal(confirmParcelSelection({...s,houseNumberConfirmed:true},context,address,'Tamika Williams')!.houseNumberConfirmed,true);}
});
test('Liberty provider sends bounded spatial/selected property fields and preserves polygon',async()=>{
 let requested:URL|undefined;const provider=new LibertyCRC((async(input:any)=>{requested=new URL(String(input));return Response.json({features:[{attributes:attrs,geometry}]});}) as typeof fetch);
 const result=await provider.lookup(point,new AbortController().signal);assert.equal(result.status,'ok');assert.deepEqual(result.candidates[0].geometry,geometry);assert.equal(requested!.origin,'https://maps.crc.ga.gov');assert.equal(requested!.searchParams.get('outFields'),PARCEL_FIELDS.liberty_ga);assert.equal(requested!.searchParams.get('resultRecordCount'),'20');assert.equal(requested!.searchParams.has('where'),false);assert.equal(requested!.searchParams.has('distance'),false);
 await provider.nearby(point,1000,new AbortController().signal);assert.equal(requested!.searchParams.get('distance'),'30');
});
test('Liberty egress has its own flag and rejects mailing/bulk/redirect/other layer access',async()=>{
 const u=new URL(PARCEL_ENDPOINTS.liberty_ga);for(const [k,v] of Object.entries({f:'json',geometry:`${point.lon},${point.lat}`,geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:PARCEL_FIELDS.liberty_ga,returnGeometry:'true',outSR:'4326',resultRecordCount:'20'}))u.searchParams.set(k,v);
 const f={pilot:true,rehearsal:false,parcel:true,chatham:true,liberty:true};assert.ok(allowedParcelUrl(u,undefined,f));assert.equal(allowedParcelUrl(u,undefined,{...f,liberty:false}),undefined);assert.equal(allowedParcelUrl(u,undefined,{...f,rehearsal:true}),undefined);
 for(const [k,v] of [['where','1=1'],['outFields','*'],['resultRecordCount','1000'],['outFields','Owner_Name,Mailing_Address'],['distance','500']]){const bad=new URL(u);bad.searchParams.set(k,v);assert.equal(allowedParcelUrl(bad,undefined,f),undefined);}
 const bad=new URL(u);bad.pathname=bad.pathname.replace('/0/','/1/');assert.equal(allowedParcelUrl(bad,undefined,f),undefined);
 const g=createParcelEgressGuard((async(_input:any,init:any)=>{assert.equal(init.redirect,'error');assert.equal(g.socketAllowed({host:'maps.crc.ga.gov',port:443}),true);assert.equal(g.socketAllowed({host:'pub.sagis.org',port:443}),false);return Response.json({});}) as typeof fetch,()=>f,'/tmp/liberty-test-db');assert.equal(g.socketAllowed({host:'maps.crc.ga.gov',port:443}),false);await g.fetch(u);assert.equal(g.socketAllowed({host:'maps.crc.ga.gov',port:443}),false);
});
test('Unapproved Liberty tester performs no cache/provider calls, even with prior memo',async()=>{
 let reads=0,calls=0;const cache:ParcelCache={nearby:async()=>{reads++;return[]},put:async()=>{}};const provider={countyId:'liberty_ga' as const,lookup:async()=>{calls++;return{status:'ok' as const,candidates:[fixture()]}},nearby:async()=>{throw Error('Unexpected buffer')}};
 const service=new ParcelLookupService(cache,{liberty_ga:provider},async()=>({city:'Hinesville',state:'GA',zip:'31313'}));
 assert.equal((await service.lookup(point,{mode:'tap',allowChatham:true})).status,'unsupported');assert.equal(calls+reads,0);
 const good=await service.lookup(point,{mode:'tap',allowChatham:false,allowLiberty:true});assert.equal(good.candidates[0].completeAddress,address);assert.equal(good.ambiguous,false);
 const before=calls+reads;assert.equal((await service.lookup(point,{mode:'tap',allowChatham:true,allowLiberty:false})).status,'unsupported');assert.equal(calls+reads,before);
});
test('Liberty empty point then30m miss never switches county',async()=>{
 let n=0;const provider={countyId:'liberty_ga' as const,lookup:async()=>{n++;return{status:'empty' as const,candidates:[]}},nearby:async(_point:Point,d:number)=>{n++;assert.equal(d,30);return{status:'empty' as const,candidates:[]}}};
 const service=new ParcelLookupService({nearby:async()=>[],put:async()=>{}},{liberty_ga:provider});const r=await service.lookup(point,{mode:'tap',allowChatham:true,allowLiberty:true});assert.equal(r.status,'empty');assert.equal(r.countyId,'liberty_ga');assert.equal(n,2);
});
test('Liberty TTL7d and county/source identity remain independent from existing counties',()=>{
 const now=Date.UTC(2026,9,8),p={...fixture(),fetchedAt:new Date(now-7*86400000).toISOString()};assert.equal(cacheFresh(p,now),false);assert.equal(cacheFresh({...p,fetchedAt:new Date(now-6*86400000).toISOString()},now),true);
 assert.notEqual(parcelKey(p),parcelKey({...p,countyId:'fulton_ga',source:'fulton_arcgis'}));assert.notEqual(parcelKey(p),parcelKey({...p,countyId:'chatham_ga',source:'chatham_sagis'}));
});
test('Liberty actual-person copy/edit/save/review is signed, restricted and tester-only',()=>{
 flags();const p=fixture(),s=selection(p),saved=confirmParcelSelection(s,context,address,'Tamika A Corrected')!;assert.equal(saved.ownerRaw,attrs.Owner_Name);assert.equal(saved.ownerContact!.originalFirstName,'Tamika A');assert.equal(saved.ownerContact!.nameEdited,true);assert.equal(saved.ownerContact!.restrictions.noAdvertisingMail,true);assert.equal(saved.restrictions.noAdvertisingMail,true);assert.equal(visitForReview({parcelPrefill:saved,contactName:null},1).contactName,'Tamika A Corrected');
 assert.equal(visitForReview({parcelPrefill:saved,contactName:null},2).contactName,null);assert.throws(()=>confirmParcelSelection({...s,confirmationToken:signParcel({...p,source:'chatham_sagis'},context)},context,address,'Tamika Williams'));
 process.env.PULSIA_PARCEL_LIBERTY_TESTER_IDS='';assert.equal(libertyTesterAllowed(1),false);assert.throws(()=>confirmParcelSelection(s,context,address,'Tamika Williams'));assert.equal(visitForReview({parcelPrefill:saved,contactName:null},1).parcelPrefill,null);flags();
 for(const purpose of ['advertising_mail','mailer_labels'] as const)assert.throws(()=>restrictedParcelOutput(saved,purpose));const sync=restrictedParcelOutput(saved,'downstream_sync');assert.equal(sync.restrictions.noAdvertisingMail,true);assert.equal('ownerContact' in sync,false);
});
test('Liberty entities, compound names and ambiguous joint owners cannot fill resident names',()=>{
 flags();for(const Owner_Name of ['HOMES FOR ALL LLC','FAMILY TRUST','SMITH JOHN ROBERT','NGUYEN LAN & TRAN MINH'])assert.throws(()=>confirmParcelSelection(selection(fixture({Owner_Name})),context,address,'Invented Person'));
 const p=fixture({Owner_Name:'SMITH JOHN & MARY*'}),s=selection(p);assert.equal(confirmParcelSelection({...s,ownerContact:{...s.ownerContact,personIndex:1}},context,address,'Mary Smith')!.ownerContact!.originalFirstName,'Mary');
});
