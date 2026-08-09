#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="${PROJECT_DIR}/dist"

mkdir -p "${DIST_DIR}"
( cd "${PROJECT_DIR}" && gnome-extensions pack --force --out-dir "${DIST_DIR}" )
