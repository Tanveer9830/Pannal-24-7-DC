#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" -eq 0 ]] || { echo "Run with sudo."; exit 1; }
ARCH="$(dpkg --print-architecture)"
case "$ARCH" in
  amd64) BINARY="cloudflared-linux-amd64";;
  arm64) BINARY="cloudflared-linux-arm64";;
  *) echo "Unsupported architecture: $ARCH"; exit 1;;
esac
if ! command -v cloudflared >/dev/null; then
  apt-get update
  apt-get install -y curl
  curl -fL "https://github.com/cloudflare/cloudflared/releases/latest/download/$BINARY" -o /usr/local/bin/cloudflared
  chmod 755 /usr/local/bin/cloudflared
fi
echo "Create a named Cloudflare Tunnel in Zero Trust and route its hostname to http://localhost:3000 first."
read -r -s -p "Paste the tunnel token (hidden): " TUNNEL_TOKEN
echo
[[ -n "$TUNNEL_TOKEN" ]] || { echo "No tunnel token provided."; exit 1; }
cloudflared service install "$TUNNEL_TOKEN"
unset TUNNEL_TOKEN
systemctl enable --now cloudflared
systemctl --no-pager --full status cloudflared
echo "Named Cloudflare Tunnel service installed. It starts after VPS reboot."
echo "Set the public app URL and Discord OAuth callback using scripts/set-public-url.sh."
