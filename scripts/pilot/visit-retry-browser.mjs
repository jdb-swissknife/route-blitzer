import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

// Invoked only by the disposable Georgia capture test, never a live pilot.
const root = path.resolve(import.meta.dirname, '../..');
const ui = path.join(root, 'artifacts/sales-outreach');
const apiBase = process.env.RETRY_BROWSER_API;
assert.match(apiBase ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(new URL(process.env.DATABASE_URL).searchParams.get('host'), /^\/tmp\/pulsia-ga-/);
const out = process.env.GEORGIA_EVIDENCE_DIR;
const requireUI = createRequire(path.join(ui,'package.json'));
const { createServer } = await import(requireUI.resolve('vite'));
const stem = `retry-harness-${process.pid}`;
const html = path.join(ui,`${stem}.html`), entry = path.join(ui,`${stem}.tsx`);
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value,name); checks.push(name); };
let vite, browser;
try {
  await fs.writeFile(html,`<html><body><div id="root"></div><script type="module" src="/${stem}.tsx"></script></body></html>`);
  await fs.writeFile(entry,`import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {VisitLogForm} from './src/components/visit-form';
import './src/index.css';
const n=new URLSearchParams(location.search).get('case');
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><VisitLogForm neighborhoodId={${Number(process.env.RETRY_BROWSER_NEIGHBORHOOD)}} campaignId={${Number(process.env.RETRY_BROWSER_CAMPAIGN)}} initialAddress={n+' Browser Retry Fixture Lane, Atlanta, GA 30303'} initialLat={33.75} initialLng={-84.39} fieldCapture={true} onDone={()=>{}} /></QueryClientProvider>);`);
  vite = await createServer({configFile:path.join(ui,'vite.config.ts'),server:{host:'127.0.0.1',port:0},logLevel:'error'});
  await vite.listen();
  const base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  for (const scenario of ['90','91','92','93','94']) {
    const audio = scenario==='91' || scenario==='93';
    const reload = scenario==='92' || scenario==='93' || scenario==='94';
    const ctx = await browser.newContext({viewport:{width:390,height:844},permissions:['microphone'],serviceWorkers:'block'});
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    page.on('pageerror',e=>errors.push(e.message));
    const visitPayloads=[], appointmentPayloads=[], uploadPayloads=[];
    let savedVisit, savedAppointment, savedUpload;
    let lastVisitStatus;
    let loseVisit = !audio || reload, loseAppointment = scenario==='90', loseUpload = scenario==='91';
    await ctx.route('**/api/**', async route => {
      try {
      const req=route.request(), url=new URL(req.url());
      const isVisit=url.pathname==='/api/visits' && req.method()==='POST';
      const isAppointment=url.pathname==='/api/appointments' && req.method()==='POST';
      const isUpload=url.pathname.endsWith('/media/upload') && req.method()==='POST';
      if (isVisit) visitPayloads.push(req.postDataJSON());
      if (isAppointment) appointmentPayloads.push(req.postDataJSON());
      if (isUpload) uploadPayloads.push(req.postDataJSON());
      const response=await route.fetch({url:apiBase+url.pathname+url.search,headers:{...req.headers(),origin:'https://pulsia-georgia.trustmvs.com'}});
      if (isVisit) lastVisitStatus=response.status();
      if (isVisit && response.ok()) savedVisit=await response.json();
      if (isAppointment && response.ok()) savedAppointment=await response.json();
      if (isUpload && response.ok()) savedUpload=await response.json();
      if (isVisit && loseVisit) { assert.equal(response.status(),201); loseVisit=false; await route.abort('failed'); return; }
      if (isAppointment && loseAppointment) { assert.equal(response.status(),201); loseAppointment=false; await route.abort('failed'); return; }
      if (isUpload && loseUpload) { assert.equal(response.status(),201); loseUpload=false; await route.abort('failed'); return; }
      await route.fulfill({response});
      } catch (error) {
        errors.push(String(error));
        await route.abort('failed').catch(()=>{});
      }
    });
    await page.goto(base+'/'+stem+'.html?case='+scenario);
    await page.evaluate(async ({username,password})=>{
      const r=await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password})});
      if (!r.ok) throw new Error('Disposable browser login failed');
    },{username:process.env.RETRY_BROWSER_USERNAME,password:process.env.RETRY_BROWSER_PASSWORD});
    await page.reload();
    await page.getByRole('button',{name:'Book',exact:true}).click();
    await page.locator('input[type=datetime-local]').fill('2026-09-30T10:00');
    await page.getByRole('button',{name:'Myself',exact:true}).click();
    await page.getByRole('checkbox',{name:/I confirm this is the actual door/}).check();
    if (audio) {
      await page.getByRole('checkbox',{name:'Occupant explicitly consented to this recording',exact:true}).check();
      await page.getByRole('button',{name:'Record Conversation',exact:true}).click();
      await page.getByRole('button',{name:/Stop \(0:02\)/}).waitFor();
      await page.getByRole('button',{name:/Stop \(/}).click();
      await page.getByText('Ready — will save with this visit',{exact:true}).waitFor();
    }
    const submit=()=>page.getByRole('button',{name:'Log Visit',exact:true}).click();
    await submit();
    await page.getByRole('alert').filter({hasText:audio&&!reload?'recording upload is not complete':'Save not confirmed'}).waitFor();
    check(`${scenario}: failure never claims completed visit`,await page.getByText('Visit logged',{exact:true}).count()===0);
    check(`${scenario}: submitted inputs disabled and inert`,await page.locator('fieldset').evaluate(e=>e.disabled && e.inert));
    if (reload) {
      if (scenario==='94') await page.evaluate(()=>{
        const key=Object.keys(localStorage).find(k=>k.endsWith(':submission'));
        const receipt=JSON.parse(localStorage.getItem(key));
        receipt.payload.propertyType='commercial';
        localStorage.setItem(key,JSON.stringify(receipt));
      });
      await page.reload();
      await page.getByText(/Submission locked for safe retry/).waitFor();
      check(`${scenario}: retry lock survives reload`,await page.locator('fieldset').evaluate(e=>e.disabled && e.inert));
    } else {
      // Bypass only DOM controls, simulating stale handlers/portal edits. The
      // immutable submission must still be the source for ALL subsequent calls.
      await page.locator('fieldset').evaluate(e=>{e.disabled=false;e.inert=false;});
      await page.locator('textarea').fill('Changed after ambiguous save');
      await page.locator('input[type=datetime-local]').fill('2026-10-01T11:00');
      await page.getByRole('button',{name:'Manager',exact:true}).click();
    }
    await submit();
    if (scenario==='90') {
      await page.getByRole('alert').filter({hasText:'calendar handoff is not complete'}).waitFor();
      await submit();
    }
    if (scenario==='94') {
      await page.getByRole('alert').filter({hasText:'original payload cannot be matched'}).waitFor();
      check('real API conflict blocks every downstream upload and appointment',lastVisitStatus===409 && uploadPayloads.length===0 && appointmentPayloads.length===0);
      check('conflict retains original request ID instead of creating new work',visitPayloads.length===2 && visitPayloads[0].clientRequestId===visitPayloads[1].clientRequestId);
    } else if (scenario==='93') {
      await page.getByRole('alert').filter({hasText:'original recording is no longer available'}).waitFor();
      check('lost audio after reload blocks upload and appointment',uploadPayloads.length===0 && appointmentPayloads.length===0);
    } else {
      await page.getByText('Visit logged',{exact:true}).waitFor();
      check(`${scenario}: appointment assigned to original closer`,savedAppointment.appointment.closerUserId===Number(process.env.RETRY_BROWSER_USER_ID));
      if (scenario==='90') {assert.deepEqual(appointmentPayloads[0],appointmentPayloads[1]);check('lost appointment response uses identical handoff',true);}
      if (audio) {assert.deepEqual(uploadPayloads[0],uploadPayloads[1]);check('lost upload response uses original audio bytes and consent',!!savedUpload.id);}
      check(`${scenario}: receipt removed only after completed handoff`,await page.evaluate(()=>!Object.keys(localStorage).some(k=>k.endsWith(':submission'))));
    }
    if (scenario!=='94') {
      check(`${scenario}: original visit recovered`,savedVisit.idempotent===true);
      for (const p of visitPayloads.slice(1)) assert.deepEqual(p,visitPayloads[0]);
      check(`${scenario}: every retry uses identical payload and request ID`,visitPayloads.length>=2);
    }
    await page.screenshot({path:path.join(out,`retry-browser-${scenario}.png`)});
    await ctx.close();
  }
  check('no uncaught browser exceptions',errors.length===0);
  await fs.writeFile(path.join(out,'BROWSER-RESULT.json'),JSON.stringify({status:'PASS',scope:'actual VisitLogForm in Chrome, real disposable API/database; emulated phone and microphone; injected response loss',checks,errors},null,2));
} catch(error) {
  await fs.writeFile(path.join(out,'BROWSER-RESULT.json'),JSON.stringify({status:'FAIL',checks,errors,error:String(error)},null,2));
  throw error;
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
  await fs.rm(html,{force:true}); await fs.rm(entry,{force:true});
}
