import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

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
app.use("/api", router);

// Serve frontend static files in production
import path from "node:path";
import fs from "node:fs";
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
