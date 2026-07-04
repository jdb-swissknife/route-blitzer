import { seedNeighborhoods } from "./seed";
import { seedSubdivisionNeighborhoods } from "./seed-subdivisions";

const log = (msg: string) => process.stdout.write(msg + "\n");

seedSubdivisionNeighborhoods(log)
  .then((usedSubdivisionSeed) => {
    if (usedSubdivisionSeed) {
      return;
    }
    log("No subdivision pilot files found. Falling back to ACS tract seed.");
    return seedNeighborhoods(log);
  })
  .then(() => process.exit(0))
  .catch((err) => {
    process.stderr.write(String(err) + "\n");
    process.exit(1);
  });
