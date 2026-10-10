import assert from 'node:assert/strict';
import {test} from 'node:test';
import {allowedParcelUrl,createParcelEgressGuard,type ParcelEgressFlags} from '../src/lib/parcel-egress-policy';
import {PARCEL_ENDPOINTS,PARCEL_FIELDS} from '../src/lib/parcel-providers';
const flags:ParcelEgressFlags={pilot:true,rehearsal:false,parcel:true,chatham:true};
function query(county:'fulton_ga'|'chatham_ga'='fulton_ga',buffer=false){const u=new URL(PARCEL_ENDPOINTS[county]);for(const[k,v]of Object.entries({f:'json',geometry:'-84.39,33.75',geometryType:'esriGeometryPoint',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:PARCEL_FIELDS[county],returnGeometry:'true',resultRecordCount:'20',...(buffer?{distance:'30',units:'esriSRUnit_Meter'}:{})}))u.searchParams.set(k,v);return u;}
test('Exact bounded Fulton/Chatham adapter point and30m requests allowed only in flagged pilot',()=>{
 for(const county of ['fulton_ga','chatham_ga'] as const)for(const buffer of [false,true])assert.ok(allowedParcelUrl(query(county,buffer),undefined,flags));
 for(const disabled of [{...flags,pilot:false},{...flags,rehearsal:true},{...flags,parcel:false}])assert.equal(allowedParcelUrl(query(),undefined,disabled),undefined);
 assert.equal(allowedParcelUrl(query('chatham_ga'),undefined,{...flags,chatham:false}),undefined);
});
test('No bulk/mailing fields, mirrors, query scans, private destinations, redirected or nonGET requests',()=>{
 const variants=[(u:URL)=>u.searchParams.set('where','1=1'),(u:URL)=>u.searchParams.set('outFields','*'),(u:URL)=>u.searchParams.set('outFields',PARCEL_FIELDS.fulton_ga+',OwnerAddr1'),(u:URL)=>u.searchParams.set('resultRecordCount','2000'),(u:URL)=>u.searchParams.set('distance','100'),(u:URL)=>u.searchParams.set('geometry','-81,32,-80,33'),(u:URL)=>u.searchParams.append('geometry','-84,33'),(u:URL)=>{u.pathname+='/';},(u:URL)=>{u.username='owner';},(u:URL)=>{u.hostname='127.0.0.1';},(u:URL)=>{u.hostname='gismaps.fultoncountyga.gov.evil.test';},(u:URL)=>{u.protocol='http:';},(u:URL)=>{u.port='8443';}];
 for(const mutate of variants){const u=query();mutate(u);assert.equal(allowedParcelUrl(u,undefined,flags),undefined,String(u));}
 assert.equal(allowedParcelUrl(query(),{method:'POST'},flags),undefined);
 assert.equal(allowedParcelUrl(new Request(query(),{method:'POST'}),undefined,flags),undefined);
});
test('Property locality reverse only, not arbitrary geocoder searches or ad/mailer providers',()=>{
 const u=new URL('https://nominatim.openstreetmap.org/reverse?lat=33.75&lon=-84.39&format=jsonv2&addressdetails=1&zoom=18');assert.ok(allowedParcelUrl(u,undefined,flags));
 u.pathname='/search';assert.equal(allowedParcelUrl(u,undefined,flags),undefined);
 assert.equal(allowedParcelUrl('https://api.mailer.test/audience',undefined,flags),undefined);
});
test('Native HTTPS TCP exists only during the validated fetch; DB socket retained, everything else denied',async()=>{
 let calls=0;const dbSocket='/tmp/isolated/.s.PGSQL.25439';
 const native=(async(input:any,init:any)=>{calls++;const u=new URL(input);assert.equal(init.redirect,'error');assert.equal(guard.socketAllowed({host:u.hostname,port:443}),true);assert.equal(guard.socketAllowed({host:'169.254.169.254',port:443}),false);assert.equal(guard.socketAllowed({host:u.hostname,port:80}),false);assert.equal(guard.socketAllowed({path:'/other/db/socket'}),false);await Promise.resolve();assert.equal(guard.socketAllowed({host:u.hostname,port:443}),true);return Response.json({features:[]});}) as typeof fetch;
 const guard=createParcelEgressGuard(native,()=>flags,dbSocket);assert.equal(guard.socketAllowed({path:dbSocket}),true);assert.equal(guard.socketAllowed({host:'gismaps.fultoncountyga.gov',port:443}),false);
 await guard.fetch(query(),{redirect:'follow'});assert.equal(guard.socketAllowed({host:'gismaps.fultoncountyga.gov',port:443}),false);
 await assert.rejects(guard.fetch('https://api.mailer.test/audience'));assert.equal(calls,1);
 const rehearsal=createParcelEgressGuard(native,()=>({...flags,rehearsal:true}),dbSocket);await assert.rejects(rehearsal.fetch(query()));assert.equal(calls,1);
});
