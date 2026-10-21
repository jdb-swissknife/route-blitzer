import type { RequestHandler } from "express";
import { pilotSetupRequest, pilotWritePaused, pilotPreflightUser } from "./pilot-setup-window";
import { captureEnabled } from "./field-capture";
export const pilotBoundary: RequestHandler = (req, res, next) => {
  if (!captureEnabled()) return next();
  // Preserve pilot endpoint prohibitions through the read-only namespace.
  const requestPath = req.path.replace(/^\/api\/rep-preview\/[^/]+(?=\/)/, "/api");
  res.setHeader("Permissions-Policy", "geolocation=(self), camera=(), microphone=(self), payment=()");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Strict-Transport-Security", "max-age=31536000");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.openfreemap.org https://*.arcgisonline.com; connect-src 'self' https://*.openfreemap.org https://*.arcgisonline.com; worker-src 'self' blob:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  const allowedMedia = (req.method === "GET" && /^\/api\/visits\/\d+\/media$/.test(requestPath)) || (req.method === "POST" && /^\/api\/visits\/\d+\/media\/upload$/.test(requestPath)) || (req.method === "GET" && /^\/api\/media\/file\/audio-\d+-[a-f0-9]{64}\.(webm|m4a)$/.test(requestPath));
  if (/^\/api\/(agent|integrations|geocode|coach|suggestions|knowledge-captures)(\/|$)/.test(requestPath) || (/\/media(?:\/|$)/.test(requestPath) && !allowedMedia) || requestPath === "/api/client-errors") { res.status(404).end(); return; }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    if (origin && origin !== process.env.PULSIA_PILOT_ORIGIN) { res.status(403).json({ error: "Same-origin access required" }); return; }

  }
  next();
};

// Runs after sessionContext so a bounded phone preflight is limited to explicit
// individual accounts. WRITE-PAUSED stays present and all ordinary guards apply.
export const pilotWriteGate: RequestHandler = (req, res, next) => {
  const locateDiagnostic = req.method === 'POST' && req.path === '/api/field-capture/locate-diagnostics';
  const addressOrientation = req.method === 'POST' && req.path === '/api/field-capture/address-location';
  if (captureEnabled() && !["GET", "HEAD", "OPTIONS"].includes(req.method) && pilotWritePaused() && !locateDiagnostic && !addressOrientation && !/^\/api\/auth\/(login|logout)$/.test(req.path) && !pilotSetupRequest(req.method, req.path) && !pilotPreflightUser(req.method, req.path, req.userId)) {
    res.status(503).json({error:"Field writes are paused. Contact your manager; this change was not saved."}); return;
  }
  next();
};
