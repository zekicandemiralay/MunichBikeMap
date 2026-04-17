#!/usr/bin/env bash
# fetch-data.sh  —  run this to refresh Munich OSM data
#
# Works on Windows (Git Bash / WSL) and Linux/Mac.
# Requires only Docker — no Python needed on host.
#
# Usage:
#   bash scripts/fetch-data.sh
#
# On Windows PowerShell use:
#   docker run --rm -v "${PWD}/app/data:/data" -v "${PWD}/scripts:/scripts" python:3.12-alpine python /scripts/fetch-munich-data.py

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
DATA_DIR="$PROJECT_DIR/app/data"

mkdir -p "$DATA_DIR"

echo "Fetching Munich OSM data..."
echo "Output will be saved to: $DATA_DIR"
echo ""

docker run --rm \
  -v "$DATA_DIR:/data" \
  -v "$SCRIPT_DIR:/scripts" \
  python:3.12-alpine \
  python /scripts/fetch-munich-data.py

echo ""
echo "Refresh your browser to load the new data."
