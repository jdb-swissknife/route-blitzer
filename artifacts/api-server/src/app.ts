import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { sessionContext as clerkContext } from "./middlewares/local-auth";
import { logger } from "./lib/logger";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const app: Express = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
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
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true }));

// Local auth: parse the session cookie on every /api request, populate
// req.userId/role/repName. Does NOT reject unauthenticated requests;
// per-route requireAuth middleware does that.
app.use("/api", clerkContext);

app.use("/api", router);

// Serve frontend static files in production
const publicDir = path.resolve(__dirname, "../../sales-outreach/dist/public");
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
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