#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
APP="/opt/atyro-presence"
USER="atyro"
[[ -d "$APP/.git" ]] || { echo "ATYRO PRESENCE not installed."; exit 1; }
cd "$APP"
bash scripts/backup.sh
git fetch --prune origin
git pull --ff-only origin main
chown -R "$USER:$USER" "$APP"
runuser -u "$USER" -- env HOME="/home/$USER" npm install
runuser -u "$USER" -- env HOME="/home/$USER" npm run lint
runuser -u "$USER" -- env HOME="/home/$USER" npm test
runuser -u "$USER" -- env HOME="/home/$USER" npm run build
runuser -u "$USER" -- env HOME="/home/$USER" PM2_HOME="/home/$USER/.pm2" pm2 restart atyro-presence --update-env
curl --connect-timeout 3 --max-time 8 --fail http://127.0.0.1:3000/api/v1/health
echo "ATYRO PRESENCE updated successfully."
