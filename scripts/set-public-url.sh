#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
if [[ "$#" -ne 1 || "$1" != https://* ]]; then echo "Usage: sudo bash scripts/set-public-url.sh https://YOUR-TUNNEL-HOST"; exit 2; fi
ENV_FILE="/opt/atyro-presence/.env"
[[ -f "$ENV_FILE" ]] || { echo ".env not found."; exit 1; }
if ! grep -Eq "^DISCORD_OWNER_ID=[0-9]{17,22}$" "$ENV_FILE"; then
  echo "Set DISCORD_OWNER_ID to your Discord account ID in $ENV_FILE before exposing the dashboard."
  exit 1
fi
python3 - "$ENV_FILE" "$1" <<'PY'
import sys
filename, public_url = sys.argv[1], sys.argv[2].rstrip("/")
updates = {"APP_URL": public_url, "DISCORD_REDIRECT_URI": public_url + "/api/v1/auth/discord/callback"}
with open(filename, encoding="utf-8") as handle:
    lines = handle.read().splitlines()
result, found = [], set()
for line in lines:
    key = line.split("=", 1)[0] if "=" in line else ""
    if key in updates:
        result.append(key + "=" + updates[key])
        found.add(key)
    else:
        result.append(line)
for key, value in updates.items():
    if key not in found:
        result.append(key + "=" + value)
with open(filename, "w", encoding="utf-8") as handle:
    handle.write("\n".join(result) + "\n")
PY
chmod 600 "$ENV_FILE"
echo "Register this exact URI in Discord Developer Portal -> OAuth2 -> Redirects:"
echo "$1/api/v1/auth/discord/callback"
echo "Then run: sudo pm2 restart atyro-presence --update-env"
