import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { test } from 'node:test';
import { verifyVisitRetries } from './visit-retry-cases';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

test('Georgia pilot: real disposable persistence, invites, zero homes, retry, handoff and isolation', async () => {
  const testDb=new URL(process.env.DATABASE_URL ?? '');
  assert.equal(testDb.pathname,'/pulsia_ga_disposable');
  assert.match(testDb.searchParams.get('host') ?? '', /^\/tmp\/pulsia-ga-/);
  process.env.PULSIA_GEORGIA_PILOT='true';
  process.env.PULSIA_PILOT_UPLOAD_DIR=testDb.searchParams.get('host')!+'/audio-fixture';
  process.env.PULSIA_PILOT_ORIGIN='https://pulsia-georgia.trustmvs.com';
  process.env.PULSIA_PILOT_WRITE_PAUSE_FILE=process.env.PULSIA_PILOT_WRITE_PAUSE_FILE || '/tmp/pulsia-ga-fixture-20260919/WRITE-PAUSED';
  const {pool}=await import('@workspace/db');
  const {hashPassword}=await import('../src/lib/password');
  const {onboardExplicitTeam}=await import('../src/lib/team-onboarding');
  const {default: app}=await import('../src/app');
  const tag=Date.now(); const password='Fictional-test-only-918!';
  const managerName=`Georgia Fixture Manager ${tag}`, foreignName=`Foreign Fixture Manager ${tag}`;
  const users=await pool.query("INSERT INTO users(username,first_name,last_name,role,password_hash,must_reset) VALUES($1,'Fixture','Manager','manager',$3,false),($2,'Fixture','Foreign','manager',$3,false) RETURNING id,username",[managerName,foreignName,hashPassword(password)]);
  const managerId=users.rows.find(u=>u.username===managerName).id, foreignId=users.rows.find(u=>u.username===foreignName).id;
  const team=await onboardExplicitTeam({workspace:{name:`Fictional GA ${tag}`,slug:`ga-fixture-${tag}`,stateCode:'GA',timezone:'America/New_York'},team:{name:'Fictional Georgia Team',slug:'fictional-ga'},members:[{userId:managerId,role:'leader'}]});
  await onboardExplicitTeam({workspace:{name:`Foreign ${tag}`,slug:`ga-foreign-${tag}`,stateCode:'GA'},team:{name:'Foreign',slug:'foreign'},members:[{userId:foreignId,role:'leader'}]});
  await pool.query("INSERT INTO products(code,name,category,status) VALUES('solar','Solar','home_services','active'),('hvac','HVAC','home_services','active') ON CONFLICT(code) DO NOTHING");
  const server=app.listen(0,'127.0.0.1'); await new Promise<void>(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${(server.address() as any).port}`;
  let checks=0;
  const check=(v:unknown,m:string)=>{assert.ok(v,m);checks++;};
  async function request(path:string,method='GET',cookie='',body?:unknown,headers:Record<string,string>={}) {
    const r=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json',cookie,...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const b=await r.json().catch(()=>null);return {status:r.status,body:b,cookie:r.headers.get('set-cookie')?.split(';')[0] ?? '',headers:r.headers};
  }
  try {
    const manager=await request('/auth/login','POST','',{username:managerName,password}); check(manager.status===200,'manager login');
    const foreign=await request('/auth/login','POST','',{username:foreignName,password});
    const invite=await request('/manager/invites','POST',manager.cookie,{firstName:'Fixture',lastName:`Rep${tag}`,email:`rep-${tag}@example.invalid`,role:'rep'});
    check(invite.status===200,'individual invite');
    const redeemed=await request('/auth/redeem','POST','',{tokenOrCode:invite.body.token,password}); check(redeemed.status===200,'redeem');
    const rep=await request('/auth/login','POST','',{username:invite.body.username,password}); check(rep.status===200,'individual login');
    check((await request('/auth/redeem','POST','',{tokenOrCode:invite.body.token,password})).status===404,'invite cannot be reused');
    const collisionInvite=await request('/manager/invites','POST',manager.cookie,{firstName:'Georgia Fixture',lastName:`Manager ${tag}`,email:'collision@example.invalid',role:'rep'});
    const collisions=await Promise.all([1,2].map(()=>request('/auth/redeem','POST','',{tokenOrCode:collisionInvite.body.token,password:'Different-fixture-password!'})));
    check(collisions.filter(r=>r.status===200).length===1 && collisions.filter(r=>r.status===404).length===1,'concurrent invite redemption consumed exactly once');
    const collisionUser=collisions.find(r=>r.status===200)!.body;
    check(collisionUser.userId!==managerId && collisionUser.role==='rep','same-name invite cannot take over manager');
    check((await request('/auth/login','POST','',{username:managerName,password})).status===200,'existing manager password unchanged');
    const teammateInvite=await request('/manager/invites','POST',manager.cookie,{firstName:'Fixture',lastName:`Teammate${tag}`,email:`teammate-${tag}@example.invalid`,role:'rep'});
    check((await request('/auth/redeem','POST','',{tokenOrCode:teammateInvite.body.token,password})).status===200,'teammate invite redemption');
    const teammate=await request('/auth/login','POST','',{username:teammateInvite.body.username,password});
    const memberships=await pool.query('SELECT id,user_id FROM team_memberships WHERE team_id=$1 ORDER BY id',[team.teamId]);
    const repId=memberships.rows.find(m=>m.user_id!==managerId).user_id;
    // More than two managers are allowed through normal invite/redeem paths.
    for (let n=0;n<2;n++) { const i=await request('/manager/invites','POST',manager.cookie,{firstName:'FixtureManager',lastName:`${tag}-${n}`,email:`manager-${tag}-${n}@example.invalid`,role:'manager'}); check(i.status===200,'manager invite'); check((await request('/auth/redeem','POST','',{tokenOrCode:i.body.token,password})).status===200,'manager redemption'); }
    const setup={name:`Fictional Georgia capture ${tag}`,startDate:new Date().toISOString().slice(0,10),endDate:new Date(Date.now()+14*86400000).toISOString().slice(0,10),teamMembershipIds:memberships.rows.map(m=>m.id),acknowledge:'Georgia GPS capture; no imported homes; team-shared pins'};
    check((await request('/field-capture/setup','POST',rep.cookie,setup)).status===403,'rep cannot provision');
    const configured=await request('/field-capture/setup','POST',manager.cookie,setup); assert.equal(configured.status,201,JSON.stringify(configured.body)); checks++;
    const campaignId=configured.body.campaignId;
    const detail=(await request(`/blitz-campaigns/${campaignId}`,'GET',rep.cookie)).body.campaign;
    check(detail.campaign.settings.salesOfferingPolicy==='solar_first_v1' && detail.products.some((p:any)=>p.code==='hvac'&&p.role==='offer_only'&&p.weight===0),'solar-first with full HVAC availability and no fabricated score');
    const hvacId=detail.products.find((p:any)=>p.code==='hvac').productId;
    check((await request('/field-capture/setup','POST',manager.cookie,setup)).body.campaignId===campaignId,'setup idempotent');
    const newDraft=await request('/blitz-campaigns','POST',manager.cookie,{name:`New default fixture ${tag}`,startDate:setup.startDate,endDate:setup.endDate,regions:[{type:'zip',value:'30303',stateCode:'GA'}],teamMembershipIds:setup.teamMembershipIds});
    assert.equal(newDraft.status,201,JSON.stringify(newDraft.body));checks++;
    const draft=(await request(`/blitz-campaigns/${newDraft.body.campaign.campaign.id}`,'GET',manager.cookie)).body.campaign;
    check(draft.campaign.settings.salesOfferingPolicy==='solar_first_v1'&&draft.campaign.settings.targetingMode==='unscored_neutral'&&draft.products.some((p:any)=>p.code==='solar'&&p.role==='targeting'&&p.weight===100)&&draft.products.some((p:any)=>p.code==='hvac'&&p.role==='offer_only'&&p.weight===0),'new generic campaign defaults persist as solar-first plus HVAC without old scope configuration');
    const capture=await request(`/field-capture?campaignId=${campaignId}`,'GET',rep.cookie);
    check(capture.body.enabled && capture.body.neighborhood.zip==='' && capture.body.neighborhood.latitude===null,'honest container, no fictional ZIP or coordinates');
    check((await request(`/homes?campaignId=${campaignId}`,'GET',rep.cookie)).body.length===0,'starts with zero homes and no zones');
    check(capture.headers.get('permissions-policy')==='geolocation=(self), camera=(), microphone=(self), payment=()','least privilege location and microphone policy');
    const neighborhoodId=capture.body.neighborhood.id;
    const door={neighborhoodId,campaignId,streetAddress:'1 Fictional Fixture Lane, Atlanta, GA 30303',latitude:33.75,longitude:-84.39,locationConfirmed:true,stateCode:'GA',outcome:'not_home',productContext:'solar',propertyType:'detached_residential',notes:'Fictional first door, never a real customer',clientRequestId:randomUUID()};
    for (const invalid of [{latitude:0,longitude:0},{latitude:null},{locationConfirmed:false},{stateCode:'OH'}]) check((await request('/visits','POST',rep.cookie,{...door,...invalid})).status===400,'invalid/unconfirmed location rejected');
    const saved=await request('/visits','POST',rep.cookie,door); assert.equal(saved.status,201,JSON.stringify(saved.body)); checks++;
    check(saved.body.repUserId===repId && saved.body.blitzCampaignId===campaignId,'attribution persisted');
    check((await request('/visits','POST',rep.cookie,door)).body.id===saved.body.id,'same UUID retry one visit');
    check((await request('/visits','POST',rep.cookie,{...door,streetAddress:'2 Different Fixture Lane, Atlanta, GA 30303'})).status===409,'retry identity collision denied');
    const homeId=saved.body.homeId;
    const reread=await request(`/homes?campaignId=${campaignId}`,'GET',rep.cookie);
    check(reread.body.length===1 && reread.body[0].currentStatus==='retry_not_home','reload pin status');
    check(Math.abs(reread.body[0].latitude-door.latitude)<0.00001 && Math.abs(reread.body[0].longitude-door.longitude)<0.00001,'confirmed coordinates persisted without provider');
    check(reread.body[0].productContext==='solar' && reread.body[0].propertyType==='detached_residential','defaults persisted');
    check((await request(`/homes?campaignId=${campaignId}`,'GET',manager.cookie)).body[0].id===homeId,'manager sees saved pin');
    check((await request(`/homes?campaignId=${campaignId}`,'GET',teammate.cookie)).body[0].id===homeId,'selected teammate sees shared pin');
    check((await request(`/visits/${saved.body.id}`,'GET',teammate.cookie)).status===404,'teammate does not gain private visit-note access');
    const repeat=await request('/visits','POST',rep.cookie,{...door,clientRequestId:randomUUID()}); check(repeat.status===201 && repeat.body.homeId===homeId,'repeat visit reuses home');
    const concurrent=await Promise.all([1,2].map(()=>request('/visits','POST',rep.cookie,{...door,clientRequestId:randomUUID(),streetAddress:'3 Concurrent Fixture Lane, Atlanta, GA 30303'}))); check(concurrent.every(x=>x.status===201)&&concurrent[0].body.homeId===concurrent[1].body.homeId,'concurrent different requests one home');
    const booked=await request('/visits','POST',rep.cookie,{...door,clientRequestId:randomUUID(),homeId,outcome:'book',nextActionDate:new Date(Date.now()+86400000).toISOString()}); check(booked.status===201,'book existing door');
    const appointmentBody={homeVisitId:booked.body.id,scheduledAt:booked.body.nextActionDate};
    const appointment=await request('/appointments','POST',rep.cookie,appointmentBody); assert.equal(appointment.status,201,JSON.stringify(appointment.body)); checks++;
    const appointmentId=appointment.body.appointment?.id ?? appointment.body.id;
    const retryAppointment=await request('/appointments','POST',rep.cookie,appointmentBody); check((retryAppointment.body.appointment?.id ?? retryAppointment.body.id)===appointmentId,'appointment retry one record');
    check((await request('/appointments/unassigned-count','GET',manager.cookie)).body.count===1,'manager unassigned alert');
    const assigned=await request(`/appointments/${appointmentId}`,'PATCH',manager.cookie,{closerUserId:repId,assignmentReason:'Fictional closer handoff'}); check(assigned.status===200,'manager assigns closer');
    check((await request(`/appointments/${appointmentId}/brief`,'GET',rep.cookie)).status===200,'closer reads handoff');
    check((await request('/appointments/unassigned-count','GET',manager.cookie)).body.count===0,'alert resolves');
    const returned=await request('/visits','POST',rep.cookie,{appointmentId,outcome:'follow_up_required',notes:'Fictional return outcome',nextActionDate:new Date(Date.now()+172800000).toISOString()}); check(returned.status===201,'closer return visit');
    const callback=await request('/visits','POST',rep.cookie,{...door,clientRequestId:randomUUID(),streetAddress:'4 Callback Fixture Lane, Atlanta, GA 30303',outcome:'callback',nextActionDate:new Date(Date.now()+86400000).toISOString()}); check(callback.status===201,'callback saved');
    check((await request('/appointments','POST',rep.cookie,{homeVisitId:callback.body.id,closerUserId:repId,scheduledAt:callback.body.nextActionDate})).status===201,'callback appointment saved');
    for (const productContext of ['hvac','both']) {
      const hvacVisit=await request('/visits','POST',rep.cookie,{...door,streetAddress:`${productContext==='hvac'?5:6} HVAC Fictional Lane, Atlanta, GA 30303`,clientRequestId:randomUUID(),outcome:'callback',nextActionDate:new Date(Date.now()+86400000).toISOString(),productContext,hvacAge:'18 years',hvacCondition:'old_needs_replacement',hasGas:false,heareEligible:'unknown',productInterests:[{productId:hvacId,interestLevel:'high',notes:'Explicit fictional HVAC discussion'}]});
      assert.equal(hvacVisit.status,201,JSON.stringify(hvacVisit.body)); checks++;
      const read=(await request(`/visits/${hvacVisit.body.id}`,'GET',rep.cookie)).body;
      check(read.productContext===productContext&&read.hvacAge==='18 years'&&read.hvacCondition==='old_needs_replacement'&&read.hasGas===false&&read.heareEligible==='unknown'&&read.productInterests.some((p:any)=>p.productId===hvacId&&p.interestLevel==='high'),'HVAC and mixed visit fields and interest persist through reload');
      const handoff=await request('/appointments','POST',rep.cookie,{homeVisitId:read.id,closerUserId:repId,scheduledAt:read.nextActionDate});
      assert.equal(handoff.status,201,JSON.stringify(handoff.body));checks++;
      const aid=handoff.body.appointment?.id??handoff.body.id;
      check((await request(`/appointments/${aid}/brief`,'GET',rep.cookie)).status===200,'HVAC callback reaches authorized closer');
      const returnedHvac=await request('/visits','POST',rep.cookie,{appointmentId:aid,outcome:'follow_up_required',productContext,hvacAge:'18 years',hvacCondition:'aging',notes:'Fictional HVAC follow-up',nextActionDate:new Date(Date.now()+172800000).toISOString()});
      assert.equal(returnedHvac.status,201,JSON.stringify(returnedHvac.body));checks++;
      check((await request(`/visits/${returnedHvac.body.id}`,'GET',rep.cookie)).body.productContext===productContext,'HVAC context retained on return visit');
    }
    for(const p of [`/homes?campaignId=${campaignId}`,`/homes/${homeId}`,`/visits/${saved.body.id}`,`/appointments/${appointmentId}`]) check((await request(p,'GET',foreign.cookie)).status===404,'foreign team denied '+p);
    check((await request('/visits','POST',foreign.cookie,{...door,clientRequestId:randomUUID()})).status>=400,'foreign write denied');
    check((await request('/manager/invites','POST',rep.cookie,{})).status===403,'rep no manager capability');
    check((await request(`/visits/${saved.body.id}/media`,'POST',rep.cookie,{})).status===404,'external media URLs denied');
    const audioBytes=Buffer.concat([Buffer.from('1a45dfa3','hex'),Buffer.alloc(1500)]);
    const audio={type:'audio',base64:audioBytes.toString('base64'),filename:'fictional.webm',mimeType:'audio/webm',consentConfirmed:true};
    check((await request(`/visits/${saved.body.id}/media/upload`,'POST',rep.cookie,{...audio,consentConfirmed:false})).status===400,'recording consent required server-side');
    const uploaded=await request(`/visits/${saved.body.id}/media/upload`,'POST',rep.cookie,audio);check(uploaded.status===201,'audio persisted');
    check(uploaded.body.transcriptionStatus==='none' && uploaded.body.transcriptionMetadata.confirmedByUserId===repId,'consent attribution, no provider processing');
    check((await request(`/visits/${saved.body.id}/media/upload`,'POST',rep.cookie,audio)).body.id===uploaded.body.id,'lost upload response retry one recording');
    const playback=await fetch(base+uploaded.body.url,{headers:{cookie:rep.cookie}});check(playback.status===200 && Buffer.from(await playback.arrayBuffer()).equals(audioBytes),'authorized exact-byte playback');
    check(playback.headers.get('cache-control')==='private, no-store','audio not publicly cached');
    check((await fetch(base+uploaded.body.url,{headers:{cookie:foreign.cookie}})).status===404,'foreign audio playback denied');
    check((await fetch(base+uploaded.body.url,{headers:{cookie:teammate.cookie}})).status===404,'shared pin does not expose private audio');
    check((await request(`/visits/${saved.body.id}/media/upload`,'POST',foreign.cookie,audio)).status===404,'foreign audio upload denied');
    check((await request(`/visits/${saved.body.id}/media/upload`,'POST',rep.cookie,{...audio,type:'photo'})).status===400,'camera media outside scope');
    check((await request('/visits','POST',rep.cookie,door,{origin:'https://evil.invalid'})).status===403,'foreign origin denied');
    const retryEvidence = await verifyVisitRetries(request,rep.cookie,teammate.cookie,foreign.cookie,door,hvacId);
    checks += retryEvidence.checks;
    fs.writeFileSync(`${process.env.GEORGIA_EVIDENCE_DIR}/RETRY-RESULT.json`,JSON.stringify({status:'PASS',...retryEvidence},null,2));
    if (process.env.RETRY_BROWSER_VERIFY === 'true') {
      await promisify(execFile)('node',[path.resolve('../../scripts/pilot/visit-retry-browser.mjs')],{
        timeout:150000,
        env:{...process.env,RETRY_BROWSER_API:base,RETRY_BROWSER_USERNAME:invite.body.username,RETRY_BROWSER_PASSWORD:password,RETRY_BROWSER_USER_ID:String(repId),RETRY_BROWSER_CAMPAIGN:String(campaignId),RETRY_BROWSER_NEIGHBORHOOD:String(neighborhoodId)},
      });
      const browserRows = (await pool.query(`SELECT v.street_address, count(DISTINCT v.id)::int AS visits,
        count(DISTINCT a.id)::int AS appointments, count(DISTINCT m.id)::int AS recordings
        FROM home_visits v LEFT JOIN appointments a ON a.home_visit_id=v.id LEFT JOIN media m ON m.home_visit_id=v.id
        WHERE v.neighborhood_id=$1 AND v.street_address LIKE '% Browser Retry Fixture Lane,%'
        GROUP BY v.street_address ORDER BY v.street_address`,[neighborhoodId])).rows;
      assert.deepEqual(browserRows.map(r=>[r.visits,r.appointments,r.recordings]),[[1,1,0],[1,1,1],[1,1,0],[1,0,0],[1,0,0]]); checks++;
      fs.writeFileSync(`${process.env.GEORGIA_EVIDENCE_DIR}/BROWSER-DATABASE-RESULT.json`,JSON.stringify({status:'PASS',rows:browserRows},null,2));
    }
    fs.writeFileSync(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE!,'fixture stop');
    check((await request('/visits','POST',rep.cookie,door)).status===503,'write pause fails closed');
    fs.unlinkSync(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE!);
    const revoked=await request(`/manager/users/${repId}`,'PATCH',manager.cookie,{deactivated:true});
    assert.equal(revoked.status,200,JSON.stringify(revoked.body));checks++;
    check((await request(`/homes?campaignId=${campaignId}`,'GET',rep.cookie)).status===401,'revoked cookie denied');
    const evidence={status:'PASS',checks,scope:'isolated disposable PostgreSQL; fictional fixtures only',campaignId,teamId:team.teamId};
    fs.writeFileSync(`${process.env.GEORGIA_EVIDENCE_DIR || '/root/business/planning/pulsia-georgia-pilot-20260919'}/API-RESULT.json`,JSON.stringify(evidence,null,2));
    console.log(JSON.stringify(evidence));
  } finally { await new Promise<void>(r=>server.close(()=>r())); await pool.end(); }
});
