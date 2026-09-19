import type { RequestHandler } from "express";
import fs from "node:fs";
import { captureEnabled } from "./field-capture";
export const pilotBoundary: RequestHandler = (req, res, next) => {
  if (!captureEnabled()) return next();
  res.setHeader("Permissions-Policy", "geolocation=(self), camera=(), microphone=(self), payment=()");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Strict-Transport-Security", "max-age=31536000");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.openfreemap.org https://*.arcgisonline.com; connect-src 'self' https://*.openfreemap.org https://*.arcgisonline.com; worker-src 'self' blob:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  const allowedMedia = (req.method === "GET" && /^\/api\/visits\/\d+\/media$/.test(req.path)) || (req.method === "POST" && /^\/api\/visits\/\d+\/media\/upload$/.test(req.path)) || (req.method === "GET" && /^\/api\/media\/file\/audio-\d+-[a-f0-9]{64}\.(webm|m4a)$/.test(req.path));
  if (/^\/api\/(agent|integrations|geocode|coach|suggestions|knowledge-captures)(\/|$)/.test(req.path) || (/\/media(?:\/|$)/.test(req.path) && !allowedMedia) || req.path === "/api/client-errors") { res.status(404).end(); return; }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    if (origin && origin !== process.env.PULSIA_PILOT_ORIGIN) { res.status(403).json({ error: "Same-origin access required" }); return; }
    if (process.env.PULSIA_PILOT_WRITE_PAUSE_FILE && fs.existsSync(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE) && !/^\/api\/auth\/(login|logout)$/.test(req.path)) { res.status(503).json({ error: "Field writes are paused. Contact your manager; this visit was not saved." }); return; }
  }
  next();
};
