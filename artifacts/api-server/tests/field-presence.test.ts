import assert from 'node:assert/strict';
import {test} from 'node:test';
import {FieldPresenceStore,PresenceConflict} from '../src/lib/field-presence-store';
import {PRESENCE_TTL_MS,PRESENCE_MAX_MS} from '../../../lib/field-presence';
const input={teamId:1,campaignId:2,userId:3,repName:'Fictional Rep',parcelKey:'["fulton_ga","fulton_arcgis","FICT-1"]',address:'1 FICTIONAL LN, Atlanta, GA 30303',lat:33.75,lng:-84.39};
test('activity is short lived, scoped, bounded and has no private draft fields',()=>{
 let now=10000;const s=new FieldPresenceStore(()=>now),p=s.claim(input);
 assert.equal(p.expiresAt,now+PRESENCE_TTL_MS);assert.deepEqual(Object.keys(p).sort(),['id','campaignId','userId','repName','parcelKey','address','lat','lng','expiresAt'].sort());
 assert.equal(s.list(1,2).length,1);assert.equal(s.list(8,2).length,0);assert.equal(s.list(1,9).length,0);
 assert.equal(s.renew(1,2,99,p.id),null);s.leave(1,2,99,p.id);assert.equal(s.list(1,2).length,1);
 now+=PRESENCE_TTL_MS;assert.equal(s.list(1,2).length,0);assert.equal(s.renew(1,2,3,p.id),null);
});
test('atomic conflict never displaces another rep or clears own previous home',()=>{
 const s=new FieldPresenceStore(),a=s.claim(input),other=s.claim({...input,userId:4,parcelKey:'FICT-2'});
 assert.throws(()=>s.claim({...input,userId:4}),PresenceConflict);assert.equal(s.list(1,2).length,2);assert.equal(s.list(1,2).find(p=>p.userId===4)?.id,other.id);
 assert.equal(s.claim(input).id,a.id);const replacement=s.claim({...input,parcelKey:'FICT-3'});assert.notEqual(replacement.id,a.id);
 s.leave(1,2,3,a.id);assert.equal(s.list(1,2).find(p=>p.userId===3)?.id,replacement.id);
 s.saved(1,2,3,'FICT-3');assert.equal(s.list(1,2).length,1);
});
test('at most one active home per rep across team campaigns; hard expiry requires explicit new claim',()=>{
 let now=1000;const s=new FieldPresenceStore(()=>now),a=s.claim(input);
 for(let n=0;n<40;n++){now+=90000;s.renew(1,2,3,a.id);}
 assert.equal(s.list(1,2).length,0);assert.equal(now,1000+PRESENCE_MAX_MS);
 const b=s.claim(input);assert.notEqual(a.id,b.id);s.claim({...input,campaignId:7});assert.equal(s.list(1,2).length,0);assert.equal(s.list(1,7).length,1);
});
test('same-property taps preserve original anchor, operation UUID and activity start',()=>{
 let now=1000;const s=new FieldPresenceStore(()=>now),op='00000000-0000-4000-8000-000000000001',first=s.claim(input,op);now+=100;
 const second=s.claim({...input,lat:input.lat+.00002,lng:input.lng-.00002},'00000000-0000-4000-8000-000000000002');
 assert.equal(second.id,first.id);assert.equal(second.lat,first.lat);assert.equal(second.lng,first.lng);assert.equal(s.list(1,2).length,1);
 now=1000+PRESENCE_MAX_MS;assert.equal(s.list(1,2).length,0);assert.equal(s.claim(input,op).id,op);
});
test('operation IDs cannot be borrowed by another actor, campaign or property',()=>{
 const s=new FieldPresenceStore(),a=s.claim(input,'00000000-0000-4000-8000-000000000001');
 for(const change of [{userId:4,parcelKey:'elsewhere'},{campaignId:7},{parcelKey:'elsewhere'}])assert.throws(()=>s.claim({...input,...change},a.id),PresenceConflict);
 assert.equal(s.list(1,2).length,1);
});
