/**
 * app.js — Munich Bike Map
 */

// ── Layer styles ─────────────────────────────────────────────────
const LAYER_STYLES = {
  cycleway:     { color: '#22a74f', weight: 3,   opacity: 0.85 },
  bicycle_road: { color: '#2563eb', weight: 3.5, opacity: 0.85 },
  cycle_lane:   { color: '#d97706', weight: 2.5, opacity: 0.8  },
  shared_path:  { color: '#7c3aed', weight: 2,   opacity: 0.7  },
};
const LAYER_LABELS = {
  cycleway: 'Dedicated cycleway', bicycle_road: 'Fahrradstraße',
  cycle_lane: 'Cycle lane', shared_path: 'Shared path',
};

// ── Map ──────────────────────────────────────────────────────────
const map = L.map('map', { center: [48.1374, 11.5755], zoom: 13 });
L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | <a href="https://www.cyclosm.org">CyclOSM</a>',
}).addTo(map);

// ── Layer groups ─────────────────────────────────────────────────
const layers = {
  cycleway:       L.layerGroup().addTo(map),
  bicycle_road:   L.layerGroup().addTo(map),
  cycle_lane:     L.layerGroup().addTo(map),
  shared_path:    L.layerGroup().addTo(map),
  traffic_lights: L.layerGroup().addTo(map),
};
const counts = { cycleway:0, bicycle_road:0, cycle_lane:0, shared_path:0, traffic_lights:0 };
let signalPositions = [];

// Traffic light icon — inline style, zero CSS dependency
const trafficLightIcon = L.divIcon({
  className: '',
  html: '<div style="width:12px;height:12px;background:#ef4444;border:2px solid #9b1c1c;border-radius:50%;"></div>',
  iconSize: [12, 12],
  iconAnchor: [6, 6],
});

// ════════════════════════════════════════════════════════════════
// PICKING — uses Leaflet's own map.on('click') so e.latlng is
// always correct regardless of layout or sidebar width.
// ════════════════════════════════════════════════════════════════

const RS = {
  from: null, to: null,
  fromMarker: null, toMarker: null,
  activeMode: 'fastest',
  routes: [], polylines: [],
  selectedIdx: 0,
};

const pickHint    = document.getElementById('pick-hint');
const pickHintTxt = document.getElementById('pick-hint-text');
let _pickHandler  = null;   // stored so cancel can remove it

function startPicking(which) {
  // Cancel any in-progress picking
  if (_pickHandler) {
    map.off('click', _pickHandler);
    _pickHandler = null;
  }

  map.closePopup();
  map.getContainer().style.cursor = 'crosshair';

  pickHintTxt.textContent = which === 'from'
    ? '📍 Click the map to set START'
    : '📍 Click the map to set END';
  pickHint.style.display = 'flex';

  document.getElementById('pick-from').classList.toggle('active-pick', which === 'from');
  document.getElementById('pick-to').classList.toggle('active-pick', which === 'to');

  _pickHandler = function(e) {
    // e.latlng is Leaflet's own coordinate — always correct
    map.off('click', _pickHandler);
    _pickHandler = null;
    cancelPickingUI();

    placeMarker(which, e.latlng);

    if (which === 'from' && !RS.to) {
      setTimeout(() => startPicking('to'), 100);
    } else if (RS.from && RS.to) {
      triggerRoute();
    }
  };

  map.on('click', _pickHandler);
}

function cancelPickingUI() {
  if (_pickHandler) {
    map.off('click', _pickHandler);
    _pickHandler = null;
  }
  map.getContainer().style.cursor = '';
  pickHint.style.display = 'none';
  document.getElementById('pick-from').classList.remove('active-pick');
  document.getElementById('pick-to').classList.remove('active-pick');
}
window.cancelPicking = cancelPickingUI;
window.startPicking  = startPicking;

function wpIcon(which) {
  const color  = which === 'from' ? '#16a34a' : '#dc2626';
  const letter = which === 'from' ? 'A' : 'B';
  return L.divIcon({
    className: '',
    html: `<div style="width:26px;height:26px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:white;">${letter}</div>`,
    iconSize: [26, 26], iconAnchor: [13, 13],
  });
}

function placeMarker(which, latlng) {
  RS[which] = latlng;
  if (RS[`${which}Marker`]) map.removeLayer(RS[`${which}Marker`]);

  const marker = L.marker(latlng, {
    icon: wpIcon(which),
    draggable: true,
    zIndexOffset: 1000,
  }).addTo(map);

  marker.on('dragend', () => {
    RS[which] = marker.getLatLng();
    updateWPLabel(which);
    if (RS.from && RS.to) triggerRoute();
  });

  RS[`${which}Marker`] = marker;
  updateWPLabel(which);
}

