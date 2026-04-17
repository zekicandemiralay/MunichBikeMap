#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# download-osm.sh
#
# Downloads the Oberbayern OSM extract from Geofabrik (~220 MB)
# into the graphhopper-osm Docker volume.
#
# Run this ONCE before starting the stack:
#   bash graphhopper/download-osm.sh
#
# The volume persists across restarts so you won't need to
# re-download unless you want a newer OSM snapshot.
# ─────────────────────────────────────────────────────────────────

set -e

OSM_URL="https://download.geofabrik.de/europe/germany/bayern/oberbayern-latest.osm.pbf"
VOLUME_NAME="munich-bike-map_graphhopper-osm"   # docker volume name
FILE="oberbayern-latest.osm.pbf"

echo "📦  Ensuring Docker volume exists..."
docker volume create "$VOLUME_NAME" 2>/dev/null || true

echo "⬇️   Downloading OSM data from Geofabrik..."
echo "    URL: $OSM_URL"
echo "    This is ~220 MB — grab a coffee ☕"
echo ""

docker run --rm \
  -v "${VOLUME_NAME}:/data" \
  alpine/curl \
  -L -o "/data/${FILE}" "$OSM_URL" \
  --progress-bar

echo ""
echo "✅  Done! OSM file saved to volume: ${VOLUME_NAME}/${FILE}"
echo ""
echo "Now start the stack:"
echo "  docker compose up -d"
echo ""
echo "GraphHopper will build its routing graph on first start."
echo "This takes 5–10 minutes. Watch progress with:"
echo "  docker logs -f munich-graphhopper"
