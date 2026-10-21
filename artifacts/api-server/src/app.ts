import express, { type Express } from "express";
import { pilotBoundary, pilotWriteGate } from "./lib/pilot-boundary";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { sessionContext as clerkContext } from "./middlewares/local-auth";
import { logger } from "./lib/logger";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { loadConnectedConfig, connectedBoundary } from "./lib/connected-staging";
import { connectedWorkspaceRouter } from "./routes/connected-workspace";
import { requireAuth } from "./middlewares/local-auth";
import { repPreviewContext } from "./middlewares/rep-preview";

export const connectedConfig = process.env.PULSIA_CONNECTED_CONFIG ? loadConnectedConfig() : null;

const app: Express = express();
app.use(pilotBoundary);
if (connectedConfig) app.use(connectedBoundary(connectedConfig));
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0].replace(/(\/(?:api\/auth\/)?invite\/)[^/]+/, "$1[redacted]"),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors({ origin: process.env.PULSIA_GEORGIA_PILOT === "true" ? process.env.PULSIA_PILOT_ORIGIN ?? false : connectedConfig ? connectedConfig.fieldOrigin : true, credentials: true }));
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true }));

// Local auth: parse the session cookie on every /api request, populate
// req.userId/role/repName. Does NOT reject unauthenticated requests;
// per-route requireAuth middleware does that.
app.use("/api", clerkContext);
// Separate namespace: retain the manager cookie; authorize every rep read.
app.use("/api/rep-preview/:repUserId", requireAuth, repPreviewContext, router, (_req, res) => {
  res.status(404).json({ error: "Rep preview endpoint not found" });
});
app.use(pilotWriteGate);
if (connectedConfig) app.use("/api", connectedWorkspaceRouter(connectedConfig));

app.post("/api/client-errors", (req, res): void => {
  const body = req.body as Record<string, unknown>;
  logger.error({
    clientError: {
      kind: typeof body.kind === "string" ? body.kind.slice(0, 80) : "unknown",
      message: typeof body.message === "string" ? body.message.slice(0, 2000) : "Unknown client error",
      stack: typeof body.stack === "string" ? body.stack.slice(0, 4000) : undefined,
      href: typeof body.href === "string" ? body.href.slice(0, 500) : undefined,
      userAgent: typeof body.userAgent === "string" ? body.userAgent.slice(0, 500) : undefined,
    },
  }, "Route Blitzer client error");
  res.status(204).end();
});

app.use("/api", router);

// Service-worker kill switch (S67): legacy PWA workers precache the app and
// keep long-lived tabs on stale bundles. Serve the self-destructing worker
// for every SW-related path BEFORE static, with hard no-store headers, so
// every browser picks it up within its update check and cleans itself.
const killSwitchSw = path.resolve(__dirname, "../../sales-outreach/public/sw.js");
app.get(["/sw.js", "/registerSW.js", "/service-worker.js"], (_req, res): void => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Cloudflare-CDN-Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/javascript; charset=UTF-8");
  res.sendFile(killSwitchSw);
});

// Serve frontend static files in production
const publicDir = path.resolve(__dirname, "../../sales-outreach/dist/public");
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir, {
    setHeaders(res, filePath) {
      const fileName = path.basename(filePath);
      if (["sw.js", "registerSW.js", "index.html", "manifest.webmanifest"].includes(fileName)) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.setHeader("CDN-Cache-Control", "no-store");
        res.setHeader("Cloudflare-CDN-Cache-Control", "no-store");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
      }
    },
  }));
  // SPA fallback: non-API GET routes serve index.html
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api/")) {
      res.sendFile(path.join(publicDir, "index.html"));
      return;
    }
    next();
  });
}

export default app;