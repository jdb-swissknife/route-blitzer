import app from "./app";
import { logger } from "./lib/logger";
import { backfillRouteEricaCampaignFoundation } from "./lib/blitz-campaigns";
import { backfillRouteEricaTeam } from "./lib/team-memberships";

const rawPort = process.env["PORT"];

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
  try {
    const result = await backfillRouteEricaTeam();
    logger.info(result, "Route Erica canonical team backfill complete");
    const campaignResult = await backfillRouteEricaCampaignFoundation();
    logger.info(campaignResult, "Route Erica campaign product backfill complete");
  } catch (err) {
    // Backfills are additive rollout work and must not take the existing
    // field app offline when production is still on the legacy schema.
    // The error remains visible for the migration/release follow-up.
    logger.warn({ err }, "Route Erica canonical team backfill skipped; API will start on the legacy schema");
  }

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }
    logger.info({ port }, "Route Blitzer API listening");
  });
}

void start();
