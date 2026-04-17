# 🚲 Munich Bike Map

Interactive bike infrastructure map for Munich using live OpenStreetMap data.
Built to run in Docker — local on Windows first, deployable to a home server later.

## Features

- Live data from **OpenStreetMap via Overpass API** (no API key needed)
- **CyclOSM** base map optimized for cyclists
- Color-coded bike path types:
  - 🟢 Dedicated cycleways (`highway=cycleway`)
  - 🔵 Fahrradstraße / bike roads (`bicycle_road=yes`)
  - 🟡 Cycle lanes on roads (`cycleway=lane/track`)
  - 🟣 Shared paths (foot + bike)
- 🔴 Traffic light nodes
- Layer toggles, click-for-details popups, live stats
- Reload button to refresh from OSM

---

## Quick Start (Windows)

### Prerequisites
- [Docker Desktop for Windows](https://docs.docker.com/desktop/install/windows-install/)
  - Make sure "Use WSL 2 based engine" is enabled (recommended)

### Run locally

```bash
# 1. Clone or unzip this project
cd munich-bike-map

# 2. Start the container
docker compose up -d

# 3. Open in browser
# http://localhost:8080
```

### Stop
```bash
docker compose down
```

### Rebuild after changes
```bash
docker compose down && docker compose up -d
```
> Static files are volume-mounted — for HTML/CSS/JS changes, just **refresh the browser**
> (no rebuild needed).

---

## Project Structure

```
munich-bike-map/
├── docker-compose.yml        # Container definition
├── nginx/
│   └── default.conf          # Nginx config
├── app/                      # Static frontend (served by nginx)
│   ├── index.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── overpass.js       # All Overpass API queries
│       └── app.js            # Map, layers, UI logic
└── README.md
```

---

## Deploy to Home Server

### Option A — Copy & run (simplest)
```bash
# On your home server (Linux)
scp -r munich-bike-map/ user@homeserver:~/
ssh user@homeserver
cd munich-bike-map
docker compose up -d
```

### Option B — Change the port (if 8080 is taken)
Edit `docker-compose.yml`:
```yaml
ports:
  - "9090:80"    # Change 9090 to whatever you like
```

### Option C — Behind a reverse proxy (nginx/Traefik)
If you run a reverse proxy on your home server, expose the container on an
internal port and proxy requests to it. The container needs no external port
in that case:
```yaml
ports: []  # remove port mapping, use internal Docker network instead
```

---

## Roadmap

### ✅ Phase 1 (done)
- OSM bike paths + traffic lights
- Docker setup

### 🔜 Phase 2 — Munich Open Data Portal
**Reminder:** Add `opendata.muenchen.de` integration!

The Munich ODP uses a CKAN-compatible API:
- Base URL: `https://opendata.muenchen.de/api/3/action/`
- No API key required for public datasets

Planned additions:
| Dataset | Resource ID | What it adds |
|---|---|---|
| Bike counters (hourly) | `211e882d-fadd-468a-bf8a-0014ae65a393` | Live/historical traffic at 6 stations |
| Official cycle network (Radverkehrsnetz) | search "Radverkehr" on portal | City-verified route quality |

When ready, add a `/api` backend service in `docker-compose.yml` that proxies
ODP calls (avoids CORS issues from the browser).

### 🔮 Phase 3 ideas
- Bike parking / repair stations
- Route planning (GraphHopper or OSRM)
- Elevation overlay
- Export GPX

---

## Data Sources

| Source | License | URL |
|---|---|---|
| OpenStreetMap | ODbL | openstreetmap.org |
| CyclOSM tiles | ODbL + fairuse | cyclosm.org |
| Munich Open Data (future) | CC-BY | opendata.muenchen.de |
