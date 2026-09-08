import app from "./app";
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
  app.listen(port, host, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }
    logger.info({ host, port }, "Route Blitzer API listening");
  });
}

void start();
