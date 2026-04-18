/**
 * router.js — GraphHopper routing
 * Proxied through nginx: /gh/ → graphhopper:8989/
 */

const GH_BASE = '/gh';

const ROUTE_MODES = {
  fastest: {
    label: 'Fastest',
    profile: 'bike_fastest',
    color: '#f97316',
    colorMuted: '#fed7aa',
  },
  shortest: {
    label: 'Shortest',
    profile: 'bike_shortest',
    color: '#16a34a',
    colorMuted: '#86efac',
  },
  low_signals: {
    label: 'Fewer lights',
    profile: 'bike_fastest',   // TODO: restore custom profile once GH11 config is resolved
    color: '#7c3aed',
    colorMuted: '#c4b5fd',
  },
};

// Custom model sent per-request for bike_low_signals.
// Penalises major roads (where traffic lights cluster) and
// raises distance_influence to favour quieter direct streets.
const LOW_SIGNALS_MODEL = {
  priority: [
    { if: 'road_class == PRIMARY || road_class == TRUNK',         multiply_by: '0.2' },
    { if: 'road_class == SECONDARY',                              multiply_by: '0.4' },
    { if: 'road_class == RESIDENTIAL || road_class == UNCLASSIFIED', multiply_by: '1.2' },
  ],
  distance_influence: 180,
};

async function checkGHHealth() {
  const resp = await fetch(`${GH_BASE}/health`);
  const data = await resp.json();
  return data.status === 'green' || data.status === 'yellow';
}

async function fetchRoutes(from, to, modeKey) {
  const mode = ROUTE_MODES[modeKey];

  const body = {
    points: [
      [from.lng, from.lat],
      [to.lng,   to.lat],
    ],
    profile: mode.profile,
    algorithm: 'alternative_route',
    alternative_route: {
      max_paths: 3,
      max_weight_factor: 2.0,
      max_share_factor: 0.7,
    },
    points_encoded: false,
    elevation: true,
    instructions: false,
    locale: 'en',
  };

  const resp = await fetch(`${GH_BASE}/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.message || `GraphHopper error ${resp.status}`);
  }

  const data = await resp.json();
  return (data.paths || []).map(processPath);
}

function processPath(path) {
  const coords = path.points.coordinates; // [lng, lat, ele]
  const latlngs = coords.map(([lon, lat]) => [lat, lon]);

  let cumDist = 0, ascent = 0, descent = 0;
  const elevProfile = coords.map(([lon, lat, ele], i) => {
    if (i > 0) {
      const [plon, plat] = coords[i - 1];
      cumDist += haversineM(plat, plon, lat, lon);
      const diff = (ele || 0) - (coords[i - 1][2] || 0);
      if (diff > 0) ascent  += diff;
      else          descent += -diff;
    }
    return { dist: cumDist, ele: ele || 0 };
  });

  return {
    distance: path.distance,
    time:     path.time,
    latlngs,
    elevProfile,
    ascent:  Math.round(ascent),
    descent: Math.round(descent),
    signalEstimate: null,
  };
}

function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000, toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Signal counting ──────────────────────────────────────────────
const SIGNAL_BUFFER_M = 25;

function countSignalsOnRoute(latlngs, signals) {
  if (!signals || signals.length === 0) return 0;
  let count = 0;
  for (const s of signals) {
    if (pointNearPath(s, latlngs, SIGNAL_BUFFER_M)) count++;
  }
  return count;
}

function pointNearPath(point, latlngs, maxDistM) {
  for (let i = 0; i < latlngs.length - 1; i++) {
    if (distPointToSegmentM(point, latlngs[i], latlngs[i + 1]) <= maxDistM) return true;
  }
  return false;
}

function distPointToSegmentM(p, a, b) {
  const R   = 6371000;
  const lat = ((a[0] + b[0]) / 2) * Math.PI / 180;
  const bx  = (b[1] - a[1]) * Math.cos(lat);
  const by  = b[0] - a[0];
  const qx  = (p.lng - a[1]) * Math.cos(lat);
  const qy  = p.lat - a[0];
  const len2 = bx * bx + by * by;
  let t = len2 > 0 ? (qx * bx + qy * by) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = (qx - t * bx) * Math.PI / 180 * R;
  const dy = (qy - t * by) * Math.PI / 180 * R;
  return Math.sqrt(dx * dx + dy * dy);
}

// ── Formatters ───────────────────────────────────────────────────
function formatTime(ms) {
  const mins = Math.round(ms / 60000);
  return mins < 60 ? `${mins} min` : `${Math.floor(mins/60)}h ${mins%60}min`;
}

function formatDist(m) {
  return m >= 1000 ? `${(m/1000).toFixed(1)} km` : `${Math.round(m)} m`;
}
