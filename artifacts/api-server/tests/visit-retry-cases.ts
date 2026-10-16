import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { pool } from '@workspace/db';

type Request = (path: string, method?: string, cookie?: string, body?: unknown) => Promise<any>;
export async function verifyVisitRetries(request: Request, rep: string, teammate: string, foreign: string, door: Record<string, unknown>, hvacId: number) {
  let checks = 0;
  const check = (v: unknown, message: string) => { assert.ok(v, message); checks++; };
  const body = { ...door, clientRequestId: randomUUID(), streetAddress: '80 Retry Fixture Lane, Atlanta, GA 30303', outcome: 'callback', nextActionDate: '2026-09-25T15:00:00.000Z', productInterests: [{productId: hvacId, interestLevel: 'high'}] };
  const saved = await request('/visits', 'POST', rep, body);
  assert.equal(saved.status, 201, JSON.stringify(saved.body)); checks++;
  const effects = async () => (await pool.query(`SELECT
    (SELECT count(*)::int FROM home_visits WHERE client_request_id=$1) AS visits,
    (SELECT count(*)::int FROM home_tasks WHERE source_visit_id=$2) AS tasks,
    (SELECT count(*)::int FROM home_visit_products WHERE home_visit_id=$2) AS products,
    (SELECT doors_knocked FROM neighborhoods WHERE id=$3) AS knocks`, [body.clientRequestId, saved.body.id, door.neighborhoodId])).rows[0];
  const before = await effects();
  // Treat first response as lost: retry must read the original saved result.
  const retry = await request('/visits', 'POST', rep, body);
  check(retry.status === 200 && retry.body.idempotent && retry.body.id === saved.body.id, 'response-loss retry returns original visit');
  const changes: Record<string, unknown>[] = [
    {productContext:'hvac'}, {propertyType:'commercial'}, {latitude:33.76}, {longitude:-84.4},
    {outcome:'not_home'}, {notes:'Changed'}, {contactName:'Fictional Person'}, {contactPhone:'5550101000'},
    {hvacAge:'18'}, {hvacBrand:'Fixture'}, {hvacCondition:'aging'}, {roofCondition:'aging'},
    {hasGas:false}, {heareEligible:'yes'}, {financingStatus:'ready'}, {solarDisposition:'booked'},
    {doorContactObservation:'no_answer'}, {solarPitchStatus:'partial'}, {homeownerStatus:'owner'},
    {hoaStatus:'yes'}, {financingReadiness:'ready'}, {shadeConcern:'high'},
    {nextActionDate:'2026-09-26T15:00:00.000Z'}, {visitedAt:'2026-09-21T15:00:00.000Z'},
    {productInterests:[]}, {productInterests:[{productId:hvacId,interestLevel:'low'}]},
    {productInterests:[{productId:hvacId,interestLevel:'high',result:'booked'}]},
    {productContext:'hvac',propertyType:'commercial',latitude:33.76},
  ];
  for (const change of changes) {
    const r = await request('/visits', 'POST', rep, {...body,...change});
    check(r.status === 409 && r.body.code === 'VISIT_RETRY_CONFLICT' && !r.body.id, `changed ${Object.keys(change)} rejected without saved data`);
  }
  const normalized = await request('/visits', 'POST', rep, {...body, contactName:null, nextActionDate:'2026-09-25T11:00:00-04:00', productInterests:[{productId:hvacId,interestLevel:'high',result:null}]});
  check(normalized.status===200 && normalized.body.id===saved.body.id, 'equivalent date and optional values replay');
  assert.deepEqual(await effects(), before); checks++;
  const persisted = (await pool.query('SELECT v.product_context,v.property_type,h.latitude FROM home_visits v JOIN homes h ON h.id=v.home_id WHERE v.id=$1',[saved.body.id])).rows[0];
  check(persisted.product_context==='solar' && persisted.property_type==='detached_residential' && Math.abs(persisted.latitude-33.75)<0.00001, 'F-01 database readback unchanged after conflicts');
  const collision = await request('/visits','POST',teammate,body);
  check(collision.status===409 && !collision.body.id && !collision.body.homeId, 'same-team cross-account UUID fails closed without data leak');
  const foreignRetry = await request('/visits','POST',foreign,body);
  check(foreignRetry.status>=400 && !foreignRetry.body.id, 'foreign team cannot replay');
  await pool.query('UPDATE home_visits SET request_fingerprint=NULL WHERE id=$1',[saved.body.id]);
  const historical = await request('/visits','POST',rep,body);
  check(historical.status===409 && historical.body.code==='VISIT_RETRY_CONFLICT', 'historical unverifiable intent fails closed');

  // Force BOTH requests through the early miss before either can insert. A
  // held advisory lock plus pg_stat_activity verifies the transaction path.
  for (const [number,different,outcome] of [[81,false,'callback'],[82,true,'callback'],[84,false,'book']] as const) {
    const concurrent = {...body,clientRequestId:randomUUID(),outcome,streetAddress:`${number} Concurrent Retry Fixture Lane, Atlanta, GA 30303`};
    const lock = await pool.connect();
    let requests: Promise<any[]> | undefined;
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[concurrent.clientRequestId]);
      requests = Promise.all([
        request('/visits','POST',rep,concurrent),
        request('/visits','POST',rep,{...concurrent,...(different?{propertyType:'commercial'}:{})}),
      ]);
      const deadline = Date.now()+10000;
      let waiting = 0;
      while (Date.now()<deadline) {
        await lock.query('SELECT pg_stat_clear_snapshot()');
        waiting = Number((await lock.query("SELECT count(*) AS n FROM pg_stat_activity WHERE wait_event='advisory' AND query LIKE '%pg_advisory_xact_lock%' AND pid<>pg_backend_pid()" )).rows[0].n);
        if (waiting>=2) break;
        await delay(20);
      }
      check(waiting>=2, 'both concurrent requests reached transaction retry lock');
      await lock.query('COMMIT');
      const results = await requests;
      assert.deepEqual(results.map(r=>r.status).sort(),different?[201,409]:[200,201]); checks++;
      if (!different) check(results[0].body.id===results[1].body.id,'identical concurrent replay shares visit ID');
      const rows = (await pool.query('SELECT count(*)::int AS n FROM home_visits WHERE client_request_id=$1',[concurrent.clientRequestId])).rows[0];
      check(rows.n===1,'concurrency produces one visit');
    } finally { await lock.query('ROLLBACK'); lock.release(); if (requests) await requests; }
  }

  const bookedBody = {...body,clientRequestId:randomUUID(),streetAddress:'83 Booking Retry Fixture Lane, Atlanta, GA 30303',outcome:'book'};
  const booked = await request('/visits','POST',rep,bookedBody);
  check(booked.status===201,'booked retry fixture');
  const appointmentBody = {homeVisitId:booked.body.id,closerUserId:booked.body.repUserId,scheduledAt:booked.body.nextActionDate};
  const appointment = await request('/appointments','POST',rep,appointmentBody);
  check(appointment.status===201,'appointment persisted');
  const bookedRetry = await request('/visits','POST',rep,bookedBody);
  check(bookedRetry.status===200 && bookedRetry.body.id===booked.body.id,'appointment linkage mutation does not break original visit retry');
  check((await request('/visits','POST',rep,{...bookedBody,clientRequestId:randomUUID(),outcome:'not_home'})).status===409,'new setter request cannot downgrade booked home');
  const appointmentRetry = await request('/appointments','POST',rep,appointmentBody);
  check(appointmentRetry.status===200 && appointmentRetry.body.appointment.id===appointment.body.appointment.id,'response-loss appointment retry one record');
  check((await request('/visits','POST',rep,{...bookedBody,nextActionDate:'2026-09-27T15:00:00Z'})).status===409,'changed booking time rejected');
  const returnBody = {clientRequestId:randomUUID(),appointmentId:appointment.body.appointment.id,outcome:'rescheduled',notes:'Fictional return',outcomeNotes:'Original outcome',dealValueCents:100,rescheduleTo:'2026-09-28T15:00:00Z'};
  const returned = await request('/visits','POST',rep,returnBody);
  check(returned.status===201,'return visit handoff persisted');
  check((await request('/visits','POST',rep,returnBody)).body.id===returned.body.id,'return handoff response-loss retry');
  for (const change of [{outcomeNotes:'Changed outcome'},{dealValueCents:200},{rescheduleTo:'2026-09-29T15:00:00Z'}]) check((await request('/visits','POST',rep,{...returnBody,...change})).status===409,`changed return handoff ${Object.keys(change)} rejected`);
  const appts = (await pool.query('SELECT count(*)::int AS n FROM appointments WHERE home_visit_id=$1',[booked.body.id])).rows[0];
  check(appts.n===2,'exactly original and rescheduled appointment; no retry duplicates');
  return {checks,changedFields:changes.length,forcedConcurrentLockPaths:3,persisted};
}
