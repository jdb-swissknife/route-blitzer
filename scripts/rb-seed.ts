// Seed test users for RB-AUTH-5 verification
import { db, usersTable } from '../lib/db/src/index.ts';
import { eq, and, isNull } from 'drizzle-orm';
import { hashPassword } from '../artifacts/api-server/src/lib/password.ts';

const PW = 'TestPass123!';
const h = hashPassword(PW);

async function seed() {
  const em = await db.select().from(usersTable).where(and(eq(usersTable.username, 'Test Manager'), isNull(usersTable.deactivatedAt))).limit(1);
  if (em.length) {
    await db.update(usersTable).set({ passwordHash: h, mustReset: false }).where(eq(usersTable.id, em[0].id));
    console.log('Manager updated. id=' + em[0].id);
  } else {
    const [m] = await db.insert(usersTable).values({ username: 'Test Manager', firstName: 'Test', lastName: 'Manager', role: 'manager', passwordHash: h, mustReset: false }).returning();
    console.log('Manager created. id=' + m.id);
  }
  const er = await db.select().from(usersTable).where(and(eq(usersTable.username, 'Test Rep'), isNull(usersTable.deactivatedAt))).limit(1);
  if (er.length) {
    await db.update(usersTable).set({ passwordHash: h, mustReset: false }).where(eq(usersTable.id, er[0].id));
    console.log('Rep updated. id=' + er[0].id);
  } else {
    const [r] = await db.insert(usersTable).values({ username: 'Test Rep', firstName: 'Test', lastName: 'Rep', role: 'rep', passwordHash: h, mustReset: false }).returning();
    console.log('Rep created. id=' + r.id);
  }
  console.log('Creds: Manager=Test Manager/' + PW + '  Rep=Test Rep/' + PW);
}
seed().then(() => process.exit(0)).catch(e => { console.error(e.message); process.exit(1); });
