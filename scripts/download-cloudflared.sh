#!/usr/bin/env bash
set -Eeuo pipefail

[[ "$EUID" -eq 0 ]] || { echo "[ATYRO] Run with sudo." >&2; exit 1; }
command -v dpkg >/dev/null 2>&1 || { echo "[ATYRO] dpkg is required to detect the CPU architecture." >&2; exit 1; }
command -v curl >/dev/null 2>&1 || { echo "[ATYRO] curl is required. Install it with: apt-get install curl" >&2; exit 1; }

ARCH="$(dpkg --print-architecture)"
case "$ARCH" in
  amd64) ASSET="cloudflared-linux-amd64" ;;
  arm64) ASSET="cloudflared-linux-arm64" ;;
  *) echo "[ATYRO] Unsupported architecture for Cloudflare Tunnel: $ARCH" >&2; exit 1 ;;
esac

DEST="/usr/local/bin/cloudflared"
URL="https://github.com/cloudflare/cloudflared/releases/latest/download/$ASSET"
install -d -m 0755 "$(dirname "$DEST")"
TMP="$(mktemp "$(dirname "$DEST")/.cloudflared.download.XXXXXX")"
cleanup() { rm -f "$TMP"; }
trap cleanup EXIT

echo "[ATYRO] Downloading Cloudflare Tunnel for $ARCH..."
if ! curl --fail --location --show-error --progress-bar \
  --connect-timeout 20 --max-time 600 \
  --speed-limit 1024 --speed-time 45 \
  --retry 5 --retry-all-errors --retry-delay 3 --retry-max-time 900 \
  --output "$TMP" "$URL"; then
  echo "[ATYRO] Download failed after retries. Check VPS network/DNS/firewall and run this script again." >&2
  exit 1
fi

[[ -s "$TMP" ]] || { echo "[ATYRO] Download returned an empty file; refusing to install it." >&2; exit 1; }
chmod 0755 "$TMP"
if ! "$TMP" --version >/dev/null 2>&1; then
  echo "[ATYRO] Downloaded file failed its cloudflared version check; existing installation was left untouched." >&2
  exit 1
fi

mv -f -- "$TMP" "$DEST"
trap - EXIT
echo "[ATYRO] Cloudflare Tunnel installed and verified: $("$DEST" --version | head -n 1)"
