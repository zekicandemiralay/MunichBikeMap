#!/usr/bin/env python3
"""
fetch-munich-data.py — Munich Bike Map OSM Data Fetcher
Tries multiple Overpass mirrors. Skips datasets already downloaded.
Uses fast bbox queries as fallback when area lookups timeout.
"""

import json, sys, time, urllib.request, urllib.parse, urllib.error, os
from datetime import datetime, timezone

OUTPUT_DIR = "/data"

MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.openstreetmap.ru/cgi/interpreter",
]

# Munich bounding box (south, west, north, east)
MUNICH_BBOX = "48.0616,11.3604,48.2482,11.7228"

QUERIES = {
    "bike_paths": {
        "area": f"""
[out:json][timeout:90];
area["admin_level"="6"]["name"="München"]->.munich;
(
  way["highway"="cycleway"](area.munich);
  way["bicycle_road"="yes"](area.munich);
  way["cycleway"~"lane|track"](area.munich);
  way["cycleway:right"~"lane|track"](area.munich);
  way["cycleway:left"~"lane|track"](area.munich);
  way["cycleway:both"~"lane|track"](area.munich);
  way["highway"~"path|footway"]["bicycle"~"yes|designated"](area.munich);
);
out geom;
""",
        "bbox": f"""
[out:json][timeout:60][bbox:{MUNICH_BBOX}];
(
  way["highway"="cycleway"];
  way["bicycle_road"="yes"];
  way["cycleway"~"lane|track"];
  way["cycleway:right"~"lane|track"];
  way["cycleway:left"~"lane|track"];
  way["cycleway:both"~"lane|track"];
  way["highway"~"path|footway"]["bicycle"~"yes|designated"];
);
out geom;
""",
    },
    "traffic_lights": {
        "area": f"""
[out:json][timeout:60];
area["admin_level"="6"]["name"="München"]->.munich;
node["highway"="traffic_signals"](area.munich);
out geom;
""",
        "bbox": f"""
[out:json][timeout:30][bbox:{MUNICH_BBOX}];
node["highway"="traffic_signals"];
out geom;
""",
    },
}


def try_query(mirror, query):
    data = urllib.parse.urlencode({"data": query}).encode()
    req  = urllib.request.Request(
        mirror, data=data,
        headers={"Content-Type": "application/x-www-form-urlencoded"}
    )
    with urllib.request.urlopen(req, timeout=90) as resp:
        raw = resp.read().decode("utf-8")
    return json.loads(raw).get("elements", [])


def fetch(name, queries):
    out_path = f"{OUTPUT_DIR}/{name}.json"

    # Skip if already downloaded
    if os.path.exists(out_path):
        with open(out_path) as f:
            existing = json.load(f)
        count = existing.get("count", 0)
        print(f"[{name}] Already exists ({count} elements) — skipping.")
        return

    print(f"\n[{name}] Fetching...")

    # Try area query first, then bbox fallback
    for qtype, query in [("area", queries["area"]), ("bbox fallback", queries["bbox"])]:
        print(f"  Query type: {qtype}")
        for mirror in MIRRORS:
            print(f"  → {mirror.split('/')[2]}", end=" ", flush=True)
            try:
                elements = try_query(mirror, query)
                print(f"✓ {len(elements)} elements")
                save(name, elements)
                return
            except Exception as e:
                code = f" ({e.code})" if hasattr(e, "code") else ""
                print(f"✗{code}")
                time.sleep(2)
        print(f"  All mirrors failed for {qtype}, trying next query type...")
        time.sleep(5)

    print(f"\n[{name}] All options failed.")
    print("Wait a few minutes and try again, or check https://overpass-api.de/api/status")
    sys.exit(1)


def save(name, elements):
    out  = {
        "generated": datetime.now(timezone.utc).isoformat(),
        "count":     len(elements),
        "elements":  elements,
    }
    path = f"{OUTPUT_DIR}/{name}.json"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"  Saved → {path}  ({len(json.dumps(out).encode()) // 1024} KB)")


def main():
    print("=" * 55)
    print("  Munich Bike Map — OSM Data Fetcher")
    print(f"  {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}")
    print("=" * 55)

    for name, queries in QUERIES.items():
        fetch(name, queries)

    print("\n✅  Done! Refresh the browser to load new data.")


if __name__ == "__main__":
    main()
