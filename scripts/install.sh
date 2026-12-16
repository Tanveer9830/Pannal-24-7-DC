#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="/opt/atyro-presence"
DATA_DIR="/var/lib/atyro-presence"
BACKUP_DIR="/var/backups/atyro-presence"
REPO="https://github.com/Tanveer9830/Pannal-24-7-DC.git"
fail(){ echo "[ATYRO] ERROR: $*" >&2; exit 1; }
[[ "$EUID" -eq 0 ]] || fail "Run with sudo."
command -v apt-get >/dev/null || fail "This script requires Ubuntu."
. /etc/os-release
[[ "$ID" == ubuntu && ( "$VERSION_ID" == "22.04" || "$VERSION_ID" == "24.04" ) ]] || fail "Ubuntu 22.04 or 24.04 required."
ARCH="$(dpkg --print-architecture)"
[[ "$ARCH" == amd64 || "$ARCH" == arm64 ]] || fail "Unsupported architecture: $ARCH"
FREE_KB="$(df -Pk /opt | awk 'NR==2 {print $4}')"
[[ "$FREE_KB" -gt 2500000 ]] || fail "At least 2.5 GB free disk space is recommended."
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git build-essential python3 pkg-config libsqlite3-dev openssl
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(\".\")[0]')" -ne 24 && "$(node -p 'process.versions.node.split(\".\")[0]')" -ne 26 ]]; then
 curl -fsSL https://deb.nodesource.com/setup_26.x -o /tmp/atyro-node-setup.sh
 bash /tmp/atyro-node-setup.sh
 apt-get install -y nodejs
fi
mkdir -p "$DATA_DIR" "$BACKUP_DIR"
chmod 700 "$DATA_DIR" "$BACKUP_DIR"
if [[ -d "$APP_DIR/.git" ]]; then
 echo "[ATYRO] Existing installation found; preserving .env and database."
 git -C "$APP_DIR" fetch origin
 git -C "$APP_DIR" reset --keep origin/main
elif [[ -e "$APP_DIR" ]]; then fail "$APP_DIR exists and is not a Git checkout."
else git clone --depth=1 "$REPO" "$APP_DIR"; fi
cd "$APP_DIR"
if [[ ! -f .env ]]; then
 read -r -p "Public URL (Enter for local-only; configure tunnel later): " PUBLIC_URL
 if [[ -z "$PUBLIC_URL" ]]; then PUBLIC_URL="http://localhost:3000"; fi
 [[ "$PUBLIC_URL" == https://* || "$PUBLIC_URL" == http://localhost* ]] || fail "Use HTTPS or localhost."
 read -r -p "Discord OAuth Client ID (Enter to configure later): " CLIENT_ID
 CLIENT_SECRET=""
 if [[ -n "$CLIENT_ID" ]]; then read -r -s -p "Discord OAuth Client Secret: " CLIENT_SECRET; echo; fi
 cat > .env <<EOF
NODE_ENV=production
PORT=3000
APP_URL=$PUBLIC_URL
DISCORD_CLIENT_ID=$CLIENT_ID
DISCORD_CLIENT_SECRET=$CLIENT_SECRET
DISCORD_REDIRECT_URI=$PUBLIC_URL/api/v1/auth/discord/callback
SESSION_SECRET=$(openssl rand -hex 48)
ENCRYPTION_KEY=$(openssl rand -hex 32)
DATABASE_URL=file:$DATA_DIR/atyro-presence.db
BACKUP_DIR=$BACKUP_DIR
EOF
 chmod 600 .env
else echo "[ATYRO] Existing .env preserved."; fi
npm install
npm run build
if [[ ! -f "$DATA_DIR/admin-created" ]]; then
 npm run admin:create --workspace backend
 touch "$DATA_DIR/admin-created"
 chmod 600 "$DATA_DIR/admin-created"
fi
npm install -g pm2
pm2 startOrRestart ecosystem.config.cjs --update-env
pm2 startup systemd -u root --hp /root >/tmp/atyro-pm2-startup.txt
pm2 save
healthy=0
for attempt in $(seq 1 30); do
 if curl -fsS http://127.0.0.1:3000/api/v1/health >/dev/null; then healthy=1; break; fi
 sleep 2
done
[[ "$healthy" == 1 ]] || fail "Health check failed. Run pm2 logs atyro-presence."
echo
echo "ATYRO PRESENCE installed."
echo "Remote access: sudo bash $APP_DIR/scripts/tunnel.sh cloudflare OR pinggy"
echo "After tunnel starts, see docs/REMOTE_ACCESS.md to set the public URL and Discord callback."
