import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { bootstrapGeorgiaOwner } from '../src/lib/georgia-bootstrap';
import { pool } from '@workspace/db';
try {
  const url=new URL(process.env.DATABASE_URL!);
  if(process.env.NODE_ENV!=='test'||url.pathname!=='/pulsia_ga_disposable'||!/^\/tmp\/pulsia-ga-/.test(url.searchParams.get('host')??''))throw new Error('disposable only');
  const owner=await bootstrapGeorgiaOwner('a'.repeat(64));
  fs.writeFileSync(process.env.GEORGIA_EVIDENCE_DIR+'/.browser-access.json',JSON.stringify({username:'John Bird',password:randomBytes(24).toString('base64url'),teamId:owner.teamId,ownerInviteUrl:owner.ownerInvite!.url}),{mode:0o600,flag:'wx'});
  console.log('Disposable browser bootstrap prepared; no secrets printed.');
} finally {await pool.end();}
