#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
pm2 delete atyro-presence 2>/dev/null || true
pm2 save 2>/dev/null || true
rm -rf /opt/atyro-presence
if [[ "$#" -gt 0 && "$1" == "--purge" ]]; then
 rm -rf /var/lib/atyro-presence /var/backups/atyro-presence
 echo "Application, database and backups removed."
else
 echo "Application source removed. Database and backups preserved; pass --purge to delete them."
fi
