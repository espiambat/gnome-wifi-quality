#!/usr/bin/env bash
set -euo pipefail

UUID="gnome-wifi-quality@espiambat"
EXTENSIONS_DIR="${HOME}/.local/share/gnome-shell/extensions"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

mkdir -p "${EXTENSIONS_DIR}"
rm -rf "${EXTENSIONS_DIR:?}/${UUID}"
mkdir -p "${EXTENSIONS_DIR}/${UUID}"
cp "${PROJECT_DIR}"/{metadata.json,extension.js,stylesheet.css} "${EXTENSIONS_DIR}/${UUID}/"

echo "Installed ${UUID}. Log out and back in on Wayland, then enable it with:"
echo "gnome-extensions enable ${UUID}"
