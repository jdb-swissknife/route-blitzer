// Connected rehearsal runtime egress policy, bundled before application imports.
// No network providers are allowed. Only the explicitly configured PostgreSQL
// UNIX socket may be opened; this is not the local acceptance-runner guard.
import net from 'node:net';
import { syncBuiltinESMExports } from 'node:module';

if (process.env.PULSIA_CONNECTED_CONFIG || process.env.PULSIA_GEORGIA_PILOT === "true") {
 const db=new URL(process.env.DATABASE_URL||'');
 const host=db.searchParams.get('host')||'';
 const port=db.searchParams.get('port')||'5432';
 if(!host.startsWith('/') || host.includes('..') || !/^\d{1,5}$/.test(port))throw new Error('Explicit connected UNIX database socket required');
 const permittedPath=`${host}/.s.PGSQL.${port}`;
 const original=net.Socket.prototype.connect;
 net.Socket.prototype.connect=function(this: net.Socket, ...input: any[]):any {
  const args=Array.isArray(input[0])?input[0]:input;
  const first=args[0];const options=first&&typeof first==='object'?first:typeof first==='string'?{path:first}:{};
  if(options.path!==permittedPath)throw new Error('CONNECTED_REHEARSAL_EGRESS_DENIED');
  return (original as any).apply(this,input);
 } as typeof original;
 globalThis.fetch=async()=>{throw new Error('CONNECTED_REHEARSAL_PROVIDER_FETCH_DISABLED')};
 syncBuiltinESMExports();
}
