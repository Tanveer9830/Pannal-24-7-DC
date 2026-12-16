#!/usr/bin/env bash
set -Eeuo pipefail

REPO="Tanveer9830/Pannal-24-7-DC"
INSTALLER_URL="https://raw.githubusercontent.com/${REPO}/main/scripts/install.sh"

if [[ "$EUID" -ne 0 ]]; then
  echo "Run this bootstrap with sudo, for example: curl -fsSL https://raw.githubusercontent.com/${REPO}/main/install.sh | sudo bash" >&2
  exit 1
fi

TMP_INSTALLER="$(mktemp /tmp/atyro-installer.XXXXXX.sh)"
cleanup() { rm -f "$TMP_INSTALLER"; }
trap cleanup EXIT

echo "[ATYRO] Downloading the latest installer from GitHub..."
curl --fail --location --silent --show-error --retry 3 --retry-delay 2 "$INSTALLER_URL" -o "$TMP_INSTALLER"
bash -n "$TMP_INSTALLER"
if [[ -t 1 && -r /dev/tty ]]; then
  bash "$TMP_INSTALLER" "$@" </dev/tty
else
  echo "[ATYRO] An interactive terminal is required. Run this command from an SSH or local terminal session." >&2
  exit 1
fi
