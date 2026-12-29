#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
APP="/opt/atyro-presence"
[[ -d "$APP" ]] || { echo "ATYRO PRESENCE is not installed."; exit 1; }
id atyro >/dev/null 2>&1 || { echo "Service account atyro is missing."; exit 1; }
cd "$APP"
install -d -o atyro -g atyro -m 0750 /var/backups/atyro-presence
runuser -u atyro -- env HOME=/home/atyro npm run backup --workspace backend
