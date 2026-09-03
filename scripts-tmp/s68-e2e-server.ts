// S68 e2e server entry: the production app WITHOUT the boot backfills
// (no team-1 sweep, no campaign foundation — prod already has them and the
// sweep must not run once team #2 exists) and on a scratch port :8098.
import app from "../artifacts/api-server/src/app";

const port = Number(process.env.PORT ?? 8098);
app.listen(port, () => {
  console.log(`S68 e2e API listening on ${port}`);
});
