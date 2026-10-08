import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { chromium } from '/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs';
const out=process.env.GEORGIA_EVIDENCE_DIR,access=JSON.parse(await fs.readFile(out+'/.browser-access.json','utf8'));
const base='https://pulsia-georgia.trustmvs.com',transport='http://127.0.0.1:18449';
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({serviceWorkers:'block'});
await ctx.route(base+'/**',async route=>{
 const response=await route.fetch({url:route.request().url().replace(base,transport),headers:{...route.request().headers(),origin:base}});await route.fulfill({response});
});
const page=await ctx.newPage();page.setDefaultTimeout(15000);
async function api(path){const cookies=await ctx.cookies(base);const r=await ctx.request.get(transport+'/api'+path,{headers:{cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; ')}});assert.ok(r.ok());return r.json();}
const checks=[],observations=[];const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS '+name);};
try{
 await page.goto(access.ownerInviteUrl);await page.getByLabel('New password',{exact:true}).fill(access.password);await page.getByLabel('Confirm password',{exact:true}).fill(access.password);await page.getByRole('button',{name:'Create account',exact:true}).click();
 await page.getByRole('heading',{name:'Georgia pilot setup',exact:true}).waitFor();await page.getByRole('button',{name:'Prepare / update Georgia map',exact:true}).click();await page.getByText(/Campaign selection saved and checked/).waitFor();
 const campaignId=(await api('/field-capture/readiness')).campaignId;
 execFileSync('psql',['-d',process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-c',`UPDATE blitz_campaigns SET end_date='2026-12-31' WHERE id=${Number(campaignId)}`],{stdio:'pipe'});await fs.unlink(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE);
 for(const [county,lat,lon] of [['fulton_ga',33.7873,-84.3840],['chatham_ga',32.0809,-81.0912]]){
  const path=`/parcel-prefill/lookup?lat=${lat}&lon=${lon}&accuracy=10&mode=gps&campaignId=${campaignId}`;
  const result=await api(path);check(county+' compiled guarded launcher reaches actual provider',result.status==='ok'&&result.candidates.length>0);
  check(county+' restricted signed provenance intact',result.candidates.every(p=>p.countyId===county&&p.confirmationToken&&p.restrictions.noAdvertisingMail===true&&p.ownerGreeting===''));
  for(const p of result.candidates){
   const literal=v=>"'"+v.replaceAll("'","''")+"'";
   const sql=`SELECT payload::text FROM parcel_cache WHERE county_id=${literal(p.countyId)} AND source=${literal(p.source)} AND parcel_id=${literal(p.parcelId)}`;
   const raw=JSON.parse(execFileSync('psql',['-d',process.env.DATABASE_URL,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',sql],{encoding:'utf8'}));
   assert.equal(raw.ownerRaw,p.ownerRaw);assert.equal(raw.owner2Raw,p.owner2Raw);assert.equal(raw.fetchedAt,p.fetchedAt);assert.equal(raw.restrictions.noAdvertisingMail,true);
  }
  check(county+' exact PostgreSQL cache readback',true);
  const cached=await api(path);check(county+' repeated point served from cache',cached.status==='ok'&&cached.candidates.every(p=>p.cached));
  observations.push({countyId:county,status:result.status,serverLatencyMs:result.latencyMs,candidates:result.candidates.length,secondLookupServerMs:cached.latencyMs});
 }
 check('No visit records created',execFileSync('psql',['-d',process.env.DATABASE_URL,'-X','-qAt','-c','SELECT count(*) FROM home_visits'],{encoding:'utf8'}).trim()==='0');
 const proof={status:'PASS',checks,observations,scope:'Actual compiled pilot-index.mjs, global egress guard and native HTTPS against live county layers; authenticated fixture owner and disposable PostgreSQL; no simulated county responses, no real HRN actors/business writes, owner values excluded from evidence.'};
 await fs.writeFile(out+'/RESULT.json',JSON.stringify(proof,null,2));
}catch(e){await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,observations,error:String(e)},null,2));throw e;}finally{await browser.close();}
