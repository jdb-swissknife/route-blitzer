import fs from "node:fs";
import type { RequestHandler } from "express";
import { pool } from "@workspace/db";

export type ConnectedBinding = {
  reference: string; hrnCompanyId: string; hrnCandidateId: string; hrnUserId: string;
  userId: number; workspaceId: number; teamId: number; membershipId: number; campaignId: number;
  installerRef: string; region: string; stateCode: string; productCodes: string[];
};
export type ConnectedConfig = {
  version: number; environmentId: string; profile: "local" | "staging";
  lifecycle?: "standing-private";
  startsAt: string; expiresAt: string | null; hrnOrigin: string; fieldOrigin: string;
  hrnDatabase: string; fieldDatabase: string; databaseSocket: string;
  bindings: ConnectedBinding[];
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const standingPrivate = (c: ConnectedConfig) => c.version===2 && c.lifecycle==="standing-private" && c.profile==="staging";
export const connectedActive = (c: ConnectedConfig, now=Date.now()) => now>=Date.parse(c.startsAt) && (standingPrivate(c) || (c.expiresAt!==null && now<Date.parse(c.expiresAt)));
export function validateConnectedConfig(c: ConnectedConfig, now = Date.now()): ConnectedConfig {
  const fail = () => { throw new Error("Invalid bounded connected-staging configuration"); };
  if (!c || !/^rehearsal-[a-z0-9-]{1,60}$/.test(c.environmentId) || !["local","staging"].includes(c.profile)) fail();
  const start=Date.parse(c.startsAt), end=Date.parse(c.expiresAt || "");
  const bounded=c.version===1 && c.lifecycle===undefined && Number.isFinite(end) && end>start && end-start<=7200000;
  const standing=standingPrivate(c) && c.expiresAt===null;
  if ((!bounded && !standing) || !Number.isFinite(start) || !connectedActive(c,now)) fail();
  for (const [s,app] of [[c.hrnOrigin,"hrn"],[c.fieldOrigin,"field"]]) {
    const u=new URL(s);
    if(u.protocol!=="https:" || u.origin!==s || u.username || u.password || u.search || u.hash) fail();
    if(c.profile==="local" ? u.hostname!==`${app}.localhost` : u.hostname!==`pulsia-${app}-connected-test.trustmvs.com` || !!u.port) fail();
  }
  if(!/^pulsia_hrn_connected_[a-z0-9_]+$/.test(c.hrnDatabase) || !/^pulsia_field_connected_[a-z0-9_]+$/.test(c.fieldDatabase) || !c.databaseSocket.startsWith("/") || c.databaseSocket.includes("..")) fail();
  if(!Array.isArray(c.bindings) || c.bindings.length<1 || c.bindings.length>20) fail();
  if(Object.keys(c).some(k=>!["version","lifecycle","environmentId","profile","startsAt","expiresAt","hrnOrigin","fieldOrigin","hrnDatabase","fieldDatabase","databaseSocket","bindings"].includes(k))) fail();
  const refs=new Set<string>(), users=new Set<number>(), hrnUsers=new Set<string>();
  for(const b of c.bindings) {
    if(!b || !/^rehearsal-[a-z0-9-]{1,80}$/.test(b.reference) || refs.has(b.reference) || users.has(b.userId) || hrnUsers.has(b.hrnUserId)) fail();
    if(Object.keys(b).some(k=>!["reference","hrnCompanyId","hrnCandidateId","hrnUserId","userId","workspaceId","teamId","membershipId","campaignId","installerRef","region","stateCode","productCodes"].includes(k))) fail();
    refs.add(b.reference);users.add(b.userId);hrnUsers.add(b.hrnUserId);
    if(![b.hrnCompanyId,b.hrnCandidateId,b.hrnUserId].every(x=>uuid.test(x)) || ![b.userId,b.workspaceId,b.teamId,b.membershipId,b.campaignId].every(x=>Number.isSafeInteger(x)&&x>0)) fail();
    if(!/^rehearsal-installer-[a-z0-9-]{1,60}$/.test(b.installerRef) || !/^\d{5}$/.test(b.region) || !/^[A-Z]{2}$/.test(b.stateCode) || !Array.isArray(b.productCodes) || !b.productCodes.includes("solar") || b.productCodes.some(x=>!["solar","hvac","battery"].includes(x)) || new Set(b.productCodes).size!==b.productCodes.length) fail();
  }
  return c;
}
export function loadConnectedConfig(): ConnectedConfig {
  const file=process.env.PULSIA_CONNECTED_CONFIG;
  if(!file) throw new Error("Explicit connected configuration file required");
  const c=validateConnectedConfig(JSON.parse(fs.readFileSync(file,"utf8")));
  if(process.env.NODE_ENV!=="production" || process.env.HOST!=="127.0.0.1" || (process.env.SESSION_SECRET||"").length<32 || !(Number(process.env.SESSION_TTL_SECONDS)>0 && Number(process.env.SESSION_TTL_SECONDS)<=7200) || process.env.CALLBACK_CRON_ENABLED!=="false" || process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED!=="false" || process.env.ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON!=="[]") throw new Error("Unsafe connected runtime environment");
  for(const [k,v] of Object.entries(process.env)) if(v && /^(SPEKO|OPENAI|ANTHROPIC|TWILIO|STRIPE|SMTP|RESEND|SENDGRID|CLERK|COMPOSIO|CHECKR|GOOGLE|MAPBOX|AGENT_API)/.test(k)) throw new Error("Provider credentials prohibited in connected rehearsal");
  const db=new URL(process.env.DATABASE_URL||"");
  if(!["postgres:","postgresql:"].includes(db.protocol) || db.pathname!==`/${c.fieldDatabase}` || db.searchParams.get("host")!==c.databaseSocket) throw new Error("Connected database identity mismatch");
  return c;
}
// Only the exact fictional campaign bound to a validated standing configuration
// is continuously available. Ordinary campaign schedules remain unchanged.
export function standingCampaign(id: number): boolean {
  if (!process.env.PULSIA_CONNECTED_CONFIG) return false;
  const c=loadConnectedConfig();
  return standingPrivate(c) && c.bindings.some(b=>b.campaignId===id);
}
export async function verifyConnectedDatabase(c: ConnectedConfig) {
  const r=await pool.query("SELECT current_database() AS db, environment_id FROM pulsia_connected_environment WHERE singleton=true");
  if(r.rows.length!==1 || r.rows[0].db!==c.fieldDatabase || r.rows[0].environment_id!==c.environmentId) throw new Error("Connected database marker mismatch");
  const access=(await pool.query(`SELECT NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
    AND NOT has_schema_privilege(current_user,'public','CREATE')
    AND NOT has_table_privilege(current_user,'pulsia_connected_scopes','INSERT,UPDATE,DELETE,TRUNCATE')
    AND NOT has_table_privilege(current_user,'pulsia_connected_environment','INSERT,UPDATE,DELETE,TRUNCATE')
    AND (SELECT pg_get_userbyid(datdba)<>current_user FROM pg_database WHERE datname=current_database()) AS safe
    FROM pg_roles WHERE rolname=current_user`)).rows[0];
  if(access?.safe!==true) throw new Error("Connected runtime role must be non-owning and scope-read-only");
}
export function connectedBoundary(c: ConnectedConfig): RequestHandler {
  return (req,res,next)=>{
    const requestPath = req.path.replace(/^\/api\/rep-preview\/[^/]+(?=\/)/, "/api");
    res.setHeader("Cache-Control","no-store, no-transform");res.setHeader("Referrer-Policy","no-referrer");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Content-Security-Policy", standingPrivate(c) ? "connect-src 'self' https://tiles.openfreemap.org https://server.arcgisonline.com; font-src 'self' data:; img-src 'self' data: blob: https://tiles.openfreemap.org https://server.arcgisonline.com; frame-ancestors 'none'" : "connect-src 'self'; font-src 'self' data:; img-src 'self' data: blob:; frame-ancestors 'none'");
    if(!connectedActive(c)) {res.status(410).json({error:"Rehearsal access expired"});return;}
    if(req.headers.origin && req.headers.origin!==c.fieldOrigin) {res.status(403).json({error:"Origin denied"});return;}
    if(req.path==="/api/rehearsal-basemap-unavailable") {res.status(503).json({error:"Basemap providers disabled for fictional rehearsal"});return;}
    if(requestPath.startsWith("/api/auth/") && !["/api/auth/login","/api/auth/logout","/api/auth/me"].includes(requestPath)) {res.status(404).end();return;}
    if(/%(?:2f|5c|2e)|\.\.|\\/i.test(req.originalUrl.split("?")[0]) || /^\/api\/(agent|integrations|geocode|coach|suggestions|knowledge-captures)(\/|$)/.test(requestPath)) {res.status(404).end();return;}
    next();
  };
}
