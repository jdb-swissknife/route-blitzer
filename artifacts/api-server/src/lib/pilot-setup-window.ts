import fs from "node:fs";
import path from "node:path";

// Root-controlled, expiring exception to WRITE-PAUSED, never a capture unlock.
// Route authorization still applies. Malformed/missing/expired files fail closed.
export function pilotSetupWindow() {
  const pauseFile = process.env.PULSIA_PILOT_WRITE_PAUSE_FILE;
  if (!pauseFile) return null;
  const file = path.join(path.dirname(pauseFile), "SETUP-WINDOW.json");
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.uid !== 0 || (st.mode & 0o022) !== 0) return null;
    const config = JSON.parse(fs.readFileSync(file, "utf8"));
    const start = Date.parse(config.startsAt), end = Date.parse(config.expiresAt), now = Date.now();
    if (config.scope !== "Georgia account and campaign setup only" || !Number.isFinite(start) || !Number.isFinite(end) || start > now || end <= now || end - start > 72 * 3600000) return null;
    return { expiresAt: config.expiresAt as string };
  } catch { return null; }
}
export function pilotSetupRequest(method: string, requestPath: string) {
  if (!pilotSetupWindow()) return false;
  return (method === "POST" && /^\/api\/(auth\/(redeem|change-password)|manager\/invites(?:\/\d+\/resend)?|field-capture\/setup)$/.test(requestPath)) ||
    (method === "DELETE" && /^\/api\/manager\/invites\/\d+$/.test(requestPath));
}
export function pilotWritePaused() {
  return !!process.env.PULSIA_PILOT_WRITE_PAUSE_FILE && fs.existsSync(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE);
}

export function pilotPreflightUser(method: string, requestPath: string, userId?: number) {
  if (!userId || !process.env.PULSIA_PILOT_WRITE_PAUSE_FILE) return false;
  const allowed = (method === "POST" && /^\/api\/(visits(?:\/\d+\/media\/upload)?|appointments)$/.test(requestPath)) || (method === "PATCH" && /^\/api\/appointments\/\d+$/.test(requestPath));
  if (!allowed) return false;
  try {
    const file=path.join(path.dirname(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE), "PREFLIGHT-WINDOW.json");
    const st=fs.lstatSync(file);
    if (!st.isFile() || st.uid !== 0 || (st.mode & 0o022)) return false;
    const config=JSON.parse(fs.readFileSync(file,"utf8"));
    const start=Date.parse(config.startsAt), end=Date.parse(config.expiresAt), now=Date.now();
    return config.scope === "Georgia supervised device preflight only" && Number.isFinite(start) && Number.isFinite(end) && start <= now && end > now && end-start <= 30*60000 && Array.isArray(config.userIds) && config.userIds.length <= 4 && config.userIds.every((id:unknown)=>Number.isSafeInteger(id) && Number(id)>0) && config.userIds.includes(userId);
  } catch { return false; }
}
