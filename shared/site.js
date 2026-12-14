// Site: find the site (Queensland addresses, lots, OpenStreetMap, lat/long or the map) and get its design rainfall (IFD) from the ARR Data Hub
// through the same relay as Raindown, Groundwork and Griddy. The search and the Data Hub code are Raindown's (ifd-core.js). window.Site
(function () {
  'use strict';
  const C = window.RaindownCore, $ = id => document.getElementById(id);
  const RELAY = 'https://arr-ifd.jamesblyth85.workers.dev/';   // passes the request to the Data Hub and lets this page read the answer (the Data Hub does not)
  const CAD = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/QSCF_LandParcelPropertyFramework/MapServer';
  const AER = 'https://spatial-img.information.qld.gov.au/arcgis/rest/services/Basemaps/LatestStateProgram_AllUsers/ImageServer/tile/{z}/{y}/{x}';
  const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', NOMI = 'https://nominatim.openstreetmap.org/search';
  const LAYERS = window.SITE_LAYERS || C.SETS.ifd, WANT_TP = !!window.SITE_PATTERNS, NO_IFD = !!window.SITE_NO_IFD;   // NO_IFD: just the site, no design rainfall
  const st = { place: null, raw: null, pat: null, patMsg: '', patCache: new Map(), tables: [], table: null, want: '', cache: new Map(), sugg: [], sel: -1, seq: 0, ask: 0, base: 'osm', listeners: [] };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (v, d) => (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const llText = (lat, lon) => Math.abs(lat).toFixed(5) + '°S, ' + lon.toFixed(5) + '°E';
  function status(t, cls) { const s = $('ifdStatus'); s.innerHTML = t || ''; s.className = 'ifdStatus ' + (cls || ''); }
  function hint(t, cls) { const s = $('findMsg'); s.textContent = t || ''; s.className = 'hint ' + (cls || ''); }
  async function get(url, ms, init) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms || 30000);
    try { return await fetch(url, Object.assign({ signal: ac.signal }, init || {})); } catch (e) { throw new Error(e && e.name === 'AbortError' ? 'no answer in ' + Math.round((ms || 30000) / 1000) + ' seconds' : navigator.onLine === false ? 'there is no internet connection' : 'it could not be reached'); } finally { clearTimeout(to); }
  }
  async function getJSON(url, prm, ms) { const r = await get(url + '?' + new URLSearchParams(Object.assign({ f: 'json' }, prm)).toString(), ms || 20000); if (!r.ok) throw new Error('it answered ' + r.status); const j = await r.json(); if (j && j.error) throw new Error((j.error.message || 'an error') + ''); return j; }
  const emit = () => { for (const f of st.listeners) try { f(api.now()); } catch (e) { console.error(e); } };

  // ---------------------------------------------------------------- the map
  const map = L.map('map', { minZoom: 3, maxZoom: 20, zoomSnap: 0.5 }).setView([-25.6, 134.4], 3.5);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  const bases = {
    aer: L.tileLayer(AER, { maxZoom: 20, maxNativeZoom: 20, attribution: 'Aerial © State of Queensland (CC BY 4.0)' }),
    osm: L.tileLayer(OSM, { maxZoom: 20, maxNativeZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' })
  };
  const Lots = L.TileLayer.extend({ getTileUrl(c) { const R = 20037508.342789244, s = 2 * R / Math.pow(2, c.z), x0 = -R + c.x * s, y1 = R - c.y * s;
    return CAD + '/export?bbox=' + [x0, y1 - s, x0 + s, y1].map(v => v.toFixed(2)).join(',') + '&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&dpi=96&layers=show:120&f=image'; } });
  const lots = new Lots('', { minZoom: 15, maxZoom: 20, attribution: 'Lots © State of Queensland', className: 'lots' }).addTo(map);
  function setBase(k) { st.base = k; for (const [n, l] of Object.entries(bases)) { if (n === k) l.addTo(map); else map.removeLayer(l); } bases[k].bringToBack(); document.querySelectorAll('.layers [data-b]').forEach(b => b.classList.toggle('on', b.dataset.b === k)); }
  setBase('osm');
  document.querySelectorAll('.layers [data-b]').forEach(b => b.addEventListener('click', () => setBase(b.dataset.b)));
  const PIN = '<svg class="pin" width="26" height="36" viewBox="0 0 30 42" aria-hidden="true"><path d="M15 40.5S28 25 28 15A13 13 0 0 0 2 15C2 25 15 40.5 15 40.5Z" fill="#a4532c" stroke="#000" stroke-width="1.6"/><circle cx="15" cy="15" r="5" fill="#fff" stroke="#000" stroke-width="1.2"/></svg>';
  const marker = L.marker([0, 0], { draggable: true, title: 'The site: drag it to move it', icon: L.divIcon({ className: '', html: PIN, iconSize: [26, 36], iconAnchor: [13, 35] }) });
  marker.on('dragend', () => { const ll = marker.getLatLng(); setPlace({ lat: ll.lat, lon: ll.lng, from: 'map' }); });
  map.on('click', e => { if (api.onMapClick && api.onMapClick(e)) return; setPlace({ lat: e.latlng.lat, lon: e.latlng.lng, from: 'map' }); });

  // ---------------------------------------------------------------- the point
  function setPlace(p, fly, keep) {
    p.lat = +p.lat; p.lon = +p.lon; if (!p.label) p.label = p.address || (p.lotplan ? 'Lot ' + p.lotplan : llText(p.lat, p.lon));
    st.place = p; marker.setLatLng([p.lat, p.lon]); if (!map.hasLayer(marker)) marker.addTo(map);
    if (fly) { map.setView([p.lat, p.lon], p.address || p.lotplan ? 17 : Math.max(map.getZoom(), 15)); setBase(C.inQld(p.lat, p.lon) ? 'aer' : 'osm'); }
    else if (st.base === 'aer' && !C.inQld(p.lat, p.lon)) setBase('osm');
    const rows = []; if (p.address) rows.push(['Address', esc(p.address)]); if (p.lotplan) rows.push(['Lot on plan', esc(p.lotplan)]);
    rows.push(['Lat, long', p.lat.toFixed(5) + ', ' + p.lon.toFixed(5)]);
    $('pt').innerHTML = '<dl class="kv">' + rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl>' + (C.inAus(p.lat, p.lon) ? '' : '<p class="note err">The ARR Data Hub covers Australia only: move the site onto Australia.</p>');
    if (!keep && !NO_IFD) fetchIfd(); else emit();
  }

  // ---------------------------------------------------------------- search (Raindown's)
  const FIELDS = 'address,lotplan,latitude,longitude,locality,street_number,street_name,street_type,unit_number,address_status';
  async function qldAddresses(text) {
    const w = C.addrWhere(text); if (!w) return [];
    const j = await getJSON(CAD + '/0/query', { where: w.where, outFields: FIELDS, returnGeometry: 'false', orderByFields: 'address', resultRecordCount: '60' });
    const recs = (j.features || []).map(f => f.attributes).filter(a => a && isFinite(a.latitude) && isFinite(a.longitude)), seen = new Set();
    return C.addrKeep(recs, w.words).filter(a => { const k = a.address + '|' + a.lotplan; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => (a.address_status === 'P' ? 0 : 1) - (b.address_status === 'P' ? 0 : 1)).map(a => ({ kind: 'qld', label: a.address, sub: a.lotplan ? 'Lot ' + a.lotplan : '', place: { lat: a.latitude, lon: a.longitude, address: a.address, lotplan: a.lotplan || '', from: 'qld' } }));
  }
  async function lotPlace(lp) {
    const j = await getJSON(CAD + '/120/query', { where: "lotplan='" + lp + "'", outFields: 'lotplan,locality', returnGeometry: 'true', outSR: '4326' });
    const f = (j.features || [])[0]; if (!f || !f.geometry || !f.geometry.rings) return null;
    const o = f.geometry.rings[0][0]; let a = 0, x = 0, y = 0;
    for (const r of f.geometry.rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const x0 = r[k][0] - o[0], y0 = r[k][1] - o[1], x1 = r[i][0] - o[0], y1 = r[i][1] - o[1], c = x0 * y1 - x1 * y0; a += c; x += (x0 + x1) * c; y += (y0 + y1) * c; }
    if (!a) { const p = f.geometry.rings[0]; x = p.reduce((s, q) => s + q[0] - o[0], 0) / p.length; y = p.reduce((s, q) => s + q[1] - o[1], 0) / p.length; } else { x /= 3 * a; y /= 3 * a; } x += o[0]; y += o[1];
    return { lat: y, lon: x, lotplan: lp, address: '', label: 'Lot ' + lp + ((f.attributes || {}).locality ? ', ' + f.attributes.locality : ''), from: 'lot' };
  }
  async function osmSearch(text) {
    const r = await get(NOMI + '?' + new URLSearchParams({ q: text, format: 'jsonv2', countrycodes: 'au', limit: '5', addressdetails: '0' }).toString(), 15000, { headers: { 'Accept-Language': 'en-AU' } });
    if (!r.ok) throw new Error('OpenStreetMap answered ' + r.status);
    return (await r.json()).filter(x => C.inAus(+x.lat, +x.lon)).map(x => ({ kind: 'osm', label: x.display_name.replace(/, Australia$/, ''), sub: 'OpenStreetMap', place: { lat: +x.lat, lon: +x.lon, address: x.display_name.replace(/, Australia$/, ''), from: 'osm' } }));
  }
  function showSugg(list) {
    st.sugg = list; st.sel = -1; const ul = $('sugg');
    if (!list.length) { ul.hidden = true; ul.innerHTML = ''; return; }
    ul.innerHTML = list.map((s, i) => '<li role="option" data-i="' + i + '">' + esc(s.label) + (s.sub ? '<small>' + esc(s.sub) + '</small>' : '') + '</li>').join(''); ul.hidden = false;
  }
  function pick(s) { showSugg([]); $('q').value = s.label; if (s.place) setPlace(Object.assign({}, s.place), true); hint(s.kind === 'osm' ? 'Found on OpenStreetMap: check the pin is on the site, and drag it if not.' : ''); }
  let timer = null;
  $('q').addEventListener('input', () => {
    clearTimeout(timer); const v = $('q').value.trim(), my = ++st.seq;
    const ll = C.parseLatLon(v); if (ll) return showSugg([{ kind: 'typed', label: 'Latitude, longitude: ' + ll[0] + ', ' + ll[1], place: { lat: ll[0], lon: ll[1], from: 'typed' } }]);
    const lp = C.parseLotPlan(v); if (lp) return showSugg([{ kind: 'lot', label: 'Lot on plan ' + lp, sub: 'Queensland', lot: lp }]);
    if (!C.addrWhere(v)) return showSugg([]);
    timer = setTimeout(async () => { try { const L2 = await qldAddresses(v); if (my === st.seq) showSugg(L2.slice(0, 8)); } catch (e) { if (my === st.seq) showSugg([]); } }, 260);
  });
  $('q').addEventListener('keydown', e => {
    const n = st.sugg.length; if (!n || $('sugg').hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); st.sel = (st.sel + (e.key === 'ArrowDown' ? 1 : n - 1) + (st.sel < 0 && e.key === 'ArrowUp' ? 1 : 0)) % n; $('sugg').querySelectorAll('li').forEach((li, i) => li.classList.toggle('on', i === st.sel)); }
    else if (e.key === 'Escape') showSugg([]);
    else if (e.key === 'Enter' && st.sel >= 0) { e.preventDefault(); choose(st.sugg[st.sel]); }
  });
  $('sugg').addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); choose(st.sugg[+li.dataset.i]); } });
  $('q').addEventListener('blur', () => setTimeout(() => showSugg([]), 150));
  async function choose(s) { if (s.lot) { showSugg([]); hint('Finding lot ' + s.lot + '…'); try { const p = await lotPlace(s.lot); if (!p) return hint('There is no lot ' + s.lot + ' in the Queensland cadastre.', 'err'); $('q').value = p.label; setPlace(p, true); hint(''); } catch (e) { hint('The Queensland cadastre could not be searched (' + e.message + ').', 'err'); } return; } pick(s); }
  $('find').addEventListener('submit', async e => {
    e.preventDefault(); clearTimeout(timer); st.seq++; const v = $('q').value.trim(); if (!v) return;
    const ll = C.parseLatLon(v); if (ll) { showSugg([]); setPlace({ lat: ll[0], lon: ll[1], from: 'typed' }, true); return; }
    const lp = C.parseLotPlan(v); if (lp) return choose({ lot: lp });
    hint('Searching…'); let found = [];
    try { if (!/\b(NSW|VIC|SA|WA|TAS|NT|ACT)\b/i.test(v)) found = await qldAddresses(v); } catch (err) { /* try OpenStreetMap */ }
    if (found.length === 1 || (found.length && found[0].label.toUpperCase().startsWith(v.toUpperCase().replace(/\s+/g, ' ')))) return pick(found[0]);
    if (found.length) { hint('Pick the address from the list.'); return showSugg(found.slice(0, 8)); }
    try { found = await osmSearch(v); } catch (err) { return hint('The address search could not be reached (' + err.message + '). Type a latitude and longitude, or click the map.', 'err'); }
    if (!found.length) return hint('No address found for "' + v + '". Check the spelling, type a latitude and longitude, or click the map.', 'err');
    if (found.length === 1) return pick(found[0]); hint('Pick the place from the list (OpenStreetMap).'); showSugg(found);
  });

  // ---------------------------------------------------------------- the design rainfall
  async function fetchIfd() {
    const p = st.place; if (!p || !C.inAus(p.lat, p.lon)) { useRaw(null); return; }
    const q = C.hubQuery(p.lat, p.lon, LAYERS), my = ++st.ask;
    if (st.cache.has(q)) return useRaw(st.cache.get(q), 'ARR Data Hub');
    status('<span class="spin"></span>Asking the ARR Data Hub for the IFD at the site…', 'busy');
    try {
      const r = await get(RELAY + q, 60000), t = await r.text(); if (my !== st.ask) return;
      if (!r.ok) throw new Error(r.status === 503 ? 'the Data Hub asked for a browser check' : 'the relay answered ' + r.status);
      if (!/\[STARTTXT\]|Results - ARR Data Hub/.test(t)) throw new Error('what came back is not a Data Hub answer');
      st.cache.set(q, t); useRaw(t, 'ARR Data Hub');
    } catch (e) {
      if (my !== st.ask) return; st.raw = null; st.tables = []; st.table = null; fillSel(); emit();
      status('<b>The Data Hub could not be reached</b> (' + esc(e.message) + '). <a href="' + esc(C.hubUrl(p.lat, p.lon, LAYERS)) + '" target="_blank" rel="noopener">Open its results in a new tab</a>, save the page as text (Ctrl + S), then <label class="lnk" for="ifdFile">load the saved file</label>.', 'err');
    }
  }
  // the Data Hub's answer (fetched, from a saved file, or from a saved project)
  function useRaw(raw, from, keepPat) {
    st.raw = raw || null; st.tables = raw ? C.ifdTables(C.parseHub(raw)).filter(t => t.aeps.length && t.durs.length) : [];
    const keep = st.tables.find(t => t.name === st.want) || st.tables.find(t => t.group === 'RECIFD') || st.tables[0] || null; st.table = keep;
    fillSel();
    if (!raw) status(st.place ? '' : 'Find the site first: its design rainfall comes from the ARR Data Hub.', '');
    else if (!st.tables.length) status('The Data Hub sent no IFD table for this point. Is it on land in Australia?', 'err');
    else { const H = C.parseHub(raw); status('IFD from the ' + esc(from || 'ARR Data Hub') + (H.version ? ' (version ' + esc(H.version) + ')' : '') + ' for ' + (H.lat != null ? llText(H.lat, H.lon) : 'the site') + '.', 'ok'); }
    emit(); if (WANT_TP && !keepPat) fetchPatterns();
  }
  // the point temporal patterns for the Data Hub's region (a zip, through the relay), for tools that run the ARR ensemble
  const tpCode = () => { if (!st.raw) return ''; return C.kv(C.find(C.parseHub(st.raw), 'TP')).code || ''; };
  const tpUrl = code => C.HUB + 'static/temporal_patterns/Point/Point_' + code + '.zip';
  async function fetchPatterns() {
    const code = tpCode(); if (!code) { st.pat = null; st.patMsg = st.raw ? 'The Data Hub sent no temporal pattern region for this point.' : ''; emit(); return; }
    if (st.pat && st.pat.code === code) return;
    if (st.patCache.has(code)) { st.pat = st.patCache.get(code); st.patMsg = ''; emit(); return; }
    st.pat = null; st.patMsg = 'busy'; emit();
    try {
      const r = await get(RELAY + 'tp/Point_' + code + '.zip', 60000); if (!r.ok) throw new Error('the relay answered ' + r.status);
      const P = await window.Hydro.patternsFromZip(new Uint8Array(await r.arrayBuffer())); if (tpCode() !== code) return;
      st.pat = { code, name: P.name, text: P.text, from: 'ARR Data Hub' }; st.patCache.set(code, st.pat); st.patMsg = '';
    } catch (e) { if (tpCode() !== code) return; st.pat = null; st.patMsg = 'The temporal patterns could not be fetched (' + e.message + '). <a href="' + esc(tpUrl(code)) + '" target="_blank" rel="noopener">Download Point_' + esc(code) + '.zip</a> from the Data Hub and load it here.'; }
    emit();
  }
  async function loadPatterns(file) {
    try { const P = await window.Hydro.patternsFromZip(new Uint8Array(await file.arrayBuffer())), code = (/(?:Point_)?([A-Za-z]+)_Increments/i.exec(P.name) || /Point_([A-Za-z]+)/i.exec(file.name) || [])[1] || tpCode();
      st.pat = { code, name: P.name, text: P.text, from: file.name }; st.patMsg = ''; }
    catch (e) { st.patMsg = 'That is not the Data Hub\'s temporal pattern zip (' + esc(e.message) + ').'; }
    emit();
  }
  function fillSel() {
    const s = $('ifdSel'); s.disabled = !st.tables.length;
    s.innerHTML = st.tables.length ? st.tables.map((t, i) => '<option value="' + i + '"' + (t === st.table ? ' selected' : '') + '>' + esc((t.groupName ? t.groupName + ': ' : '') + t.name) + '</option>').join('') : '<option>No IFD yet</option>';
    info();
  }
  function info() {
    const t = st.table, H = window.Hydro; if (!t) { $('ifdInfo').innerHTML = ''; return; }
    const miss = H.hasAeps(t), i = H.i10(t);
    $('ifdInfo').innerHTML = '<dl class="kv"><dt><sup>1</sup>I<sub>10</sub></dt><dd>' + (i ? fmt(i, 1) + ' mm/h <small>(1 hour, 10% AEP)</small>' : 'not in this table') + '</dd><dt>Durations</dt><dd>' + t.durs[0] + ' min to ' + fmt(t.durs[t.durs.length - 1] / 60, 0) + ' h</dd></dl>'
      + (miss.length ? '<p class="note">This table has no ' + esc(miss.join(', ')) + ' AEP: those rows are left empty.</p>' : '');
  }
  if (!NO_IFD) $('ifdSel').addEventListener('change', () => { st.table = st.tables[+$('ifdSel').value] || null; st.want = st.table ? st.table.name : ''; info(); emit(); });
  if (!NO_IFD) $('ifdFile').addEventListener('change', async () => {
    const f = $('ifdFile').files[0]; $('ifdFile').value = ''; if (!f) return; const t = await f.text();
    if (!/\[STARTTXT\]/.test(t)) return status('That is not a saved Data Hub results page: save its results as text (Ctrl + S) and load that file.', 'err');
    const H = C.parseHub(t); if (H.lat != null && (!st.place || Math.hypot(H.lat - st.place.lat, H.lon - st.place.lon) > 0.01)) setPlace({ lat: H.lat, lon: H.lon, from: 'file' }, true, true);
    if (st.place) st.cache.set(C.hubQuery(st.place.lat, st.place.lon, LAYERS), t); useRaw(t, 'saved Data Hub file ' + f.name);
  });

  const api = {
    on(f) { st.listeners.push(f); },
    now() { return { place: st.place, table: st.table, tables: st.tables, raw: st.raw, pat: st.pat, patMsg: st.patMsg, tpCode: tpCode(), tpUrl: tpCode() ? tpUrl(tpCode()) : '' }; },
    loadPatterns, fetchPatterns,
    setPlace, invalidate: () => map.invalidateSize(), map, marker, setBase,
    // for a saved project: the place, the Data Hub's answer and the chosen table, without asking again
    restore(o) { if (NO_IFD) { if (o.place) { setPlace(Object.assign({}, o.place), true, true); if (o.place.label) $('q').value = o.place.label; } return; } st.want = o.table || ''; if (o.pat && o.pat.text) { st.pat = o.pat; st.patCache.set(o.pat.code, o.pat); } if (o.place) { setPlace(Object.assign({}, o.place), true, true); if (o.place.label) $('q').value = o.place.label; } if (o.raw) useRaw(o.raw, 'saved project', !!(o.pat && o.pat.text)); else if (o.place) fetchIfd(); },
    save() { return Object.assign({ place: st.place, raw: st.raw, table: st.table ? st.table.name : '' }, WANT_TP && st.pat ? { pat: st.pat } : {}); },
    st
  };
  // a link with a place: ?lat=-27.47&lon=153.02 or ?q=address
  const u = new URLSearchParams(location.search);
  setTimeout(() => { if (u.has('lat') && u.has('lon') && C.inAus(+u.get('lat'), +u.get('lon'))) setPlace({ lat: +u.get('lat'), lon: +u.get('lon'), from: 'typed' }, true); else if (u.get('q')) { $('q').value = u.get('q'); $('find').requestSubmit(); } }, 0);
  window.Site = api;
})();
