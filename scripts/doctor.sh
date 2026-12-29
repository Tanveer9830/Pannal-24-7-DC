#!/usr/bin/env bash
set -Eeuo pipefail
APP="/opt/atyro-presence"
ENV_FILE="$APP/.env"
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo for complete diagnostics."; exit 1; }
echo "ATYRO PRESENCE · SERVER DIAGNOSTICS"
echo "-----------------------------------"
printf "OS: "; . /etc/os-release; echo "$PRETTY_NAME"
printf "Architecture: "; dpkg --print-architecture
printf "Node: "; node --version 2>/dev/null || echo "missing"
printf "npm: "; npm --version 2>/dev/null || echo "missing"
printf "PM2: "; pm2 --version 2>/dev/null || echo "missing"
echo
echo "Service status:"
if command -v runuser >/dev/null && id atyro >/dev/null 2>&1; then
  runuser -u atyro -- env HOME=/home/atyro PM2_HOME=/home/atyro/.pm2 pm2 status || true
else
  pm2 status || true
fi
echo
echo "HTTP health:"
curl --connect-timeout 3 --max-time 8 -fsS http://127.0.0.1:3000/api/v1/health || echo "Health endpoint unavailable."
echo
if [[ -f "$ENV_FILE" ]]; then
  echo ".env exists."
  perms="$(stat -c '%a %U:%G' "$ENV_FILE")"
  echo ".env permissions: $perms"
  [[ "$(stat -c '%a' "$ENV_FILE")" == "600" ]] || echo "WARNING: .env should have mode 600."
else
  echo "WARNING: .env missing."
fi
echo
echo "Network/DNS checks:"
for host in github.com raw.githubusercontent.com registry.npmjs.org; do
  if getent ahosts "$host" >/dev/null 2>&1; then echo "$host: DNS OK"; else echo "$host: DNS FAILED"; fi
done
echo
echo "SQLite data:"
if [[ -f /var/lib/atyro-presence/atyro-presence.db ]]; then
  stat -c 'Database size: %s bytes; owner: %U:%G; mode: %a' /var/lib/atyro-presence/atyro-presence.db
else
  echo "Database file not found."
fi
