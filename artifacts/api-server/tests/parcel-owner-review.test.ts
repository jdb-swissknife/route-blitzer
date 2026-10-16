import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ownerNameReviewAllowed, reviewedOwnerPerson, ownerPersonOptions, parseOwner} from '../src/lib/parcel-owner';
import {normalizeParcel} from '../src/lib/parcel-providers';
import {confirmParcelSelection, signParcel, restrictedParcelOutput, visitForReview} from '../src/lib/parcel-confirmation';
import {restoreOwnerContactChoice} from '../../../lib/parcel-owner-draft';
const context={userId:1,teamId:2,campaignId:3,point:{lat:32.0809,lon:-81.0912}};
process.env.SESSION_SECRET='isolated-reviewed-owner-name-test-secret';
process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';
process.env.PULSIA_PARCEL_CHATHAM_PILOT='true';process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS='1';
// Real reported source strings, fictional identifier/location; no live writes.
const address='169 GREYFIELD CIR, PORT WENTWORTH, GA 31407';
function fixture(raw='POVEDA ANGEL ULLOA',second='') {
 return {...normalizeParcel('chatham_ga',{PIN:' FICTIONAL REVIEW CASE ',Owner:raw,Owner2:second,
  PropAddress_Full:'169 GREYFIELD CIR',PropAddress_Num:'169',PropAddress_City:'PORT WENTWORTH',PropAddress_State:'GA',PropAddress_Zip:'31407'})!,lookupMode:'tap' as const};
}
// Example explicit human split only; NOT an assertion of this owner's identity.
const reviewedName={firstName:'Angel',lastName:'Poveda Ulloa'};
function selection(p=fixture()) {
 const token=signParcel(p,context);
 return {confirmationToken:token,confirmed:true as const,ownerDisplay:p.ownerDisplay,ownerGreeting:'',
  ownerContact:{personIndex:0,confirmedAtDoor:true as const,confirmationToken:token,reviewedName}};
}
test('Greyfield full label remains ambiguous with no auto-split, but explicit review is available',()=>{
 assert.equal(parseOwner('POVEDA ANGEL ULLOA').ambiguous,true);
 assert.deepEqual(ownerPersonOptions('POVEDA ANGEL ULLOA'),[]);
 assert.equal(ownerNameReviewAllowed('POVEDA ANGEL ULLOA'),true);
 assert.deepEqual(reviewedOwnerPerson('POVEDA ANGEL ULLOA','',reviewedName),reviewedName);
 assert.deepEqual(reviewedOwnerPerson('POVEDA ANGEL ULLOA','',{firstName:'Angel Ulloa',lastName:'Poveda'}),{firstName:'Angel Ulloa',lastName:'Poveda'});
});
for(const raw of ['DE LA CRUZ JUAN',"GARCÍA MARÍA JOSÉ",'SMITH JOHN ROBERT'])test('Complete ambiguous single label permits explicit review: '+raw,()=>{
 assert.equal(ownerNameReviewAllowed(raw),true);assert.deepEqual(ownerPersonOptions(raw),[]);
});
for(const [raw,second] of [
 ['HOMES FOR ALL LLC',''],['JONES FAMILY TRUST',''],['STATE OF GEORGIA',''],
 ['SMITH JOHN & MARY*',''],['NGUYEN LAN & TRAN MINH',''],['SOUTH P','OINT* '],
 ['POVEDA ANGEL ULLOA','LIU JUAN*'],['POVEDA ANGEL ULLOA','MARY'],
 ['ZHANG YONG','LIU JUAN*'],['WILLIAMS TAMIKA',''],['SMITH J ROBERT',''],
 ['SINGLE',''],['123 ANGEL ULLOA',''],['SMITH JOHN AND MARY',''],
 ['SMITH JOHN; JONES PAUL',''],['SMITH JOHN\nJONES PAUL',''],
 ['ONE TWO THREE FOUR FIVE SIX SEVEN',''],['',''],
])test('Review cannot turn unsafe/multiple/entity/simple source into inferred person: '+raw+' / '+second,()=>{
 assert.equal(ownerNameReviewAllowed(raw,second),false);
 assert.equal(reviewedOwnerPerson(raw,second,reviewedName),null);
 assert.throws(()=>confirmParcelSelection(selection(fixture(raw,second)),context,address,'Angel Poveda Ulloa',true));
});
test('Missing, malformed, numeric and oversized reviewed fields are rejected',()=>{
 for(const value of [null,{}, {firstName:'',lastName:'Ulloa'}, {firstName:'Angel',lastName:' '}, {firstName:123,lastName:'Ulloa'},
  {firstName:'123',lastName:'Ulloa'},{firstName:'<script>',lastName:'Ulloa'},{firstName:'Angel\nOther',lastName:'Ulloa'},
  {firstName:'A'.repeat(101),lastName:'Ulloa'}])assert.equal(reviewedOwnerPerson('POVEDA ANGEL ULLOA','',value),null);
 for(const reviewedName of [{firstName:'',lastName:'Ulloa'},{firstName:'Angel',lastName:'123'},{firstName:'Angel',lastName:'Ulloa',extra:true}]){
  const s=selection();assert.throws(()=>confirmParcelSelection({...s,ownerContact:{...s.ownerContact,reviewedName}},context,address,'Angel Ulloa',true));
 }
});
test('Manual split is explicitly marked reviewed; raw county text, restriction and editable name survive',()=>{
 const p=fixture(),s=selection(p),saved=confirmParcelSelection(s,context,address,'Angel Corrected',true)!;
 assert.equal(saved.ownerRaw,'POVEDA ANGEL ULLOA');assert.equal(saved.owner2Raw,'');
 assert.equal(saved.ownerAmbiguous,true);assert.equal(saved.ownerGreeting,'');
 assert.deepEqual(saved.ownerContact!.reviewedName,reviewedName);assert.equal(saved.ownerContact!.nameInterpretation,'rep_reviewed');
 assert.equal(saved.ownerContact!.originalFirstName,'Angel');assert.equal(saved.ownerContact!.originalLastName,'Poveda Ulloa');
 assert.equal(saved.ownerContact!.visitContactName,'Angel Corrected');assert.equal(saved.ownerContact!.nameEdited,true);
 assert.equal(saved.ownerContact!.restrictions.noAdvertisingMail,true);assert.equal('confirmationToken' in saved.ownerContact!,false);
 assert.equal(visitForReview({parcelPrefill:saved,contactName:null},1).contactName,'Angel Corrected');
 assert.equal(visitForReview({parcelPrefill:saved,contactName:null},2).contactName,null);
 for(const purpose of ['advertising_mail','mailer_labels'] as const)assert.throws(()=>restrictedParcelOutput(saved,purpose));
 assert.equal('ownerContact' in restrictedParcelOutput(saved,'downstream_sync'),false);
});
test('Review still requires true home/person confirmation, sole source index and unchanged signed source',()=>{
 const s=selection();
 assert.throws(()=>confirmParcelSelection({...s,confirmed:false},context,address,'Angel Poveda Ulloa',true));
 for(const change of [{confirmedAtDoor:false},{personIndex:1},{personIndex:2},{confirmationToken:s.ownerContact.confirmationToken+'x'}]){
  assert.throws(()=>confirmParcelSelection({...s,ownerContact:{...s.ownerContact,...change}},context,address,'Angel Poveda Ulloa',true));
 }
 const {reviewedName:_,...automatic}=s.ownerContact;
 assert.throws(()=>confirmParcelSelection({...s,ownerContact:automatic},context,address,'Angel Poveda Ulloa',true));
 const {ownerContact:__,...homeOnly}=s;assert.equal(confirmParcelSelection(homeOnly,context,address,null,true)!.ownerContact,undefined);
 for(const changed of [{...fixture(),parcelId:' OTHER '},fixture('SMITH JOHN ROBERT')]){
  const other=selection(changed);assert.throws(()=>confirmParcelSelection({...other,ownerContact:s.ownerContact},context,address,'Angel Poveda Ulloa',true));
 }
 for(const ctx of [{...context,userId:2},{...context,teamId:4},{...context,campaignId:8},{...context,point:{...context.point,lat:32.1}}])assert.throws(()=>confirmParcelSelection(s,ctx,address,'Angel Poveda Ulloa',true));
});
test('Draft review preserves its exact split, Unicode and proof, but not malformed/expired/unsafe source',()=>{
 const choice=selection().ownerContact;assert.deepEqual(restoreOwnerContactChoice(choice),choice);
 assert.equal(restoreOwnerContactChoice(choice,Date.now()+3600001),null);
 for(const changed of [{personIndex:1},{confirmedAtDoor:false},{reviewedName:{firstName:'',lastName:'Ulloa'}}])assert.equal(restoreOwnerContactChoice({...choice,...changed}),null);
 const unicode={...choice,reviewedName:{firstName:'Ángel',lastName:'Poveda Ulloa'}};
 assert.deepEqual(restoreOwnerContactChoice(unicode),unicode);
 assert.equal(restoreOwnerContactChoice(selection(fixture('HOMES FOR ALL LLC')).ownerContact),null);
});
