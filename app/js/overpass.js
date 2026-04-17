/**
 * overpass.js — data access layer
 * Local files are served by nginx from app/data/.
 * Live Overpass is only used when explicitly requested.
 */

const OVERPASS_URL  = 'https://overpass-api.de/api/interpreter';
const MUNICH_AREA   = `area["admin_level"="6"]["name"="München"]->.munich;`;

// ── Local file loader ─────────────────────────────────────────────
async function loadLocalFile(filename) {
  const resp = await fetch(`/data/${filename}`, { cache: 'no-cache' });
  if (!resp.ok) throw new Error(`Local file not found: ${filename}`);
  const data = await resp.json();
  const elements = data.elements || [];
  console.log(`[local] ${filename}: ${elements.length} elements (cached ${data.generated || 'unknown'})`);
  return elements;
}

// ── Live Overpass queries ─────────────────────────────────────────
async function overpassQuery(ql) {
  const resp = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(ql),
  });
  if (!resp.ok) throw new Error(`Overpass API error: ${resp.status} ${resp.statusText}`);
  const data = await resp.json();
  return data.elements || [];
}

async function fetchBikePathsLive() {
  return overpassQuery(`
    [out:json][timeout:90];
    ${MUNICH_AREA}
    (
      way["highway"="cycleway"](area.munich);
      way["bicycle_road"="yes"](area.munich);
      way["cycleway"~"lane|track|opposite_lane|opposite_track"](area.munich);
      way["cycleway:right"~"lane|track"](area.munich);
      way["cycleway:left"~"lane|track"](area.munich);
      way["cycleway:both"~"lane|track"](area.munich);
      way["highway"~"path|footway"]["bicycle"="yes"](area.munich);
      way["highway"~"path|footway"]["bicycle"="designated"](area.munich);
    );
    out geom;
  `);
}

async function fetchTrafficLightsLive() {
  return overpassQuery(`
    [out:json][timeout:60];
    ${MUNICH_AREA}
    node["highway"="traffic_signals"](area.munich);
    out geom;
  `);
}

// ── OSM helpers ───────────────────────────────────────────────────
function classifyWay(tags) {
  if (tags.highway === 'cycleway')   return 'cycleway';
  if (tags.bicycle_road === 'yes')   return 'bicycle_road';
  if (
    tags.cycleway === 'lane' || tags.cycleway === 'track' ||
    tags['cycleway:right'] === 'lane' || tags['cycleway:right'] === 'track' ||
    tags['cycleway:left']  === 'lane' || tags['cycleway:left']  === 'track' ||
    tags['cycleway:both']  === 'lane' || tags['cycleway:both']  === 'track'
  ) return 'cycle_lane';
  return 'shared_path';
}

function wayToLatLngs(element) {
  if (!element.geometry) return null;
  return element.geometry.map(pt => [pt.lat, pt.lon]);
}
