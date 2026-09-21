import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watchLocationBestFix } from '../artifacts/sales-outreach/src/lib/geolocation';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { wallClockToIso } from '../artifacts/sales-outreach/src/lib/appointment-time';
test('Georgia appointment time is Eastern regardless of device timezone',()=>{
 assert.equal(wallClockToIso('2026-09-22T10:00','America/New_York'),'2026-09-22T14:00:00.000Z');
 assert.throws(()=>wallClockToIso('2026-03-08T02:30','America/New_York'));
});
function gps(samples: Array<{latitude:number;longitude:number;accuracy:number;timestamp:number}>, denied=false) {
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{watchPosition(ok:any,fail:any){setTimeout(()=>{if(denied)fail({code:1});else for(const s of samples)ok({coords:s,timestamp:s.timestamp});},0);return 1;},clearWatch(){}}}});
}
test('fresh GPS selected, stale/future/0,0/invalid samples never become fixes',async()=>{
 const now=Date.now();
 gps([{latitude:0,longitude:0,accuracy:1,timestamp:now},{latitude:33.7,longitude:-84.3,accuracy:1,timestamp:now-60000},{latitude:33.7,longitude:-84.3,accuracy:1,timestamp:now+60000},{latitude:99,longitude:-84,accuracy:1,timestamp:now},{latitude:33.75,longitude:-84.39,accuracy:10,timestamp:now}]);
 const fix=await watchLocationBestFix({convergenceMs:30});assert.equal(fix.latitude,33.75);assert.equal(fix.accuracy,10);
});
test('no fix and permission denial reject instead of reusing previous door',async()=>{
 gps([]);await assert.rejects(watchLocationBestFix({convergenceMs:10}));gps([],true);await assert.rejects(watchLocationBestFix({convergenceMs:10}));
});
test('poor accuracy remains explicitly poor, never upgraded into a precise fix',async()=>{
 gps([{latitude:33.75,longitude:-84.39,accuracy:250,timestamp:Date.now()}]);const f=await watchLocationBestFix({convergenceMs:15});assert.equal(f.accuracy,250);
});
test('pilot runtime denies provider calls, TCP and other sockets before connection',()=>{
 const file=fileURLToPath(new URL('../artifacts/api-server/src/lib/connected-egress.ts',import.meta.url));
 const child=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',`import assert from 'node:assert/strict';import net from 'node:net';await import(${JSON.stringify(file)});await assert.rejects(()=>fetch('https://example.invalid'),/PROVIDER_FETCH_DISABLED/);assert.throws(()=>new net.Socket().connect(443,'example.invalid'),/EGRESS_DENIED/);assert.throws(()=>new net.Socket().connect({path:'/other/socket'}),/EGRESS_DENIED/);`],{env:{...process.env,PULSIA_CONNECTED_CONFIG:'',PULSIA_GEORGIA_PILOT:'true',DATABASE_URL:'postgres://unit@localhost/pulsia_ga_unit?host=/private/unit/socket&port=25439'},encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);
});
