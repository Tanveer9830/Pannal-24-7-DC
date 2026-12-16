#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
APP="/opt/atyro-presence"
[[ -d "$APP/.git" ]] || { echo "ATYRO PRESENCE not installed."; exit 1; }
cd "$APP"
bash scripts/backup.sh
git fetch origin
git pull --ff-only origin main
npm install
npm run build
pm2 restart atyro-presence --update-env
curl -fsS http://127.0.0.1:3000/api/v1/health
