@echo off
rem Double-clic : console de la base de production (Neon). L'adresse est dans .env.neon (jamais commité).
chcp 65001 >nul
cd /d "%~dp0"
title Majlis - base de production
if not exist .env.neon (
  echo Fichier .env.neon introuvable : copie-y DATABASE_URL="..." depuis Vercel ^> Storage ^> Neon.
  pause
  exit /b 1
)
call npx tsx --env-file=.env.neon --conditions=react-server scripts/db-shell.ts
pause
