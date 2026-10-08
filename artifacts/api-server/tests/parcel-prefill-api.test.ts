import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { test } from 'node:test';

test('Parcel pilot API/DB: confirmed persistence, edited-owner taint, private display, forbidden mailers and cache', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');assert.equal(url.pathname,'/pulsia_ga_disposable');assert.match(url.searchParams.get('host') ?? '',/^\/tmp\/pulsia-ga-/);
  process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';process.env.PULSIA_PARCEL_CHATHAM_PILOT='true';
  process.env.PULSIA_PILOT_ORIGIN='https://pulsia-georgia.trustmvs.com';
  const realFetch = globalThis.fetch;let upstreamCalls=0,blocked=false,dense=false;const queryDistances:(string|null)[]=[];
  globalThis.fetch = async (input:any,init?:RequestInit) => {
    const u = new URL(String(input));
    if (u.host === 'gismaps.fultoncountyga.gov' || u.host === 'pub.sagis.org') {
      upstreamCalls++;queryDistances.push(u.searchParams.get('distance')); if(blocked) return new Response('{}',{status:503});
      const [lon,lat] = u.searchParams.get('geometry')!.split(',').map(Number);
      const isFulton = u.host === 'gismaps.fultoncountyga.gov';
      const attrs = isFulton ? {ParcelID:' SAME 001 ',TaxYear:2026,Address:'123 ISOLATED PARCEL ST',AddrNumber:'123',Owner:'SMITH JOHN & MARY*',LUCode:'100',ClassCode:'R',LivUnits:1} : {PIN:' SAME 001 ',Owner:'SOUTH P',Owner2:'OINT* ',PropAddress_Full:'151 ISOLATED PARCEL DR',PropAddress_Num:'151',PropAddress_City:'TYBEE ISLAND',PropAddress_State:'GA',PropAddress_Zip:'31328',Date_Updated:Date.UTC(2026,8,20),Sale_Price:0,YearBuilt:null};
      const feature={attributes:attrs,geometry:{rings:[[[lon-.00004,lat-.00004],[lon+.00004,lat-.00004],[lon+.00004,lat+.00004],[lon-.00004,lat+.00004],[lon-.00004,lat-.00004]]]}};
      const neighbor={attributes:{...attrs,ParcelID:' DENSE NEIGHBOR '},geometry:{rings:feature.geometry.rings.map(ring=>ring.map(([x,y])=>[x+.00009,y]))}};
      return Response.json({features:[feature,...(dense?[neighbor]:[])]});
    }
    if (u.host === 'nominatim.openstreetmap.org') return Response.json({address:{city:'Atlanta',state:'Georgia',postcode:'30303'}});
    return realFetch(input,init);
  };
  const {pool} = await import('@workspace/db');const {hashPassword}=await import('../src/lib/password');const {onboardExplicitTeam}=await import('../src/lib/team-onboarding');const {default:app}=await import('../src/app');
  const tag=Date.now(),password='Parcel-fixture-only-password-123!';
  const users=(await pool.query("INSERT INTO users(username,first_name,last_name,role,password_hash,must_reset) VALUES($1,'Parcel','Fixture','manager',$3,false),($2,'Foreign','Fixture','manager',$3,false) RETURNING id,username",['Parcel Fixture '+tag,'Parcel Foreign '+tag,hashPassword(password)])).rows;
  const owner=users[0],foreign=users[1];process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS=String(owner.id);
  const team=await onboardExplicitTeam({workspace:{name:'Parcel fixture',slug:'parcel-fixture-'+tag,stateCode:'GA',timezone:'America/New_York'},team:{name:'Parcel fixture',slug:'parcel-fixture'},members:[{userId:owner.id,role:'leader'}]});
  await onboardExplicitTeam({workspace:{name:'Foreign parcel fixture',slug:'parcel-foreign-'+tag,stateCode:'GA'},team:{name:'Foreign fixture',slug:'parcel-foreign'},members:[{userId:foreign.id,role:'leader'}]});
  await pool.query("INSERT INTO products(code,name,category,status) VALUES('solar','Solar','home_services','active'),('hvac','HVAC','home_services','active') ON CONFLICT(code) DO NOTHING");
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const base='http://127.0.0.1:'+(server.address() as any).port;
  const checks:string[]=[];const check=(s:string,ok:unknown)=>{assert.ok(ok,s);checks.push(s);};
  async function request(path:string,method='GET',cookie='',body?:unknown) { const r=await realFetch(base+'/api'+path,{method,headers:{cookie,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json().catch(()=>null),cookie:r.headers.get('set-cookie')?.split(';')[0] ?? ''}; }
  try {
    const login=await request('/auth/login','POST','',{username:owner.username,password}),other=await request('/auth/login','POST','',{username:foreign.username,password});assert.equal(login.status,200);
    const memberships=(await pool.query('SELECT id FROM team_memberships WHERE team_id=$1',[team.teamId])).rows;
    const setup=await request('/field-capture/setup','POST',login.cookie,{name:'Parcel fixture',startDate:new Date().toISOString().slice(0,10),endDate:'2026-12-31',teamMembershipIds:memberships.map(m=>m.id),acknowledge:'Georgia GPS capture; no imported homes; team-shared pins'});assert.equal(setup.status,201,JSON.stringify(setup.body));
    const campaignId=setup.body.campaignId,capture=await request('/field-capture?campaignId='+campaignId,'GET',login.cookie),neighborhoodId=capture.body.neighborhood.id;
    const lookupPath=`/parcel-prefill/lookup?lat=33.75&lon=-84.39&accuracy=10&mode=gps&campaignId=${campaignId}`;
    check('Unauthenticated parcel lookup denied',(await request(lookupPath)).status===401);
    check('Foreign campaign lookup denied',(await request(lookupPath,'GET',other.cookie)).status===404);
    const first=await request(lookupPath,'GET',login.cookie);assert.equal(first.body.status,'ok',JSON.stringify(first.body));const candidate=first.body.candidates[0];
    check('Fulton property locality completes address',candidate.completeAddress==='123 ISOLATED PARCEL ST, Atlanta, GA 30303');
    check('Fulton original owner and literal ID retained',candidate.ownerRaw==='SMITH JOHN & MARY*'&&candidate.parcelId===' SAME 001 '&&candidate.ownerDisplay==='John & Mary Smith');
    const calls=upstreamCalls,second=await request(lookupPath,'GET',login.cookie);check('Second lookup uses candidate cache',second.body.candidates[0].cached&&upstreamCalls===calls);
    dense=true;
    const tapPath=lookupPath.replace('mode=gps','mode=tap').replace('accuracy=10','accuracy=80');
    const tap=await request(tapPath+'&refresh=true','GET',login.cookie);
    check('Dense roof tap opens one inside candidate despite nearby lot and poor GPS',tap.status===200&&tap.body.status==='ok'&&!tap.body.ambiguous&&tap.body.candidates.length===1&&tap.body.candidates[0].parcelId===candidate.parcelId&&tap.body.candidates[0].confidence==='inside');
    check('Successful roof tap does not request a30m expansion',queryDistances.at(-1)===null);
    const tapRepeat=await request(tapPath,'GET',login.cookie);check('Cached roof tap remains one unconfirmed restricted candidate',!tapRepeat.body.ambiguous&&tapRepeat.body.candidates.length===1&&tapRepeat.body.candidates[0].cached&&tapRepeat.body.candidates[0].restrictions.noAdvertisingMail&&!('confirmedAt' in tapRepeat.body.candidates[0]));
    dense=false;
    const door={campaignId,neighborhoodId,outcome:'not_home',latitude:33.75,longitude:-84.39,locationConfirmed:true,stateCode:'GA',streetAddress:candidate.completeAddress,clientRequestId:randomUUID(),parcelSelection:{confirmationToken:candidate.confirmationToken,confirmed:true,ownerDisplay:'Rep edited owner',ownerGreeting:''}};
    check('Unconfirmed source selection blocked',(await request('/visits','POST',login.cookie,{...door,parcelSelection:{...door.parcelSelection,confirmed:false}})).status===400);
    check('Tampered source token blocked',(await request('/visits','POST',login.cookie,{...door,parcelSelection:{...door.parcelSelection,confirmationToken:candidate.confirmationToken+'x'}})).status===400);
    check('Token cannot be reused for another pin',(await request('/visits','POST',login.cookie,{...door,longitude:-84.38})).status===400);
    const saved=await request('/visits','POST',login.cookie,door);assert.equal(saved.status,201,JSON.stringify(saved.body));const read=await request('/visits/'+saved.body.id,'GET',login.cookie);
    check('Raw owner, edits and restriction persist through readback',read.body.parcelPrefill.ownerRaw===candidate.ownerRaw&&read.body.parcelPrefill.ownerDisplay==='Rep edited owner'&&read.body.parcelPrefill.edits.ownerDisplay&&read.body.noAdvertisingMail&&read.body.parcelPrefill.restrictions.noAdvertisingMail);
    check('County owner is never assigned to resident contact',read.body.contactName===null);
    const homes=await request('/homes?campaignId='+campaignId,'GET',login.cookie);check('County owner is not broadcast on shared map pins',homes.body[0].ownerName===null);
    const repeat=await request('/visits','POST',login.cookie,{...door,clientRequestId:randomUUID(),streetAddress:'124 EDITED PARCEL ST, Atlanta, GA 30303'});assert.equal(repeat.status,201,JSON.stringify(repeat.body));check('Same scoped parcel dedupes home after address edit',repeat.body.homeId===saved.body.homeId&&repeat.body.parcelPrefill.edits.address);
    check('Visit response retry stays idempotent',(await request('/visits','POST',login.cookie,door)).body.id===saved.body.id);
    const list=await request('/visits?campaignId='+campaignId,'GET',login.cookie);check('Bulk visit listing carries restriction but not parcel owners',list.body.every((r:any)=>r.noAdvertisingMail&&!('parcelPrefill' in r)));
    for(const purpose of ['advertising_mail','mailer_labels']) check('Edited county owner rejected for '+purpose,(await request(`/visits/${saved.body.id}/parcel-provenance?purpose=${purpose}`,'GET',login.cookie)).status===403);
    const sync=await request(`/visits/${saved.body.id}/parcel-provenance?purpose=downstream_sync`,'GET',login.cookie);check('Downstream metadata keeps restriction and excludes owner',sync.body.restrictions.noAdvertisingMail&&!('ownerDisplay' in sync.body)&&!('ownerRaw' in sync.body));
    check('Bulk county-owner export prohibited',(await request('/parcel-prefill/export','POST',login.cookie,{})).status===403);
    check('Foreign provenance read denied',(await request(`/visits/${saved.body.id}/parcel-provenance`,'GET',other.cookie)).status===404);
    const chPath=`/parcel-prefill/lookup?lat=32.0809&lon=-81.0912&mode=tap&campaignId=${campaignId}`;
    process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS='';const before=upstreamCalls;check('Chatham not queried for unapproved tester',(await request(chPath,'GET',login.cookie)).body.status==='unsupported'&&upstreamCalls===before);
    process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS=String(owner.id);const ch=await request(chPath,'GET',login.cookie);assert.equal(ch.body.status,'ok',JSON.stringify(ch.body));const cp=ch.body.candidates[0];
    check('Chatham separate situs composes complete address',cp.completeAddress==='151 ISOLATED PARCEL DR, TYBEE ISLAND, GA 31328');
    check('Chatham Owner2, null optional data and update date stay honest',cp.owner2Raw==='OINT* '&&cp.ownerAmbiguous&&!('taxYear' in cp)&&!('salePrice' in cp)&&!('yearBuilt' in cp)&&cp.sourceUpdatedAt==='2026-09-20T00:00:00.000Z');
    const caches=(await pool.query('SELECT county_id,source,parcel_id,no_advertising_mail FROM parcel_cache')).rows;
    check('Equal IDs in counties are distinct restricted cache records',caches.filter(r=>r.parcel_id===' SAME 001 ').length===2&&caches.every(r=>r.no_advertising_mail));
    blocked=true;
    const failed=await request(`/parcel-prefill/lookup?lat=33.8&lon=-84.4&mode=gps&campaignId=${campaignId}`,'GET',login.cookie);check('Blocked endpoint returns manual fallback',failed.body.status==='unavailable');
    const manual=await request('/visits','POST',login.cookie,{...door,latitude:33.8,longitude:-84.4,parcelSelection:undefined,streetAddress:'200 MANUAL FIXTURE LN, Atlanta, GA 30303',clientRequestId:randomUUID(),contactName:'Independently entered resident'});assert.equal(manual.status,201,JSON.stringify(manual.body));check('Manual visit saves despite blocked parcel endpoint',manual.body.parcelPrefill===null&&manual.body.contactName==='Independently entered resident');
    for(const streetAddress of ['0 TEST ST, Atlanta, GA 30303','SAN MARCO DR, TYBEE ISLAND, GA 31328']) check('Numberless door rejected: '+streetAddress,(await request('/visits','POST',login.cookie,{...door,parcelSelection:undefined,streetAddress,clientRequestId:randomUUID()})).status===400);
    // A legacy manually logged booked door has no parcel_identity yet. A setter
    // must not use new parcel provenance to bypass its booked-state protection.
    await pool.query("UPDATE homes SET current_status='booked' WHERE id=$1",[manual.body.homeId]);
    await pool.query("UPDATE team_memberships SET role='rep' WHERE user_id=$1 AND team_id=$2",[owner.id,team.teamId]);
    const {signParcel}=await import('../src/lib/parcel-confirmation');
    const legacyPoint={lat:33.8,lon:-84.4},legacyCandidate={...candidate,parcelId:' NEW LEGACY FIXTURE ',addressNumber:'200',completeAddress:manual.body.streetAddress,situsAddress:'200 MANUAL FIXTURE LN'};
    const legacySelection={confirmationToken:signParcel(legacyCandidate,{userId:owner.id,teamId:team.teamId,campaignId,point:legacyPoint}),confirmed:true,ownerDisplay:candidate.ownerDisplay,ownerGreeting:''};
    const denied=await request('/visits','POST',login.cookie,{...door,latitude:legacyPoint.lat,longitude:legacyPoint.lon,streetAddress:manual.body.streetAddress,parcelSelection:legacySelection,clientRequestId:randomUUID()});
    check('Parcel adoption cannot bypass legacy booked-door protection',denied.status===409&&(await pool.query('SELECT current_status FROM homes WHERE id=$1',[manual.body.homeId])).rows[0].current_status==='booked');
    await pool.query("UPDATE team_memberships SET role='leader' WHERE user_id=$1 AND team_id=$2",[owner.id,team.teamId]);
    blocked=false;const invalidated=await request('/parcel-prefill/report-wrong-owner','POST',login.cookie,{confirmationToken:candidate.confirmationToken,lat:33.75,lon:-84.39,campaignId});check('Report wrong owner invalidates scoped cache',invalidated.body.invalidated&&(await pool.query("SELECT count(*)::int n FROM parcel_cache WHERE county_id='fulton_ga'")).rows[0].n===0);
    check('DB rejects removing parcel restriction',await pool.query('UPDATE home_visits SET no_advertising_mail=false WHERE id=$1',[saved.body.id]).then(()=>false,e=>e.code==='23514'));
    const evidence={status:'PASS',checks,scope:'Real disposable PostgreSQL and authenticated API; explicitly mocked county responses, no live pilot data or actors'};fs.writeFileSync(process.env.GEORGIA_EVIDENCE_DIR+'/PARCEL-API-RESULT.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
  } finally { globalThis.fetch=realFetch;await new Promise<void>(r=>server.close(()=>r()));await pool.end(); }
});
