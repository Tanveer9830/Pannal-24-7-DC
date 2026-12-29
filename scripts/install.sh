#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/atyro-presence"
DATA_DIR="/var/lib/atyro-presence"
BACKUP_DIR="/var/backups/atyro-presence"
REPO="https://github.com/Tanveer9830/Pannal-24-7-DC.git"
APP_USER="atyro"
LOG_FILE="/var/log/atyro-presence-install.log"
install -m 0600 /dev/null "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1

fail(){ echo "[ATYRO] ERROR: $*" >&2; exit 1; }
info(){ echo "[ATYRO] $*"; }
retry(){
  local max_attempts="$1"; shift
  local attempt
  for ((attempt=1; attempt<=max_attempts; attempt++)); do
    if "$@"; then return 0; fi
    if (( attempt < max_attempts )); then
      info "Operation failed; retrying ($attempt/$max_attempts)..."
      sleep $((attempt * 3))
    fi
  done
  return 1
}
install_dependencies(){
  apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 update &&
  apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 install -y ca-certificates curl git build-essential python3 pkg-config libsqlite3-dev openssl
}

[[ "$EUID" -eq 0 ]] || fail "Run with sudo."
command -v apt-get >/dev/null || fail "Ubuntu 24.04 LTS or 26.04 LTS is required."
. /etc/os-release
[[ "$ID" == "ubuntu" && ( "$VERSION_ID" == "24.04" || "$VERSION_ID" == "26.04" ) ]] || fail "Unsupported OS: $PRETTY_NAME. Supported releases: Ubuntu 24.04 LTS and 26.04 LTS."

ARCH="$(dpkg --print-architecture)"
[[ "$ARCH" == amd64 || "$ARCH" == arm64 ]] || fail "Unsupported architecture: $ARCH"
FREE_KB="$(df -Pk /opt | awk 'NR==2 {print $4}')"
[[ "$FREE_KB" -gt 2500000 ]] || fail "At least 2.5 GB free disk space is recommended."

export DEBIAN_FRONTEND=noninteractive
info "Installing operating-system dependencies (APT retries enabled)..."
retry 4 install_dependencies || fail "APT could not complete after retries. Check VPS DNS, repository mirrors and disk space, then rerun."

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [[ "$NODE_MAJOR" != "24" && "$NODE_MAJOR" != "26" ]]; then
  info "Installing supported Node.js 26..."
  NODE_SETUP_TMP="$(mktemp /tmp/atyro-node-setup.XXXXXX.sh)"
  if ! retry 4 curl --fail --location --show-error --progress-bar \
    --connect-timeout 20 --max-time 300 --speed-limit 1024 --speed-time 45 \
    --retry 5 --retry-all-errors --retry-delay 3 --retry-max-time 900 \
    https://deb.nodesource.com/setup_26.x -o "$NODE_SETUP_TMP"; then
    rm -f "$NODE_SETUP_TMP"
    fail "Could not download the NodeSource setup script after retries. Check VPS DNS/network access and try again."
  fi
  bash -n "$NODE_SETUP_TMP"
  bash "$NODE_SETUP_TMP"
  rm -f "$NODE_SETUP_TMP"
  apt-get install -y nodejs
fi

if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "/home/$APP_USER" --shell /usr/sbin/nologin "$APP_USER"
fi
mkdir -p "$DATA_DIR" "$BACKUP_DIR"
chmod 750 "$DATA_DIR" "$BACKUP_DIR"

if [[ -d "$APP_DIR/.git" ]]; then
  info "Existing checkout found. Updating application files and preserving data."
  retry 4 git -C "$APP_DIR" -c http.lowSpeedLimit=1024 -c http.lowSpeedTime=45 fetch --prune origin || fail "GitHub fetch did not complete after retries. Check network access and rerun the installer."
  git -C "$APP_DIR" reset --keep origin/main
elif [[ -e "$APP_DIR" ]]; then
  fail "$APP_DIR exists but is not a Git checkout. Move it aside before installing."
else
  info "Cloning ATYRO PRESENCE..."
  clone_app(){
    rm -rf "$APP_DIR"
    git -c http.lowSpeedLimit=1024 -c http.lowSpeedTime=45 clone --depth=1 "$REPO" "$APP_DIR"
  }
  retry 4 clone_app || { rm -rf "$APP_DIR"; fail "GitHub clone did not complete after retries. Check network access and rerun the installer."; }
fi

