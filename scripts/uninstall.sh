#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
systemctl disable --now pm2-atyro 2>/dev/null || true
runuser -u atyro -- env HOME=/home/atyro PM2_HOME=/home/atyro/.pm2 pm2 delete atyro-presence 2>/dev/null || true
rm -f /etc/systemd/system/pm2-atyro.service
systemctl daemon-reload
rm -rf /opt/atyro-presence
if [[ "${1:-}" == "--purge" ]]; then
  rm -rf /var/lib/atyro-presence /var/backups/atyro-presence
  userdel --remove atyro 2>/dev/null || true
  echo "Application, database and backups removed."
else
  echo "Application removed. Database/backups and service account preserved."
  echo "Use --purge to permanently delete database, backups and service account."
fi
