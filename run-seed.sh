#!/bin/bash
cd /root/projects/route-blitzer
DATABASE_URL=$(grep DATABASE_URL .env | cut -d= -f2-)
SESSION_SECRET=$(grep SESSION_SECRET .env | cut -d= -f2-)
export DATABASE_URL SESSION_SECRET
exec node --import tsx/esm ./lib/db/src/seed-test-users.ts
