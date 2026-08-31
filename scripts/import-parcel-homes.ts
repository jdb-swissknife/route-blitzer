import fs from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

interface ParcelRecord {
  zip: string;
  parcelId: string;
  siteAddress: string;
  ownerName: string | null;
  subdivisionName: string;
  latitude: number;
  longitude: number;
}

interface ParcelFile {
  parcels: ParcelRecord[];
}

function normalizeAddress(address: string): string {
  return address
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ");
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const zip = arg("--zip") ?? "30087";
  const apply = process.argv.includes("--apply");
  const filePath = path.resolve(`data/parcel-subdivision-pilot/dekalb-${zip}.parcels.json`);
  const source = JSON.parse(await fs.readFile(filePath, "utf8")) as ParcelFile;
  const parcels = source.parcels
    .filter((parcel) => parcel.zip === zip && parcel.subdivisionName && parcel.siteAddress)
    .map((parcel) => ({
      zip: parcel.zip,
      subdivision_name: parcel.subdivisionName,
      site_address: parcel.siteAddress,
      normalized_address: normalizeAddress(parcel.siteAddress),
      parcel_id: parcel.parcelId,
      owner_name: parcel.ownerName ?? "",
      latitude: parcel.latitude,
      longitude: parcel.longitude,
    }));

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres:///route_blitzer?host=/var/run/postgresql",
  });

  try {
    const matched = await pool.query<{ neighborhood_count: string; parcel_count: string }>(
      `
        SELECT count(DISTINCT n.id)::text AS neighborhood_count,
               count(*)::text AS parcel_count
        FROM neighborhoods n
        JOIN jsonb_to_recordset($1::jsonb) AS p(
          zip text,
          subdivision_name text,
          site_address text,
          normalized_address text,
          parcel_id text,
          owner_name text,
          latitude double precision,
          longitude double precision
        ) ON p.zip = n.zip AND p.subdivision_name = n.name
      `,
      [JSON.stringify(parcels)],
    );

    const matchedNeighborhoods = Number(matched.rows[0]?.neighborhood_count ?? 0);
    const matchedParcels = Number(matched.rows[0]?.parcel_count ?? 0);
    console.log(`Source: ${filePath}`);
    console.log(`Verified parcels: ${parcels.length}`);
    console.log(`Matching neighborhoods: ${matchedNeighborhoods}`);
    console.log(`Matching parcel homes: ${matchedParcels}`);

    if (!apply) {
      console.log("Dry run only. Re-run with --apply to insert missing homes.");
      return;
    }

    const inserted = await pool.query<{ id: number }>(
      `
        INSERT INTO homes (
          neighborhood_id,
          parcel_id,
          external_home_key,
          display_address,
          normalized_address,
          latitude,
          longitude,
          owner_name
        )
        SELECT
          n.id,
          p.parcel_id,
          p.parcel_id,
          p.site_address,
          p.normalized_address,
          p.latitude,
          p.longitude,
          NULLIF(p.owner_name, '')
        FROM jsonb_to_recordset($1::jsonb) AS p(
          zip text,
          subdivision_name text,
          site_address text,
          normalized_address text,
          parcel_id text,
          owner_name text,
          latitude double precision,
          longitude double precision
        )
        JOIN neighborhoods n ON n.zip = p.zip AND n.name = p.subdivision_name
        ON CONFLICT (neighborhood_id, normalized_address) DO NOTHING
        RETURNING id
      `,
      [JSON.stringify(parcels)],
    );

    console.log(`Inserted missing homes: ${inserted.rowCount ?? 0}`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
