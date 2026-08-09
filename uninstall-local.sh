#!/usr/bin/env bash
set -euo pipefail

UUID="gnome-wifi-quality@espiambat"
EXTENSION_PATH="${HOME}/.local/share/gnome-shell/extensions/${UUID}"

gnome-extensions disable "${UUID}" >/dev/null 2>&1 || true
rm -rf "${EXTENSION_PATH}"
echo "Removed ${UUID}."