function updateWPLabel(which) {
  const latlng = RS[which];
  document.getElementById(`wp-${which}`).value =
    `${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`;
}

// ── Geocoding (Photon — OSM autocomplete, handles partial queries) ─
const PHOTON_BBOX = '11.36,48.06,11.72,48.25'; // lon_min,lat_min,lon_max,lat_max
const _debounceTimers = {};

function debounce(key, fn, ms) {
  clearTimeout(_debounceTimers[key]);
  _debounceTimers[key] = setTimeout(fn, ms);
}

async function geocodeSearch(query) {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '6');
  url.searchParams.set('bbox', PHOTON_BBOX);
  url.searchParams.set('lang', 'en');
  const resp = await fetch(url);
  const data = await resp.json();
  return data.features || [];
}

function photonLabel(props) {
  return [props.name, props.street, props.housenumber].filter(Boolean).join(' ');
}

function photonSub(props) {
  return [props.district || props.suburb, props.city || props.town || props.village]
    .filter(Boolean).join(', ');
}

function showDropdown(which, features) {
  const dropdown = document.getElementById(`wp-${which}-dropdown`);
  dropdown.innerHTML = '';
  if (!features.length) {
    dropdown.innerHTML = '<div class="wp-dropdown-item wp-dropdown-empty">No results</div>';
  } else {
    features.forEach(f => {
      const item = document.createElement('div');
      item.className = 'wp-dropdown-item';
      const name = photonLabel(f.properties);
      const sub  = photonSub(f.properties);
      item.innerHTML = `<div class="item-name">${name}</div>` +
        (sub ? `<div class="item-sub">${sub}</div>` : '');
      item.addEventListener('mousedown', e => {
        e.preventDefault();
        selectGeoResult(which, f);
      });
      dropdown.appendChild(item);
    });
  }
  dropdown.classList.add('open');
}

function closeDropdown(which) {
  document.getElementById(`wp-${which}-dropdown`).classList.remove('open');
}

function selectGeoResult(which, feature) {
  const [lng, lat] = feature.geometry.coordinates;
  const latlng = { lat, lng };
  closeDropdown(which);
  placeMarker(which, latlng);
  document.getElementById(`wp-${which}`).value = photonLabel(feature.properties);
  map.setView(latlng, Math.max(map.getZoom(), 15));
  if (RS.from && RS.to) triggerRoute();
}

function setupSearchInput(which) {
  const input = document.getElementById(`wp-${which}`);
  input.addEventListener('input', () => {
    const q = input.value.trim();
    if (q.length < 2) { closeDropdown(which); return; }
    debounce(`search-${which}`, async () => {
      try {
        const results = await geocodeSearch(q);
        showDropdown(which, results);
      } catch { closeDropdown(which); }
    }, 300);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeDropdown(which);
  });
}

document.addEventListener('click', e => {
  ['from', 'to'].forEach(which => {
    const wrap = document.getElementById(`wp-${which}-wrap`);
    if (wrap && !wrap.contains(e.target)) closeDropdown(which);
  });
});

// ── Swap A↔B ────────────────────────────────────────────────────
window.swapWaypoints = function() {
  if (!RS.from && !RS.to) return;
  [RS.from, RS.to] = [RS.to, RS.from];
  [RS.fromMarker, RS.toMarker] = [RS.toMarker, RS.fromMarker];
  if (RS.fromMarker) RS.fromMarker.setIcon(wpIcon('from'));
  if (RS.toMarker)   RS.toMarker.setIcon(wpIcon('to'));
  const fv = document.getElementById('wp-from').value;
  const tv = document.getElementById('wp-to').value;
  document.getElementById('wp-from').value = tv;
  document.getElementById('wp-to').value   = fv;
  if (RS.from && RS.to) triggerRoute();
};

// ── My location ──────────────────────────────────────────────────
window.locateMe = function() {
  if (!navigator.geolocation) return;
  const btn = document.getElementById('locate-btn');
  btn.textContent = '…'; btn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    pos => {
      btn.textContent = '◎'; btn.disabled = false;
      const latlng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      placeMarker('from', latlng);
      document.getElementById('wp-from').value = 'My location';
      map.setView(latlng, 15);
      if (RS.from && RS.to) triggerRoute();
    },
    () => { btn.textContent = '◎'; btn.disabled = false; },
    { enableHighAccuracy: true, timeout: 8000 }
  );
};

