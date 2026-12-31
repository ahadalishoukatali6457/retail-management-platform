@echo off
cd /d %~dp0
echo Starting Retail Management Platform...
echo Make sure PostgreSQL is running and .env contains DATABASE_URL.
call npm install
call npx prisma generate
call npx prisma migrate deploy
call npm run db:seed
call npm run dev