if [[ ! -f "$APP_DIR/.env" ]]; then
  read -r -p "Public application URL (Enter for local-only first setup): " PUBLIC_URL
  PUBLIC_URL="${PUBLIC_URL:-http://localhost:3000}"
  PUBLIC_URL="${PUBLIC_URL%/}"
  [[ "$PUBLIC_URL" == https://* || "$PUBLIC_URL" == http://localhost* ]] || fail "Use an HTTPS public URL or localhost."

  read -r -p "Your Discord user ID (recommended; Enter to claim on first login): " OWNER_ID
  [[ -z "$OWNER_ID" || "$OWNER_ID" =~ ^[0-9]{17,22}$ ]] || fail "Discord user ID must contain 17-22 digits."
  if [[ "$PUBLIC_URL" == https://* && -z "$OWNER_ID" ]]; then fail "For a public HTTPS deployment, the owner Discord ID is required to prevent account takeover. Enable Developer Mode in Discord, copy your User ID, and rerun the installer."; fi

  read -r -p "Discord OAuth Client ID (Enter to configure later): " CLIENT_ID
  CLIENT_SECRET=""
  if [[ -n "$CLIENT_ID" ]]; then
    read -r -s -p "Discord OAuth Client Secret: " CLIENT_SECRET
    echo
  fi

  cat > "$APP_DIR/.env" <<EOF
NODE_ENV=production
PORT=3000
APP_URL=$PUBLIC_URL
DISCORD_CLIENT_ID=$CLIENT_ID
DISCORD_CLIENT_SECRET=$CLIENT_SECRET
DISCORD_OWNER_ID=$OWNER_ID
DISCORD_REDIRECT_URI=$PUBLIC_URL/api/v1/auth/discord/callback
SESSION_SECRET=$(openssl rand -hex 48)
ENCRYPTION_KEY=$(openssl rand -hex 32)
DATABASE_URL=file:$DATA_DIR/atyro-presence.db
BACKUP_DIR=$BACKUP_DIR
EOF
else
  info "Existing .env preserved. No credentials or keys will be overwritten."
fi

chown -R "$APP_USER:$APP_USER" "$APP_DIR" "$DATA_DIR" "$BACKUP_DIR"
chmod 600 "$APP_DIR/.env"

cd "$APP_DIR"
info "Installing dependencies as the unprivileged $APP_USER account..."
install_npm_dependencies(){
  runuser -u "$APP_USER" -- env HOME="/home/$APP_USER" npm install --no-audit --no-fund --foreground-scripts --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 --fetch-timeout=300000
}
retry 3 install_npm_dependencies || fail "NPM dependency installation failed after retries. Check network access and run: sudo -u $APP_USER npm cache verify"

info "Running TypeScript checks, tests and production builds..."
runuser -u "$APP_USER" -- env HOME="/home/$APP_USER" npm run lint
runuser -u "$APP_USER" -- env HOME="/home/$APP_USER" npm test
runuser -u "$APP_USER" -- env HOME="/home/$APP_USER" npm run build

info "Creating the initial master administrator if one does not exist..."
runuser -u "$APP_USER" -- env HOME="/home/$APP_USER" npm run admin:ensure --workspace backend

info "Installing PM2 process manager..."
retry 3 npm install --global --no-audit --no-fund pm2 || fail "PM2 installation failed after retries."

# Remove an old root-owned process from installations made by earlier versions.
pm2 delete atyro-presence >/dev/null 2>&1 || true
pm2 startup systemd -u "$APP_USER" --hp "/home/$APP_USER" >/dev/null
runuser -u "$APP_USER" -- env HOME="/home/$APP_USER" PM2_HOME="/home/$APP_USER/.pm2" pm2 startOrRestart "$APP_DIR/ecosystem.config.cjs" --update-env
runuser -u "$APP_USER" -- env HOME="/home/$APP_USER" PM2_HOME="/home/$APP_USER/.pm2" pm2 save

healthy=0
for attempt in $(seq 1 30); do
  if curl --connect-timeout 2 --max-time 4 --fail --silent http://127.0.0.1:3000/api/v1/health >/dev/null; then
    healthy=1
    break
  fi
  sleep 2
done
[[ "$healthy" == "1" ]] || fail "Health check failed. Run: sudo bash $APP_DIR/scripts/doctor.sh"

echo
echo "============================================"
echo " ATYRO PRESENCE installed successfully"
echo " MADE BY TANVEER"
echo "============================================"
echo "Local-only URL: http://localhost:3000"
echo "Service user: $APP_USER (not root)"
echo "Health: http://127.0.0.1:3000/api/v1/health"
echo "Diagnostics: sudo bash $APP_DIR/scripts/doctor.sh"
echo "Cloudflare Quick Tunnel: sudo bash $APP_DIR/scripts/tunnel.sh cloudflare"
echo "Pinggy Tunnel:          sudo bash $APP_DIR/scripts/tunnel.sh pinggy"
echo "Persistent Cloudflare:  sudo bash $APP_DIR/scripts/cloudflare-service.sh"
echo "After obtaining HTTPS, set it with scripts/set-public-url.sh and register the Discord callback."
echo "Update later with: sudo bash $APP_DIR/scripts/update.sh"
