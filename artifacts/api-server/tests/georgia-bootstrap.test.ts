import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { withFictionalRoofProof } from './fictional-roof-proof';

test('approved initial-owner, setup-only maintenance, four-role roster and late campaign enrollment', async () => {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.pathname, '/pulsia_ga_disposable');
  assert.match(url.searchParams.get('host')!, /^\/tmp\/pulsia-ga-/);
  process.env.PULSIA_GEORGIA_PILOT='true';
  process.env.PULSIA_PILOT_UPLOAD_DIR=url.searchParams.get('host')!+'/bootstrap-audio-fixture';
  process.env.PULSIA_PARCEL_PREFILL='true';
  process.env.PULSIA_PILOT_ORIGIN='https://pulsia-georgia.trustmvs.com';
  const pause=process.env.PULSIA_PILOT_WRITE_PAUSE_FILE!;
  const windowFile=path.join(path.dirname(pause),'SETUP-WINDOW.json');
  const preflightFile=path.join(path.dirname(pause),'PREFLIGHT-WINDOW.json');
  const {pool}=await import('@workspace/db');
  const {bootstrapGeorgiaOwner, GEORGIA_ROSTER}=await import('../src/lib/georgia-bootstrap');
  const {default:app}=await import('../src/app');
  const server=app.listen(0,'127.0.0.1'); await new Promise<void>(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${(server.address() as any).port}`;
  const checks:string[]=[]; const check=(name:string,value:unknown)=>{assert.ok(value,name);checks.push(name);};
  const password='Disposable-role-test-only-2026!';
  const approval='a'.repeat(64);
  async function request(p:string,method='GET',cookie='',body?:unknown) {
    if(p==='/visits' && method==='POST')body=await withFictionalRoofProof(base,cookie,body);
    const r=await fetch(base+'/api'+p,{method,headers:{'content-type':'application/json',cookie},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:r.status,body:await r.json().catch(()=>null),cookie:r.headers.get('set-cookie')?.split(';')[0]??''};
  }
  function window(expires=Date.now()+3600000) {fs.writeFileSync(windowFile,JSON.stringify({scope:'Georgia account and campaign setup only',startsAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(expires).toISOString()}),{mode:0o640});}
  try {
    fs.writeFileSync(pause,'disposable test pause');
    process.env.PULSIA_GEORGIA_PILOT='false';
    await assert.rejects(()=>bootstrapGeorgiaOwner(approval)); checks.push('bootstrap rejects non-pilot environment');
    process.env.PULSIA_GEORGIA_PILOT='true';
    // A nonempty DB is refused, even when no workspace exists. Disposable only.
    await pool.query("INSERT INTO products(code,name) VALUES('unexpected','Unexpected fixture')");
    await assert.rejects(()=>bootstrapGeorgiaOwner(approval), /empty application database/); checks.push('bootstrap rejects unexpected nonempty state atomically');
    check('refusal creates no owner',Number((await pool.query('SELECT count(*) FROM users')).rows[0].count)===0);
    await pool.query("DELETE FROM products WHERE code='unexpected'");
    const [one,two]=await Promise.all([bootstrapGeorgiaOwner(approval),bootstrapGeorgiaOwner(approval)]);
    check('concurrent bootstrap creates one canonical owner and stable invitation',one.ownerUserId===two.ownerUserId&&one.ownerInvite?.url===two.ownerInvite?.url&&Number(one.created)+Number(two.created)===1);
    check('bootstrap does not set password or redeem owner',!(await pool.query('SELECT password_hash FROM users WHERE id=$1',[one.ownerUserId])).rows[0].password_hash && !one.ownerRedeemed);
    await assert.rejects(()=>bootstrapGeorgiaOwner('b'.repeat(64)),/provenance/); checks.push('changed approval refused without repair');
    await pool.query("UPDATE users SET role='rep' WHERE id=$1",[one.ownerUserId]);
    await assert.rejects(()=>bootstrapGeorgiaOwner(approval),/identity\/role/); checks.push('existing role mismatch refused without promotion');
    await pool.query("UPDATE users SET role='manager' WHERE id=$1",[one.ownerUserId]);
    const ownerToken=one.ownerInvite!.url.split('/').pop();
    check('pause initially blocks redemption',(await request('/auth/redeem','POST','',{tokenOrCode:ownerToken,password})).status===503);
    window();
    const redeemed=await request('/auth/redeem','POST','',{tokenOrCode:ownerToken,password});
    check('ordinary owner redemption reuses passwordless owner',redeemed.status===200&&redeemed.body.userId===one.ownerUserId);
    const john=await request('/auth/login','POST','',{username:'John Bird',password});
    check('ordinary owner login succeeds',john.status===200);
    check('owner repeat after redemption never emits another invitation',(await bootstrapGeorgiaOwner(approval)).ownerInvite===null);
    const me=await request('/auth/me','GET',john.cookie);
    check('owner has canonical leader context and manager role',me.body.teamMembershipRole==='leader'&&me.body.role==='manager'&&me.body.teamId===one.teamId);
    const setup={name:'Georgia Statewide Pilot',startDate:'2026-09-19',endDate:'2026-10-05',teamMembershipIds:[me.body.teamMembershipId],acknowledge:'Georgia GPS capture; no imported homes; team-shared pins'};
    const configured=await request('/field-capture/setup','POST',john.cookie,setup);
    check('approved campaign initialized through normal manager API while capture paused',configured.status===201);
    const campaignId=configured.body.campaignId;
    // Emulate the preserved solar-only pilot in this disposable DB, then exercise
    // the exact additive deployment SQL twice. Never run bootstrap on live data.
    await pool.query("DELETE FROM blitz_campaign_products WHERE product_id=(SELECT id FROM products WHERE code='hvac')");
    await pool.query("DELETE FROM products WHERE code='hvac'");
    const stableTables=['users','invites','teams','team_memberships','workspaces','blitz_campaigns','blitz_campaign_members','blitz_campaign_targets'];
    const preserved=await Promise.all(stableTables.map(async t=>(await pool.query(`SELECT json_agg(t ORDER BY id) AS rows FROM ${t} t`)).rows[0].rows));
    const revisionSql=fs.readFileSync(new URL('../../../scripts/pilot/enable-hvac.sql',import.meta.url),'utf8');
    await pool.query(revisionSql);
    await pool.query(revisionSql);
    check('live additive revision SQL preserves accounts invitations campaign and enrollment',JSON.stringify(preserved)===JSON.stringify(await Promise.all(stableTables.map(async t=>(await pool.query(`SELECT json_agg(t ORDER BY id) AS rows FROM ${t} t`)).rows[0].rows))));
    check('live additive revision SQL enables HVAC exactly once',Number((await pool.query("SELECT count(*) FROM blitz_campaign_products cp JOIN products p ON p.id=cp.product_id WHERE cp.blitz_campaign_id=$1 AND p.code='hvac' AND cp.role='offer_only' AND cp.weight=0",[campaignId])).rows[0].count)===1);
    // Owner-approved extension and expired Ilia reconciliation, disposable only.
    const expiredIlia=await request('/manager/invites','POST',john.cookie,{firstName:'Ilia',lastName:'Kvasha',role:'rep',deliveryMode:'private_forward'});
    check('extension fixture invite uses normal manager API',expiredIlia.status===200);
    await pool.query("UPDATE invites SET expires_at=now()-interval '1 day' WHERE id=$1",[expiredIlia.body.inviteId]);
    const launchTables=stableTables.filter(t=>!['invites','blitz_campaigns'].includes(t));
    const launchBefore=await Promise.all(launchTables.map(async t=>(await pool.query(`SELECT json_agg(t ORDER BY id) AS rows FROM ${t} t`)).rows[0].rows));
    const originalCampaign=(await pool.query('SELECT row_to_json(c) AS row FROM blitz_campaigns c WHERE id=$1',[campaignId])).rows[0].row;
    const launchToken='disposable-renewed-token-20261006';
    const launchExpiry=new Date(Date.now()+7*86400000).toISOString();
    const launchSql=fs.readFileSync(new URL('../../../scripts/pilot/extend-launch.sql',import.meta.url),'utf8').replaceAll('__INVITE_TOKEN__',launchToken).replaceAll('__SHORT_CODE__','ABCD23').replaceAll('__EXPIRES_AT__',launchExpiry);
    await pool.query(launchSql);
    const firstLaunchRows=(await pool.query('SELECT row_to_json(c) AS row FROM blitz_campaigns c WHERE id=$1',[campaignId])).rows[0].row;
    await pool.query(launchSql);
    check('launch extension repeat preserves exact campaign row',JSON.stringify(firstLaunchRows)===JSON.stringify((await pool.query('SELECT row_to_json(c) AS row FROM blitz_campaigns c WHERE id=$1',[campaignId])).rows[0].row));
    const {end_date:oldEnd,updated_at:oldUpdated,...campaignFields}=originalCampaign;
    const {end_date:newEnd,updated_at:newUpdated,...newCampaignFields}=firstLaunchRows;
    check('only campaign end and modification timestamp change',newEnd==='2026-12-31'&&JSON.stringify(campaignFields)===JSON.stringify(newCampaignFields));
    check('launch extension preserves users roles memberships and other progress',JSON.stringify(launchBefore)===JSON.stringify(await Promise.all(launchTables.map(async t=>(await pool.query(`SELECT json_agg(t ORDER BY id) AS rows FROM ${t} t`)).rows[0].rows))));
    check('old expired invite is invalid and fresh lookup does not redeem',(await request(`/auth/invite/${expiredIlia.body.token}`)).status===404&&(await request(`/auth/invite/${launchToken}`)).status===200&&!((await pool.query('SELECT redeemed_at FROM invites WHERE id=$1',[expiredIlia.body.inviteId])).rows[0].redeemed_at));
    setup.endDate='2026-12-31';
    check('ordinary setup still works with extended dates',(await request('/field-capture/setup','POST',john.cookie,setup)).status===200);
    await assert.rejects(()=>pool.query(launchSql.replaceAll(launchToken,'different-disposable-token')),/Unexpected or usable invitation/);await pool.query('ROLLBACK');checks.push('renewal refuses to rotate a usable invitation');
    const roster:any[]=[{name:'John Bird',...john}];
    check('unknown person rejected',(await request('/manager/invites','POST',john.cookie,{firstName:'Unknown',lastName:'Person',role:'rep',deliveryMode:'private_forward'})).status===403);
    check('Julian cannot be invited as manager',(await request('/manager/invites','POST',john.cookie,{firstName:'Julian',lastName:'Rodriguez',role:'manager',deliveryMode:'private_forward'})).status===403);
    for(const person of GEORGIA_ROSTER.slice(1)) {
      const payload={...person,deliveryMode:'private_forward'};
      const invite=await request('/manager/invites','POST',john.cookie,payload);
      check(`private forwarding invitation: ${person.firstName}`,invite.status===200);
      const repeated=await request('/manager/invites','POST',john.cookie,payload);
      check(`invite repeat is not duplicate: ${person.firstName}`,repeated.body.inviteId===invite.body.inviteId&&repeated.body.token===invite.body.token);
      const joined=await request('/auth/redeem','POST','',{tokenOrCode:invite.body.token,password});
      check(`self-redemption: ${person.firstName}`,joined.status===200&&joined.body.role===person.role);
      const login=await request('/auth/login','POST','',{username:`${person.firstName} ${person.lastName}`,password});
      check(`daily login: ${person.firstName}`,login.status===200);
      roster.push({name:`${person.firstName} ${person.lastName}`,...login});
    }
    const ilia=roster[3], julian=roster[2];
    check('late rep does not silently acquire campaign membership',(await request(`/field-capture?campaignId=${campaignId}`,'GET',ilia.cookie)).body.enabled===false);
    // Existing generic workflow must not be weakened just to edit live campaigns.
    fs.unlinkSync(pause);
    const members=(await request(`/teams/${one.teamId}/members`,'GET',john.cookie)).body.members;
    const allIds=members.map((m:any)=>m.id);
    check('generic active-campaign draft editing correctly remains denied',(await request(`/blitz-campaigns/${campaignId}`,'PATCH',john.cookie,{teamMembershipIds:allIds})).status===409);
    fs.writeFileSync(pause,'restore test pause');
    check('rep cannot configure roster',(await request('/field-capture/setup','POST',julian.cookie,{...setup,teamMembershipIds:allIds})).status===403);
    check('acting manager must be explicitly selected',(await request('/field-capture/setup','POST',john.cookie,{...setup,teamMembershipIds:allIds.filter((id:number)=>id!==me.body.teamMembershipId)})).status===403);
    check('scoped setup enrolls later members without editing campaign',(await request('/field-capture/setup','POST',john.cookie,{...setup,teamMembershipIds:allIds})).status===200);
    check('existing campaign conflict fails closed',(await request('/field-capture/setup','POST',john.cookie,{...setup,name:'Unapproved changed campaign'})).status===409);
    const ready=(await request('/field-capture/readiness','GET',john.cookie)).body;
    check('all four memberships selected and capture still paused',ready.members.length===4&&ready.members.every((m:any)=>m.selected)&&ready.writePaused);
    for(const actor of roster) {
      const state=await request('/blitz-campaigns/active','GET',actor.cookie);
      check(`daily map resolves campaign for ${actor.name}`,state.body.campaign?.id===campaignId);
      const capture=await request(`/field-capture?campaignId=${campaignId}`,'GET',actor.cookie);
      check(`zero-home capture and blank administrative geography: ${actor.name}`,capture.body.enabled&&capture.body.neighborhood.zip===''&&capture.body.neighborhood.latitude===null&&(await request(`/homes?campaignId=${campaignId}`,'GET',actor.cookie)).body.length===0);
    }
    check('capture remains denied during setup',(await request('/visits','POST',john.cookie,{})).status===503);
    check('audio upload remains denied during setup',(await request('/visits/1/media/upload','POST',john.cookie,{})).status===503);
    check('unrelated campaign writes remain denied during setup',(await request('/blitz-campaigns','POST',john.cookie,{})).status===503);
    window(Date.now()-1000);
    check('expired setup window denies setup',(await request('/field-capture/setup','POST',john.cookie,setup)).status===503);
    fs.writeFileSync(windowFile,'malformed');
    check('malformed setup window fails closed',(await request('/auth/redeem','POST','',{})).status===503);
    fs.unlinkSync(windowFile);
    const preflight={scope:'Georgia supervised device preflight only',startsAt:new Date().toISOString(),expiresAt:new Date(Date.now()+20*60000).toISOString(),userIds:[one.ownerUserId]};
    fs.writeFileSync(preflightFile,JSON.stringify(preflight),{mode:0o640});
    check('preflight allows only explicit authenticated account',(await request('/visits','POST',john.cookie,{})).status===400 && (await request('/visits','POST',julian.cookie,{})).status===503 && (await request('/visits','POST','',{})).status===503);
    check('preflight cannot change arbitrary manager state',(await request('/manager/invites','POST',john.cookie,{})).status===503);
    fs.writeFileSync(preflightFile,JSON.stringify({...preflight,expiresAt:new Date(Date.now()-1).toISOString()}));
    check('expired preflight restores capture denial without marker race',(await request('/visits','POST',john.cookie,{})).status===503);
    fs.writeFileSync(preflightFile,JSON.stringify({...preflight,userIds:members.map((m:any)=>m.userId)}));
    const capture=(await request(`/field-capture?campaignId=${campaignId}`,'GET',john.cookie)).body;
    for(let n=0;n<roster.length;n++) {
      const actor=roster[n];
      const visit=await request('/visits','POST',actor.cookie,{neighborhoodId:capture.neighborhood.id,campaignId,streetAddress:`${20+n} Disposable Role Fixture Lane, Atlanta, GA 30303`,latitude:33.75,longitude:-84.39,locationConfirmed:true,stateCode:'GA',outcome:'book',productContext:'solar',propertyType:'detached_residential',notes:'DISPOSABLE TEST ONLY; never live customer',clientRequestId:randomUUID(),nextActionDate:'2026-09-22T14:00:00.000Z'});
      check(`setter save: ${actor.name}`,visit.status===201);
      const appt=await request('/appointments','POST',actor.cookie,{homeVisitId:visit.body.id,scheduledAt:visit.body.nextActionDate});
      check(`setter books handoff: ${actor.name}`,appt.status===201);
      const id=appt.body.appointment?.id??appt.body.id;
      const closer=roster[(n+1)%roster.length];
      const closerId=members.find((m:any)=>m.username===closer.name).userId;
      check(`manager assigns ${closer.name} as closer`,(await request(`/appointments/${id}`,'PATCH',john.cookie,{closerUserId:closerId,assignmentReason:'Disposable approved role proof'})).status===200);
      check(`closer reads another setter handoff: ${closer.name}`,(await request(`/appointments/${id}/brief`,'GET',closer.cookie)).status===200);
      check(`closer records return visit: ${closer.name}`,(await request('/visits','POST',closer.cookie,{appointmentId:id,outcome:'follow_up_required',notes:'Disposable closer proof',nextActionDate:'2026-09-23T14:00:00.000Z'})).status===201);
    }
    for(const rep of [julian,ilia]) check(`no manager privileges: ${rep.name}`,(await request('/manager/users','GET',rep.cookie)).status===403);
    check('bootstrap rerun preserves existing roster/campaign/activity',(await bootstrapGeorgiaOwner(approval)).created===false);
    check('write pause was never removed for supervised role preflight',fs.existsSync(pause));
    const evidence={status:'PASS',scope:'Fresh disposable PostgreSQL only; named roster represents test identities, not live password acceptance',checks};
    fs.writeFileSync(path.join(process.env.GEORGIA_EVIDENCE_DIR!,'BOOTSTRAP-RESULT.json'),JSON.stringify(evidence,null,2));
    console.log(JSON.stringify({status:'PASS',bootstrapChecks:checks.length}));
  } finally {
    for(const f of [pause,windowFile,preflightFile]) if(fs.existsSync(f))fs.unlinkSync(f);
    await new Promise<void>(r=>server.close(()=>r())); await pool.end();
  }
});
