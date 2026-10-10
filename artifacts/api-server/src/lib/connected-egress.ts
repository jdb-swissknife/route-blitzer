// Rehearsal stays socket-only. The separately flagged Georgia parcel pilot
// gets ONLY bounded parcel queries / property-locality reverse geocoding.
// TCP egress is scoped to validated HTTPS fetches, never generally enabled.
import net from 'node:net';
import { createParcelEgressGuard } from './parcel-egress-policy';
import { syncBuiltinESMExports } from 'node:module';

if (process.env.PULSIA_CONNECTED_CONFIG || process.env.PULSIA_GEORGIA_PILOT === "true") {
 const db=new URL(process.env.DATABASE_URL||'');
 const host=db.searchParams.get('host')||'';
 const port=db.searchParams.get('port')||'5432';
 if(!host.startsWith('/') || host.includes('..') || !/^\d{1,5}$/.test(port))throw new Error('Explicit connected UNIX database socket required');
 const permittedPath=`${host}/.s.PGSQL.${port}`;
 const guard=createParcelEgressGuard(globalThis.fetch.bind(globalThis),()=>({
  pilot:process.env.PULSIA_GEORGIA_PILOT==='true',rehearsal:!!process.env.PULSIA_CONNECTED_CONFIG,
  parcel:process.env.PULSIA_PARCEL_PREFILL==='true',chatham:process.env.PULSIA_PARCEL_CHATHAM_PILOT==='true',
  liberty:process.env.PULSIA_PARCEL_LIBERTY_PILOT==='true',
 }),permittedPath);
 const original=net.Socket.prototype.connect;
 net.Socket.prototype.connect=function(this: net.Socket, ...input: any[]):any {
  const args=Array.isArray(input[0])?input[0]:input;
  const first=args[0];const options=first&&typeof first==='object'?first:typeof first==='string'?{path:first}:{};
  if(!guard.socketAllowed(options))throw new Error('CONNECTED_REHEARSAL_EGRESS_DENIED');
  return (original as any).apply(this,input);
 } as typeof original;
 globalThis.fetch=guard.fetch;
 syncBuiltinESMExports();
}