// ── Share route link ─────────────────────────────────────────────
function encodeRouteHash() {
  if (!RS.from || !RS.to) return;
  const h = `#from=${RS.from.lat.toFixed(5)},${RS.from.lng.toFixed(5)}` +
            `&to=${RS.to.lat.toFixed(5)},${RS.to.lng.toFixed(5)}` +
            `&mode=${RS.activeMode}`;
  history.replaceState(null, '', h);
}

function decodeRouteHash() {
  const hash = location.hash.slice(1);
  if (!hash) return;
  const p = Object.fromEntries(hash.split('&').map(s => s.split('=')));
  if (!p.from || !p.to) return;
  const [flat, flng] = p.from.split(',').map(Number);
  const [tlat, tlng] = p.to.split(',').map(Number);
  if ([flat, flng, tlat, tlng].some(isNaN)) return;
  if (p.mode && ROUTE_MODES[p.mode]) {
    RS.activeMode = p.mode;
    document.querySelectorAll('.mode-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.mode === p.mode)
    );
  }
  placeMarker('from', { lat: flat, lng: flng });
  placeMarker('to',   { lat: tlat, lng: tlng });
  triggerRoute();
}

window.copyShareLink = function() {
  encodeRouteHash();
  navigator.clipboard.writeText(location.href).then(() => {
    const btn = document.getElementById('share-btn');
    const orig = btn.textContent;
    btn.textContent = '✓ Copied!';
    setTimeout(() => btn.textContent = orig, 2000);
  });
};

