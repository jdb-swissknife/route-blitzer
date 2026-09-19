import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('connected runtime blocks provider fetch, external TCP and unrelated UNIX sockets before connection',()=>{
 const file=fileURLToPath(new URL('../src/lib/connected-egress.ts',import.meta.url));
 const child=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',`import assert from 'node:assert/strict';import net from 'node:net';await import(${JSON.stringify(file)});await assert.rejects(()=>fetch('https://example.invalid'),/PROVIDER_FETCH_DISABLED/);assert.throws(()=>new net.Socket().connect(443,'example.invalid'),/EGRESS_DENIED/);assert.throws(()=>new net.Socket().connect({path:'/unapproved/socket'}),/EGRESS_DENIED/);console.log('egress-denied-before-network');`],{env:{...process.env,PULSIA_CONNECTED_CONFIG:'unit-only-no-config-read',DATABASE_URL:'postgres://unit@localhost/pulsia_field_connected_unit?host=/private/unit/socket&port=25628'},encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);assert.match(child.stdout,/egress-denied-before-network/);
});
