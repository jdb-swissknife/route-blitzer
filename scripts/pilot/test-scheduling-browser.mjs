import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {chromium} from '/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs';
const out=process.env.GEORGIA_EVIDENCE_DIR,access=JSON.parse(await fs.readFile(out+'/.browser-access.json','utf8'));
const base='https://pulsia-georgia.trustmvs.com',transport='http://127.0.0.1:18449',checks=[],errors=[];
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'America/New_York',serviceWorkers:'block'});
let failAlerts=false;
await ctx.route(base+'/**',async route=>{if(failAlerts&&new URL(route.request().url()).pathname==='/api/appointments/attention-count'){await route.fulfill({status:503,contentType:'application/json',body:'{"error":"Disposable connectivity test"}'});return;}
 const response=await route.fetch({url:route.request().url().replace(base,transport),headers:{...route.request().headers(),origin:base}});await route.fulfill({response});});
const page=await ctx.newPage();page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS '+name);};
async function api(path,method='GET',data){const cookies=await ctx.cookies(base);const r=await ctx.request.fetch(transport+'/api'+path,{method,headers:{cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; '),origin:base},...(data===undefined?{}:{data})});const b=await r.json().catch(()=>null);assert.ok(r.ok(),JSON.stringify({path,status:r.status(),body:b}));return b;}
try{
 await page.goto(access.ownerInviteUrl);await page.getByLabel('New password',{exact:true}).fill(access.password);await page.getByLabel('Confirm password',{exact:true}).fill(access.password);await page.getByRole('button',{name:'Create account',exact:true}).click();
 await page.getByRole('heading',{name:'Georgia pilot setup',exact:true}).waitFor();await page.getByRole('button',{name:'Prepare / update Georgia map',exact:true}).click();await page.getByText(/Campaign selection saved and checked/).waitFor();
 const campaignId=(await api('/field-capture/readiness')).campaignId,me=await api('/auth/me');
 execFileSync('psql',['-d',process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-c',`UPDATE blitz_campaigns SET end_date='2026-12-31' WHERE id=${Number(campaignId)}`],{stdio:'pipe'});await fs.unlink(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE);
 const capture=await api('/field-capture?campaignId='+campaignId);assert.ok(capture.neighborhood,'Disposable campaign must be active and unpaused before fixture capture');
 const now=Date.now();
 async function create(n,scheduledAt,assigned=true){
  const source=await api('/visits','POST',{clientRequestId:crypto.randomUUID(),campaignId,neighborhoodId:capture.neighborhood.id,latitude:33.75,longitude:-84.39,locationConfirmed:true,stateCode:'GA',streetAddress:`${n} Isolated Scheduling Test Lane, Atlanta, GA 30303`,outcome:'book',nextActionDate:new Date(now+86400000).toISOString()});
  const result=await api('/appointments','POST',{homeVisitId:source.id,scheduledAt, ...(assigned?{closerUserId:me.userId}:{})});return result.appointment;
 }
 const overdue=await create(101,new Date(now-8*86400000).toISOString());
 const late=await create(102,new Date(now-30*60000).toISOString());
 const soon=await create(103,new Date(now+60*60000).toISOString());
 const unassigned=await create(104,new Date(now+3*86400000).toISOString(),false);
 const countPath='/appointments/attention-count?campaignId='+campaignId;
 const initial=await api(countPath);check('Real API derives old-overdue, late,2h reminder and unassigned independently',initial.overdue===1&&initial.late===1&&initial.dueSoon===1&&initial.unassigned===1&&initial.needsAttention===3);
 await page.goto(base+'/my-zone?campaignId='+campaignId);await page.getByLabel('Georgia field capture map').waitFor();
 const mapCalendar=page.getByRole('link',{name:/Calendar.*1 overdue/});await mapCalendar.waitFor();check('Phone map shows persistent overdue alert',await mapCalendar.isVisible());
 check('Map alert retains campaign navigation',await mapCalendar.getAttribute('href')==='/calendar?campaignId='+campaignId);
 await mapCalendar.click();await page.getByRole('heading',{name:'Calendar',exact:true}).waitFor();
 const alerts=page.getByRole('region',{name:'Appointment alerts'});await alerts.getByRole('heading',{name:'Needs attention (2)',exact:true}).waitFor();
 check('Older-than-week appointment is visible without opening yesterday or prior week',await alerts.getByRole('button',{name:`Review appointment ${overdue.id}`,exact:true}).isVisible());
 check('Late appointment has explicit start-passed label',await alerts.getByText('Late — start time has passed',{exact:true}).isVisible());
 check('Closer2h reminder is visible',await alerts.getByRole('heading',{name:'Starting soon (1)',exact:true}).isVisible());
 const navBadge=page.locator('nav').getByText(/1 overdue/);check('Persistent nav alert is visible on phone, not hidden by desktop breakpoint',await navBadge.isVisible());
 await page.getByRole('button',{name:'Next week',exact:true}).click();check('Week navigation cannot hide unresolved old appointment',await alerts.getByRole('button',{name:`Review appointment ${overdue.id}`,exact:true}).isVisible());
 await page.screenshot({path:out+'/scheduling-attention.png'});
 await alerts.getByRole('button',{name:`Review appointment ${overdue.id}`,exact:true}).click();await page.getByRole('button',{name:'No Show',exact:true}).waitFor();
 check('Review sheet displays overdue separately from recorded lifecycle',await page.getByText('Overdue — outcome not recorded',{exact:true}).count()>=1);
 await page.getByRole('button',{name:'No Show',exact:true}).click();await page.getByRole('button',{name:'Confirm No Show',exact:true}).click();
 await alerts.getByRole('button',{name:`Review appointment ${overdue.id}`,exact:true}).waitFor({state:'detached'});
 check('Explicit outcome clears queue immediately',!(await api(countPath)).overdue);
 check('Saved no-show outcome survives independent readback',(await api('/appointments/'+overdue.id)).status==='no_show');
 const remaining=await api('/appointments/'+late.id);check('Late alert never auto-labels a customer no-show',remaining.status==='scheduled'&&remaining.attention.state==='late');
 await api('/appointments/'+late.id,'PATCH',{status:'completed'});
 await alerts.getByRole('button',{name:`Review appointment ${late.id}`,exact:true}).waitFor({state:'detached'});
 check('Open calendar refreshes external outcome via live polling without reload',!(await api(countPath)).late);
 await api('/appointments/'+unassigned.id,'PATCH',{closerUserId:me.userId});
 check('Assignment clears only the unassigned signal',(await api(countPath)).unassigned===0);
 await api('/appointments/'+soon.id,'DELETE');check('Cancellation clears future reminder',(await api(countPath)).dueSoon===0);
 await page.goto(base+'/calendar?campaignId='+campaignId);await page.getByRole('heading',{name:'Calendar',exact:true}).waitFor();
 check('Reloaded resolved appointments leave no stale attention cards',await page.getByRole('region',{name:'Appointment alerts'}).count()===0);
 const list=await api('/appointments?scope=team&campaignId='+campaignId);check('Scheduled UTC instant/duration unchanged through alert reads',list.find(a=>a.id===unassigned.id).scheduledAt===unassigned.scheduledAt&&list.find(a=>a.id===unassigned.id).durationMinutes===90);
 failAlerts=true;await page.goto(base+'/my-zone?campaignId='+campaignId);await page.getByRole('link',{name:/Calendar.*Alerts unavailable/}).waitFor();check('Alert-network failure is shown, not misreported as zero appointments',true);
 check('No browser exceptions',errors.length===0);check('Phone viewport has no document-wide horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',checks,errors,scope:'Actual compiled backend/built UI and real disposable PostgreSQL. Fictional appointments only. Phone viewport with Georgia timezone. Real outcome/assignment/cancellation readback and30s refresh; no HRN or external notifications.'},null,2));
}catch(e){await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,errors,failure:String(e),pageText:await page.locator('body').innerText()},null,2));throw e;}finally{await browser.close();}