// ── Elevation profile ────────────────────────────────────────────
function renderElevationProfile(route) {
  const el = document.getElementById('elevation-profile');
  if (!route?.elevProfile || route.elevProfile.length < 2) {
    el.style.display = 'none'; return;
  }
  const profile   = route.elevProfile;
  const W = 228, H = 56, P = 2;
  const totalDist = profile[profile.length - 1].dist || 1;
  const eles      = profile.map(p => p.ele);
  const minE = Math.min(...eles), maxE = Math.max(...eles);
  const rangeE = maxE - minE || 1;

  const pts = profile.map(({ dist, ele }) => {
    const x = P + (dist / totalDist) * (W - P * 2);
    const y = P + (1 - (ele - minE) / rangeE) * (H - P * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M${pts.join('L')}`;
  const fill = `${line}L${W - P},${H - P}L${P},${H - P}Z`;

  el.style.display = 'block';
  el.innerHTML = `
    <div class="elev-stats">
      <span>↑ ${route.ascent} m</span>
      <span>↓ ${route.descent} m</span>
      <span class="elev-range">${Math.round(minE)}–${Math.round(maxE)} m</span>
    </div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">
      <defs>
        <linearGradient id="elevGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stop-color="#16a34a" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="#16a34a" stop-opacity="0.03"/>
        </linearGradient>
      </defs>
      <path d="${fill}" fill="url(#elevGrad)"/>
      <path d="${line}" fill="none" stroke="#16a34a" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`;
}

// ── Mode selector ────────────────────────────────────────────────
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    RS.activeMode = btn.dataset.mode;
    if (RS.from && RS.to) triggerRoute();
  });
});

// ── Routing ──────────────────────────────────────────────────────
async function triggerRoute() {
  if (!RS.from || !RS.to) return;
  setRouteStatus('loading', 'Calculating routes…');
  clearRoutePolylines();
  try {
    const routes = await fetchRoutes(RS.from, RS.to, RS.activeMode);
    routes.forEach(r => { r.signalEstimate = countSignalsOnRoute(r.latlngs, signalPositions); });
    RS.routes = routes; RS.selectedIdx = 0;
    renderRoutePolylines();
    renderRouteList();
    renderElevationProfile(routes[0]);
    encodeRouteHash();
    document.getElementById('route-actions').style.display = 'flex';
    document.getElementById('clear-btn-solo').style.display = 'none';
    setRouteStatus('ok', `${routes.length} route${routes.length > 1 ? 's' : ''} found`);
    if (routes.length > 0) map.fitBounds(L.polyline(routes[0].latlngs).getBounds(), { padding:[50,50] });
  } catch(err) {
    console.error(err);
    setRouteStatus('error', err.message.includes('fetch')
      ? 'Router not ready — check: docker logs munich-graphhopper'
      : err.message);
  }
}

function renderRoutePolylines() {
  clearRoutePolylines();
  const mode = ROUTE_MODES[RS.activeMode];
  RS.routes.forEach((route, i) => {
    const sel = i === RS.selectedIdx;
    const casing = L.polyline(route.latlngs, {
      color:     'white',
      weight:    sel ? 10 : 5,
      opacity:   sel ? 0.9 : 0.4,
      dashArray: i === 0 ? null : '8 5',
      lineCap:   'round',
      lineJoin:  'round',
    }).addTo(map);
    const poly = L.polyline(route.latlngs, {
      color:     sel ? mode.color : mode.colorMuted,
      weight:    sel ? 6 : 3,
      opacity:   sel ? 1 : 0.6,
      dashArray: i === 0 ? null : '8 5',
      lineCap:   'round',
      lineJoin:  'round',
    }).addTo(map);
    poly.on('click', () => selectRoute(i));
    casing.on('click', () => selectRoute(i));
    RS.polylines.push({ casing, poly });
  });
}

function clearRoutePolylines() {
  RS.polylines.forEach(({ casing, poly }) => { map.removeLayer(casing); map.removeLayer(poly); });
  RS.polylines = [];
}

function selectRoute(idx) {
  RS.selectedIdx = idx;
  const mode = ROUTE_MODES[RS.activeMode];
  RS.polylines.forEach(({ casing, poly }, i) => {
    const sel = i === idx;
    casing.setStyle({ weight: sel ? 10 : 5, opacity: sel ? 0.9 : 0.4 });
    poly.setStyle({ color: sel ? mode.color : mode.colorMuted, weight: sel ? 6 : 3, opacity: sel ? 1 : 0.6 });
    if (sel) { casing.bringToFront(); poly.bringToFront(); }
  });
  document.querySelectorAll('.route-item').forEach((el,i) => el.classList.toggle('selected', i===idx));
  renderElevationProfile(RS.routes[idx]);
}
window.selectRoute = selectRoute;

function renderRouteList() {
  const mode = ROUTE_MODES[RS.activeMode];
  document.getElementById('route-list').innerHTML = RS.routes.map((r, i) => `
    <div class="route-item ${i===0?'selected':''}" onclick="selectRoute(${i})">
      <div class="route-item-header">
        <span class="route-badge" style="background:${i===0?mode.color:mode.colorMuted};color:white;font-size:10px;font-weight:600;padding:2px 8px;border-radius:10px;">${i===0?'Best':`Alt ${i+1}`}</span>
        <span style="font-size:15px;font-weight:600;color:#18181b;">${formatTime(r.time)}</span>
      </div>
      <div style="font-size:12px;color:#71717a;display:flex;gap:10px;margin-top:2px;">
        <span>${formatDist(r.distance)}</span>
        ${r.signalEstimate!==null?`<span style="color:#ef4444;">~${r.signalEstimate} lights</span>`:''}
      </div>
    </div>`).join('');
}

window.clearRoute = function() {
  clearRoutePolylines();
  cancelPickingUI();
  ['from','to'].forEach(w => {
    if (RS[`${w}Marker`]) { map.removeLayer(RS[`${w}Marker`]); RS[`${w}Marker`]=null; }
    RS[w] = null;
    document.getElementById(`wp-${w}`).value = '';
  });
  RS.routes = [];
  document.getElementById('route-list').innerHTML = '';
  document.getElementById('elevation-profile').style.display = 'none';
  document.getElementById('route-actions').style.display = 'none';
  document.getElementById('clear-btn-solo').style.display = '';
  history.replaceState(null, '', location.pathname);
  setRouteStatus('', '');
};

function setRouteStatus(type, msg) {
  const el = document.getElementById('route-status');
  el.textContent = msg;
  el.style.color = type === 'loading' ? '#d97706' : type === 'error' ? '#ef4444' : '#16a34a';
}

// ── GH health ────────────────────────────────────────────────────
async function checkRoutingEngine() {
  const el = document.getElementById('gh-status');
  try {
    const ok = await checkGHHealth();
    el.textContent = ok ? '● Ready' : '● Building…';
    el.style.color  = ok ? '#16a34a' : '#d97706';
  } catch { el.textContent = '● Offline'; el.style.color = '#dc2626'; }
}

// ── Layer toggles ────────────────────────────────────────────────
document.querySelectorAll('.toggle-row').forEach(row => {
  const cb  = row.querySelector('input[type="checkbox"]');
  const key = row.dataset.layer;
  cb.addEventListener('change', () =>
    cb.checked ? map.addLayer(layers[key]) : map.removeLayer(layers[key])
  );
});

// ── Bike path rendering ───────────────────────────────────────────
function renderBikePaths(elements) {
  // Only clear bike path layers, NOT traffic_lights
  ['cycleway','bicycle_road','cycle_lane','shared_path'].forEach(k => {
    counts[k] = 0;
    layers[k].clearLayers();
  });

  for (const el of elements) {
    if (el.type !== 'way') continue;
    const latlngs = wayToLatLngs(el);
    if (!latlngs || latlngs.length < 2) continue;
    const cat = classifyWay(el.tags||{});
    const sty = LAYER_STYLES[cat];
    counts[cat]++;

    const poly = L.polyline(latlngs, { color:sty.color, weight:sty.weight, opacity:sty.opacity });
    poly.bindPopup(`<div class="popup-content">
      <h3>${LAYER_LABELS[cat]}</h3>
      <table>${[['Name',el.tags?.name||'—'],['Surface',el.tags?.surface||'—'],['Lit',el.tags?.lit||'—']]
        .map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
    </div>`, {maxWidth:220});
    poly.on('mouseover', function(){ this.setStyle({weight:sty.weight+2}); });
    poly.on('mouseout',  function(){ this.setStyle({weight:sty.weight}); });
    layers[cat].addLayer(poly);
  }
}

// ── Traffic light rendering ────────────────────────────────────────
function renderTrafficLights(elements) {
  signalPositions = [];
  counts.traffic_lights = 0;
  layers.traffic_lights.clearLayers();

  for (const el of elements) {
    if (el.type !== 'node' || el.lat == null) continue;
    counts.traffic_lights++;
    signalPositions.push({ lat: el.lat, lng: el.lon });
    L.marker([el.lat, el.lon], { icon: trafficLightIcon })
      .bindPopup('<b>Traffic signal</b>', { maxWidth: 160 })
      .addTo(layers.traffic_lights);
  }
  console.log(`Traffic lights rendered: ${counts.traffic_lights}`);
}

function updateStats() {
  const items = [
    {val:counts.cycleway,lbl:'Cycleways'},
    {val:counts.bicycle_road,lbl:'Bike roads'},
    {val:counts.cycle_lane,lbl:'Cycle lanes'},
    {val:counts.shared_path,lbl:'Shared paths'},
    {val:counts.traffic_lights,lbl:'Traffic lights'},
    {val:counts.cycleway+counts.bicycle_road+counts.cycle_lane+counts.shared_path,lbl:'Total ways'},
  ];
  document.getElementById('stats-grid').innerHTML = items.map(i =>
    `<div class="stat-card"><div class="stat-val">${i.val.toLocaleString()}</div><div class="stat-lbl">${i.lbl}</div></div>`
  ).join('');
  document.getElementById('stats-panel').style.display = 'block';
}

// ── Data loading ─────────────────────────────────────────────────
const overlay    = document.getElementById('loading-overlay');
const loadingTxt = document.getElementById('loading-text');

function showLoading(msg) { loadingTxt.textContent = msg; overlay.style.display = 'flex'; }
function hideLoading()    { overlay.style.display = 'none'; }

async function hasLocalData() {
  try {
    const r = await fetch('/data/bike_paths.json', { method:'HEAD', cache:'no-cache' });
    return r.ok;
  } catch { return false; }
}

window.loadData = async function(forceOnline) {
  const src = document.getElementById('data-source');
  showLoading('Checking data…');

  const local = forceOnline ? false : await hasLocalData();

  if (!local && !forceOnline) {
    hideLoading();
    src.innerHTML = 'No local data yet. Run: <code style="background:#f4f4f5;padding:1px 5px;border-radius:3px">bash scripts/fetch-data.sh</code> &nbsp;<a href="#" onclick="loadData(true);return false" style="color:#2563eb">or load live</a>';
    src.style.color = '#d97706';
    return;
  }

  showLoading(local ? 'Loading from cache…' : 'Fetching from OSM…');

  try {
    const [paths, lights] = await Promise.all([
      local ? loadLocalFile('bike_paths.json')     : fetchBikePathsLive(),
      local ? loadLocalFile('traffic_lights.json') : fetchTrafficLightsLive(),
    ]);
    renderBikePaths(paths);
    renderTrafficLights(lights);
    updateStats();
    src.textContent = local
      ? `✓ Local cache  ·  ${counts.traffic_lights} signals`
      : `✓ Live from OSM  ·  ${counts.traffic_lights} signals`;
    src.style.color = '#16a34a';
  } catch(err) {
    console.error(err);
    src.textContent = '✗ ' + err.message;
    src.style.color = '#ef4444';
  } finally {
    hideLoading();
  }
};

// ── Init ─────────────────────────────────────────────────────────
setupSearchInput('from');
setupSearchInput('to');
decodeRouteHash();
loadData();
checkRoutingEngine();
setInterval(checkRoutingEngine, 30000);
