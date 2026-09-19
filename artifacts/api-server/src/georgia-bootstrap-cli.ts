import fs from "node:fs";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { bootstrapGeorgiaOwner } from "./lib/georgia-bootstrap";
import { pool } from "@workspace/db";

// Root-only offline entry point. Environment supplied by protected remote runner.
// Never expose a token, password, DSN, cookie, query or database error in stdout.
try {
  if (process.getuid?.() !== 0 || process.argv[2] !== "--approved-initial-owner") throw new Error("guard");
  const root = "/etc/pulsia-georgia";
  const approval = JSON.parse(fs.readFileSync(`${root}/APPROVED.json`, "utf8"));
  const digest = crypto.createHash("sha256").update(fs.readFileSync(`${root}/OWNER-AUTHORIZATION.txt`)).digest("hex");
  if (approval.approved !== true || approval.scope !== "Georgia real-data Field pilot" || approval.ownerAuthorizationSha256 !== digest || !fs.existsSync(`${root}/WRITE-PAUSED`)) throw new Error("guard");
  if (new URL(process.env.DATABASE_URL!).pathname !== "/pulsia_ga_pilot" || process.env.PULSIA_PILOT_ORIGIN !== "https://pulsia-georgia.trustmvs.com") throw new Error("guard");
  // PostgreSQL uses peer auth for the non-owning app role. Root retains its real
  // uid only to write the private invitation; DB work runs with the app euid.
  const appUid = Number(execFileSync("/usr/bin/id", ["-u", "pulsia-ga-app"], {encoding:"utf8"}).trim());
  const appGid = Number(execFileSync("/usr/bin/id", ["-g", "pulsia-ga-app"], {encoding:"utf8"}).trim());
  if (!(appUid > 0 && appGid > 0)) throw new Error("app identity");
  process.setgroups!([appGid, Number(execFileSync("/usr/bin/id", ["-g", "pulsia-ga-pg"], {encoding:"utf8"}).trim())]);
  process.setegid!(appGid); process.seteuid!(appUid);
  let result;
  try { result = await bootstrapGeorgiaOwner(digest); }
  finally { await pool.end(); process.seteuid!(0); process.setegid!(0); }
  const secretPath = `${root}/initial-owner-invitation.json`;
  if (fs.existsSync(secretPath)) {
    const st = fs.lstatSync(secretPath);
    if (!st.isFile() || st.uid !== 0 || (st.mode & 0o077)) throw new Error("private output");
    const prior = JSON.parse(fs.readFileSync(secretPath, "utf8"));
    if (prior.ownerUserId !== result.ownerUserId || prior.teamId !== result.teamId || (!result.ownerRedeemed && prior.ownerInvite?.url !== result.ownerInvite?.url)) throw new Error("output conflict");
  } else fs.writeFileSync(secretPath, JSON.stringify(result, null, 2), {mode:0o600, flag:"wx"});
  const {ownerInvite, ...safe} = result;
  console.log(JSON.stringify({status:"PASS", ...safe, privateInvitationFile:secretPath, inviteConsumed:false, passwordSet:false}));
} catch { console.error("Georgia bootstrap refused or failed. No secret details emitted; inspect guards/state privately. Never reset or rerun a legacy seed."); process.exitCode = 1; }
finally { if (!(pool as any).ended) await pool.end(); }
