import { db, invitesTable } from './index.js';
import { generateShortCode, generateToken } from './password.js';

async function main() {
  const token = generateToken();
  const shortCode = generateShortCode();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await db.insert(invitesTable).values({
    token,
    shortCode,
    firstName: 'John',
    lastName: 'Bird',
    role: 'manager',
    expiresAt,
  });

  console.log(JSON.stringify({ token, shortCode, expiresAt: expiresAt.toISOString() }));
}

main().catch(e => { console.error(e); process.exit(1); });
