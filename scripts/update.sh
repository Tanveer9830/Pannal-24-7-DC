#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
APP="/opt/atyro-presence"
USER="atyro"
LOG_FILE="/var/log/atyro-presence-update.log"
install -m 0600 /dev/null "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1
[[ -d "$APP/.git" ]] || { echo "ATYRO PRESENCE not installed."; exit 1; }
cd "$APP"

retry(){
  local max_attempts="$1"; shift
  local attempt
  for ((attempt=1; attempt<=max_attempts; attempt++)); do
    if "$@"; then return 0; fi
    if (( attempt < max_attempts )); then
      echo "[ATYRO] Network operation failed; retrying ($attempt/$max_attempts)..." >&2
      sleep $((attempt * 3))
    fi
  done
  return 1
}

echo "[ATYRO] Creating a verified pre-update backup..."
bash scripts/backup.sh
OLD_COMMIT="$(git rev-parse HEAD)"
UPDATE_COMPLETE=0
rollback(){
  local status=$?
  trap - EXIT
  if [[ "$status" -ne 0 && "$UPDATE_COMPLETE" -eq 0 ]]; then
    echo "[ATYRO] Update failed. Restoring previous application revision..." >&2
    git reset --hard "$OLD_COMMIT" || true
    chown -R "$USER:$USER" "$APP" || true
    runuser -u "$USER" -- env HOME="/home/$USER" npm install --no-audit --no-fund --fetch-retries=3 --fetch-timeout=300000 || true
    runuser -u "$USER" -- env HOME="/home/$USER" npm run build || true
    runuser -u "$USER" -- env HOME="/home/$USER" PM2_HOME="/home/$USER/.pm2" pm2 restart atyro-presence --update-env || true
    echo "[ATYRO] Previous code revision restored. Database backup remains in /var/backups/atyro-presence." >&2
  fi
  exit "$status"
}
trap rollback EXIT

retry 4 git -c http.lowSpeedLimit=1024 -c http.lowSpeedTime=45 fetch --prune origin || { echo "[ATYRO] GitHub fetch failed after retries. Check network/DNS and rerun the update." >&2; exit 1; }
git reset --hard origin/main
chown -R "$USER:$USER" "$APP"
runuser -u "$USER" -- env HOME="/home/$USER" npm install --no-audit --no-fund --foreground-scripts --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 --fetch-timeout=300000
runuser -u "$USER" -- env HOME="/home/$USER" npm run lint
runuser -u "$USER" -- env HOME="/home/$USER" npm test
runuser -u "$USER" -- env HOME="/home/$USER" npm run build
runuser -u "$USER" -- env HOME="/home/$USER" PM2_HOME="/home/$USER/.pm2" pm2 restart atyro-presence --update-env
curl --connect-timeout 3 --max-time 8 --fail http://127.0.0.1:3000/api/v1/health
UPDATE_COMPLETE=1
echo "ATYRO PRESENCE updated successfully."
