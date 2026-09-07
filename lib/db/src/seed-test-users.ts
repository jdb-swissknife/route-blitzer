/**
 * Seed test users for RB-AUTH-7 verification.
 * Run: cd /root/projects/route-blitzer/lib/db && pnpm tsx ./src/seed-test-users.ts
 */
import { randomBytes, scryptSync } from "node:crypto";
import { db, usersTable } from './index.js';
import { eq, and, isNull } from 'drizzle-orm';

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

const TEST_PASSWORD='TestPass123!';

async function seed() {
  const existingManager = await db.select().from(usersTable)
    .where(and(eq(usersTable.username, 'Test Manager'), isNull(usersTable.deactivatedAt))).limit(1);
  let managerId: number;
  if (existingManager.length > 0) {
    managerId = existingManager[0].id;
    console.log('Manager already exists, id:', managerId);
  } else {
    const [m] = await db.insert(usersTable).values({
      username: 'Test Manager',
      firstName: 'Test',
      lastName: 'Manager',
      role: 'manager',
      passwordHash: hashPassword(TEST_PASSWORD),
      mustReset: false,
    }).returning();
    managerId = m.id;
    console.log('Created manager, id:', managerId);
  }

  const existingRep = await db.select().from(usersTable)
    .where(and(eq(usersTable.username, 'Test Rep'), isNull(usersTable.deactivatedAt))).limit(1);
  let repId: number;
  if (existingRep.length > 0) {
    repId = existingRep[0].id;
    console.log('Rep already exists, id:', repId);
  } else {
    const [r] = await db.insert(usersTable).values({
      username: 'Test Rep',
      firstName: 'Test',
      lastName: 'Rep',
      role: 'rep',
      passwordHash: hashPassword(TEST_PASSWORD),
      mustReset: false,
    }).returning();
    repId = r.id;
    console.log('Created rep, id:', repId);
  }

  console.log('\nTest credentials:');
  console.log('Manager: username="Test Manager" password=' + TEST_PASSWORD + ' id=' + managerId);
  console.log('Rep:     username="Test Rep"     password=' + TEST_PASSWORD + ' id=' + repId);
}

seed().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
