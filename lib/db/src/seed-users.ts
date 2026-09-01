/**
 * Seed script: ensure the first manager (John Bird) exists with an active invite.
 *
 * Idempotent — safe to re-run. Prints invite URL + short code to stdout on success.
 *
 * Usage:
 *   cd lib/db
 *   DATABASE_URL="postgres:///route_blitzer?host=/var/run/postgresql" pnpm run seed:users
 *
 * Note: the pg Pool driver requires an explicit username in the connection string.
 * If DATABASE_URL omits it (e.g. "postgres:///route_blitzer?host=..."), the script
 * prepends "root@localhost" to make it compatible.
 */
import { eq } from "drizzle-orm";
import { usersTable, invitesTable } from "./index.js";
import { generateShortCode, generateToken } from "./password.js";

// ---------------------------------------------------------------------------
// DB bootstrap — use pg Pool directly so we control the connection string
// ---------------------------------------------------------------------------
import pg from "pg";
const { Pool } = pg;

function makePool(): pg.Pool {
  let url = process.env.DATABASE_URL ?? "";
  // pg Pool needs an explicit user; psql-style "host=" paths omit it
  if (!url.includes("@") && !url.includes("user=")) {
    url = url.replace("postgres:///", "postgres://root@localhost/");
  }
  return new Pool({ connectionString: url });
}

async function getDb() {
  // Dynamic import of drizzle to avoid top-level db init before Pool is ready
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return drizzle(makePool(), { schema: { usersTable, invitesTable } });
}

// ---------------------------------------------------------------------------
// Seed logic
// ---------------------------------------------------------------------------
const INVITE_URL_BASE = "https://route-blitzer.trustmvs.com/invite";

async function ensureFirstManager(): Promise<void> {
  const database = await getDb();

  // Idempotency: skip if an active manager already exists
  let managerRows: Array<{
    id: number;
    username: string;
    role: string;
    deactivatedAt: Date | null;
  }> = [];
  try {
    managerRows = await database
      .select({
        id: usersTable.id,
        username: usersTable.username,
        role: usersTable.role,
        deactivatedAt: usersTable.deactivatedAt,
      })
      .from(usersTable)
      .where(eq(usersTable.role, "manager"))
      .execute();
  } catch (err) {
    process.stderr.write(`[warn] manager query failed: ${err}\n`);
  }

  const activeManager = managerRows.find((u) => !u.deactivatedAt);

  if (activeManager) {
    process.stdout.write(
      `Manager already exists: ${activeManager.username} (id=${activeManager.id})\n`,
    );
    // Check for any open invite
    try {
      const openInvites = await database
        .select()
        .from(invitesTable)
        .execute();
      const unredeemed = openInvites.filter((i) => !i.redeemedAt);
      if (unredeemed.length > 0) {
        const inv = unredeemed[0];
        process.stdout.write(
          `Active invite exists: ${INVITE_URL_BASE}/${inv.token}\n` +
          `Short code: ${inv.shortCode}\n` +
          `Expires: ${inv.expiresAt.toISOString()}\n`,
        );
      }
    } catch {
      // ignore invite lookup errors
    }
    return;
  }

  // Create manager user (no password yet — must reset on first login)
  let newUserId: number;
  try {
    const [created] = await database
      .insert(usersTable)
      .values({
        username: "John Bird",
        firstName: "John",
        lastName: "Bird",
        role: "manager",
        passwordHash: null,
        mustReset: true,
      })
      .returning({ id: usersTable.id })
      .execute();
    newUserId = created.id;
  } catch (err) {
    process.stderr.write(`Failed to create manager user: ${err}\n`);
    process.exit(1);
  }

  // Create invite token
  const token = generateToken();
  const shortCode = generateShortCode();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days from now

  try {
    await database
      .insert(invitesTable)
      .values({
        token,
        shortCode,
        firstName: "John",
        lastName: "Bird",
        role: "manager",
        createdBy: newUserId,
        expiresAt,
      })
      .execute();
  } catch (err) {
    process.stderr.write(`Failed to create invite: ${err}\n`);
    process.exit(1);
  }

  process.stdout.write("First manager invite created.\n");
  process.stdout.write(`Username: John Bird\n`);
  process.stdout.write(`Redeem at: ${INVITE_URL_BASE}/${token}\n`);
  process.stdout.write(`Short code (verbal): ${shortCode}\n`);
  process.stdout.write(`Expires: ${expiresAt.toISOString()}\n`);

  // Pool cleanup on exit (process.exit closes everything anyway)
  await (await getDb()).$client.end().catch(() => {/* ignore */});
}

ensureFirstManager()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
