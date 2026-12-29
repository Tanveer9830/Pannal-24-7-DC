#!/usr/bin/env bash
set -Eeuo pipefail
if [[ "$#" -ne 1 ]]; then echo "Usage: sudo bash scripts/tunnel.sh cloudflare|pinggy"; exit 2; fi
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
MODE="$1"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
case "$MODE" in
 cloudflare)
  if ! command -v cloudflared >/dev/null; then
   bash "$SCRIPT_DIR/download-cloudflared.sh"
  fi
  echo "Cloudflare Quick Tunnel starting. Copy the HTTPS trycloudflare.com URL printed below."
  echo "Keep this process running; Ctrl+C stops the tunnel."
  exec cloudflared tunnel --no-autoupdate --url http://127.0.0.1:3000
  ;;
 pinggy)
  command -v ssh >/dev/null || { apt-get update; apt-get install -y openssh-client; }
  echo "Pinggy HTTPS tunnel starting. Copy the HTTPS URL printed by Pinggy."
  echo "Keep this process running; Ctrl+C stops the tunnel."
  exec ssh -p 443 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=accept-new -R0:localhost:3000 -T free.pinggy.io
  ;;
 *) echo "Choose cloudflare or pinggy."; exit 2;;
esac
