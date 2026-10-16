import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownerPersonOptions } from '../src/lib/parcel-owner';
import { normalizeParcel } from '../src/lib/parcel-providers';
import { confirmParcelSelection, signParcel, restrictedParcelOutput, visitForReview } from '../src/lib/parcel-confirmation';
import { restoreOwnerContactChoice } from '../../../lib/parcel-owner-draft';
const point = { lat: 33.75, lon: -84.39 }, context = { userId: 1, teamId: 2, campaignId: 3, point };
process.env.SESSION_SECRET='isolated-owner-contact-signing-secret';
process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';
function parcel(owner='SMITH JOHN & MARY*', owner2='') {
  return normalizeParcel('fulton_ga', { ParcelID:' LITERAL 01 ', Address:'123 TEST ST', AddrNumber:'123', Owner:owner, Owner2:owner2, TaxYear:2026 })!;
}
function selection(p=parcel(), personIndex=0) {
  const token=signParcel(p,context);
  return { confirmationToken:token, confirmed:true as const, ownerDisplay:p.ownerDisplay, ownerGreeting:'',
    ownerContact:{ personIndex, confirmedAtDoor:true as const, confirmationToken:token } };
}
const address='123 TEST ST, Atlanta, GA 30303';
test('Simple owner offers first/last only; joint owner offers two explicit people',()=>{
  assert.deepEqual(ownerPersonOptions('WILLIAMS TAMIKA'),[{firstName:'Tamika',lastName:'Williams'}]);
  assert.deepEqual(ownerPersonOptions('SMITH JOHN & MARY*'),[{firstName:'John',lastName:'Smith'},{firstName:'Mary',lastName:'Smith'}]);
  assert.deepEqual(ownerPersonOptions('SMITH JOHN A & MARY B*'),[{firstName:'John A',lastName:'Smith'},{firstName:'Mary B',lastName:'Smith'}]);
});
test('Suffix stays with primary person; apostrophes/hyphens and Unicode preserved',()=>{
  assert.deepEqual(ownerPersonOptions("O'NEILL JOHN JR & MARY"),[{firstName:'John',lastName:"O'Neill Jr"},{firstName:'Mary',lastName:"O'Neill"}]);
  assert.deepEqual(ownerPersonOptions('SMITH-JONES JOSÉ'),[{firstName:'José',lastName:'Smith-Jones'}]);
});
test('Entities, continuations, ambiguous name order and initials-only are not person shortcuts',()=>{
  for(const raw of ['HOMES FOR ALL LLC','JONES FAMILY TRUST','STATE OF GEORGIA','BANK N A','NGUYEN LAN & TRAN MINH','DE LA CRUZ JUAN','SMITH JOHN ROBERT','SMITH J','123 JOHN','SINGLE','']) assert.deepEqual(ownerPersonOptions(raw),[],raw);
  assert.deepEqual(ownerPersonOptions('SOUTH P','OINT* '),[]);
});
test('Explicit chosen person persists independently of editable owner label, with restriction and no proof token',()=>{
  const s={...selection(),ownerDisplay:'Rep edited label'},saved=confirmParcelSelection(s,context,address,'John Smith')!;
  assert.equal(saved.ownerRaw,'SMITH JOHN & MARY*');assert.equal(saved.ownerContact!.visitContactName,'John Smith');
  assert.equal(saved.ownerContact!.originalFirstName,'John');assert.equal(saved.ownerContact!.confirmedAtDoor,true);
  assert.equal(saved.ownerContact!.confirmedByUserId,1);assert.equal(saved.ownerContact!.nameEdited,false);
  assert.equal(saved.ownerContact!.restrictions.noAdvertisingMail,true);assert.equal('confirmationToken' in saved.ownerContact!,false);
});
test('Joint name selection and edits stay tainted; address confirmation does not imply person verification',()=>{
  const saved=confirmParcelSelection(selection(parcel(),1),context,address,'Mary Corrected')!;
  assert.equal(saved.ownerContact!.originalFirstName,'Mary');assert.equal(saved.ownerContact!.visitContactName,'Mary Corrected');assert.equal(saved.ownerContact!.nameEdited,true);
  const {ownerContact,...s}=selection();assert.equal(confirmParcelSelection(s,context,address,'Independent resident')!.ownerContact,undefined);
});
test('False confirmation, invalid person index and fabricated person fields are rejected',()=>{
  const s=selection();
  for(const ownerContact of [{...s.ownerContact,confirmedAtDoor:false},{...s.ownerContact,personIndex:2},{...s.ownerContact,personIndex:-1},{...s.ownerContact,personIndex:0.5},{...s.ownerContact,firstName:'Injected'}]) assert.throws(()=>confirmParcelSelection({...s,ownerContact},context,address,'John Smith'));
  assert.throws(()=>confirmParcelSelection(selection(parcel('WILLIAMS TAMIKA'),1),context,address,'Fake'));
});
test('Entity and ambiguous source cannot be converted into resident identity even with signed token',()=>{
  for(const raw of ['HOMES FOR ALL LLC','SMITH JOHN ROBERT']) assert.throws(()=>confirmParcelSelection(selection(parcel(raw)),context,address,'John Smith'));
});
test('Copy proof is bound to door, user, team, campaign, county/source/parcel and unchanged owner',()=>{
  const s=selection();
  for(const ctx of [{...context,userId:2},{...context,teamId:3},{...context,campaignId:4},{...context,point:{...point,lon:-84.38}}]) assert.throws(()=>confirmParcelSelection(s,ctx,address,'John Smith'));
  for(const changed of [{...parcel(),parcelId:' OTHER '},{...parcel(),ownerRaw:'JONES PAUL'},{...parcel(),countyId:'chatham_ga' as const,source:'chatham_sagis' as const}]) {
    const other=selection(changed);assert.throws(()=>confirmParcelSelection({...other,ownerContact:s.ownerContact},context,address,'John Smith'));
  }
  const refreshed=selection(parcel());assert.ok(confirmParcelSelection({...refreshed,ownerContact:s.ownerContact},context,address,'John Smith'));
});
test('Edited/copy names never leave downstream metadata or enter mailer/label exports',()=>{
  const saved=confirmParcelSelection(selection(),context,address,'Edited resident name')!;
  const sync=restrictedParcelOutput(saved,'downstream_sync');assert.equal(sync.restrictions.noAdvertisingMail,true);assert.equal('ownerContact' in sync,false);
  assert.equal(JSON.stringify(sync).includes('Edited resident name'),false);
  for(const purpose of ['advertising_mail','mailer_labels'] as const)assert.throws(()=>restrictedParcelOutput(saved,purpose));
});
test('Authorized individual review hydrates restricted name; disabled pilot hides county data',()=>{
  const p=confirmParcelSelection(selection(),context,address,'John Smith')!,visit={parcelPrefill:p,contactName:null};
  assert.equal(visitForReview(visit,1).contactName,'John Smith');assert.equal(visitForReview(visit,1).contactNameRestricted,true);
  process.env.PULSIA_PARCEL_PREFILL='false';assert.equal(visitForReview(visit,1).contactName,null);assert.equal(visitForReview(visit,1).parcelPrefill,null);process.env.PULSIA_PARCEL_PREFILL='true';
});
test('Chatham persisted contact review stays tester-only',()=>{
  process.env.PULSIA_PARCEL_CHATHAM_PILOT='true';process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS='1';
  const p={...parcel('WILLIAMS TAMIKA'),countyId:'chatham_ga' as const,source:'chatham_sagis' as const};
  const saved=confirmParcelSelection(selection(p),context,address,'Tamika Williams')!,visit={parcelPrefill:saved,contactName:null};
  assert.equal(visitForReview(visit,1).contactName,'Tamika Williams');assert.equal(visitForReview(visit,2).contactName,null);assert.equal(visitForReview(visit,2).parcelPrefill,null);
  process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS='';assert.throws(()=>confirmParcelSelection(selection(p),context,address,'Tamika Williams'));
});
test('Drafts keep source proof, reject malformed/expired/entity source and decode Unicode',()=>{
  const s=selection(parcel('SMITH-JONES JOSÉ')),choice=s.ownerContact;
  assert.deepEqual(restoreOwnerContactChoice(choice),choice);
  assert.equal(restoreOwnerContactChoice(choice,Date.now()+3600001),null);
  for(const invalid of [null,{}, {...choice,confirmedAtDoor:false},{...choice,personIndex:2},{...choice,confirmationToken:'bad'}])assert.equal(restoreOwnerContactChoice(invalid),null);
  assert.equal(restoreOwnerContactChoice(selection(parcel('HOMES FOR ALL LLC')).ownerContact),null);
});
