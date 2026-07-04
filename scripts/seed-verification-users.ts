/**
 * RB-AUTH-7 verification: seed test manager + rep with known passwords.
 * Run: cd /root/projects/route-blitzer && pnpm tsx scripts/seed-verification-users.ts
 */
import { db, usersTable } from '../lib/db/src/index.js';
import { hashPassword } from '../artifacts/api-server/src/lib/password.js';
import { eq, and, isNull } from 'drizzle-orm';

const MANAGER_PW = 'ManagerPass123';
const REP_PW = 'RepPass1234';

async function seed() {
  // Manager
  const [m] = await db.insert(usersTable).values({
    username: 'Verify Manager',
    firstName: 'Verify',
    lastName: 'Manager',
    role: 'manager',
    passwordHash: hashPassword(MANAGER_PW),
    mustReset: false,
  }).returning().onConflictDoNothing();
  const managerId = m?.id;

  // Rep
  const [r] = await db.insert(usersTable).values({
    username: 'Verify Rep',
    firstName: 'Verify',
    lastName: 'Rep',
    role: 'rep',
    passwordHash: hashPassword(REP_PW),
    mustReset: false,
  }).returning().onConflictDoNothing();
  const repId = r?.id;

  console.log(`MANAGER_ID=${managerId} MANAGER_PW=${MANAGER_PW}`);
  console.log(`REP_ID=${repId} REP_PW=${REP_PW}`);
}

seed().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
