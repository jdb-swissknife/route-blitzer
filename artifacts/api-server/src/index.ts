import "./lib/connected-egress";
import app, { connectedConfig } from "./app";
import { verifyConnectedDatabase } from "./lib/connected-staging";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];
const host = process.env["HOST"]?.trim() || "0.0.0.0";

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function start(): Promise<void> {
  if (connectedConfig) await verifyConnectedDatabase(connectedConfig);
  const server = app.listen(port, host, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }
    logger.info({ host, port }, "Route Blitzer API listening");
  });
  if (connectedConfig) {
    const stop = () => { server.close(); setTimeout(() => process.exit(0), 1000).unref(); };
    if (connectedConfig.expiresAt !== null) setTimeout(stop, Math.max(0, Date.parse(connectedConfig.expiresAt)-Date.now()));
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
  }
}

void start().catch(() => { logger.error("Startup verification failed"); process.exit(1); });
