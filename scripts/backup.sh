#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
cd /opt/atyro-presence
runuser -u atyro -- env HOME=/home/atyro npm run backup --workspace backend
