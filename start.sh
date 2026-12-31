#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "Starting Retail Management Platform..."
echo "Make sure PostgreSQL is running and .env contains DATABASE_URL."
npm install
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
