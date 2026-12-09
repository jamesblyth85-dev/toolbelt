// Raindown: find a site, see it on the map, download its design rainfall from the ARR Data Hub.
(function () {
  'use strict';
  const C = window.RaindownCore, S = window.RaindownSummary, $ = id => document.getElementById(id);
  const ITER = '__ITER__', MADE = 'Raindown v1.0 (iteration ' + ITER + ')';
  const RELAY = 'https://arr-ifd.jamesblyth85.workers.dev/';   // passes the request to the Data Hub and lets this page read the answer (the Data Hub does not)
  const CAD = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/QSCF_LandParcelPropertyFramework/MapServer';
  const IMG = 'https://spatial-img.information.qld.gov.au/arcgis/rest/services/TimeSeries/AerialOrtho_AllUsers/ImageServer';
  const AER = 'https://spatial-img.information.qld.gov.au/arcgis/rest/services/Basemaps/LatestStateProgram_AllUsers/ImageServer/tile/{z}/{y}/{x}';
  const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', NOMI = 'https://nominatim.openstreetmap.org/search';
  const st = { place: null, busy: false, cache: new Map(), base: 'aer', sugg: [], sel: -1, seq: 0, bom: [], coef: null, coefCell: null };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (v, d) => (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const llText = (lat, lon) => Math.abs(lat).toFixed(5) + '°S, ' + lon.toFixed(5) + '°E';
  function status(t, cls) { const s = $('status'); s.textContent = t || ''; s.className = cls || ''; }
  async function get(url, ms, init) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms || 30000);
    try { return await fetch(url, Object.assign({ signal: ac.signal }, init || {})); } catch (e) { throw new Error(e && e.name === 'AbortError' ? 'no answer in ' + Math.round((ms || 30000) / 1000) + ' seconds' : navigator.onLine === false ? 'there is no internet connection' : 'it could not be reached'); } finally { clearTimeout(to); }
  }
  async function getJSON(url, prm, ms) { const r = await get(url + '?' + new URLSearchParams(Object.assign({ f: 'json' }, prm)).toString(), ms || 20000); if (!r.ok) throw new Error('it answered ' + r.status); const j = await r.json(); if (j && j.error) throw new Error((j.error.message || 'an error') + ''); return j; }

  // ---------------------------------------------------------------- the map
  const map = L.map('map', { minZoom: 3, maxZoom: 20, zoomSnap: 0.5, worldCopyJump: false }).setView([-25.6, 134.4], 4);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" title="A JavaScript library for interactive maps">Leaflet</a>');
  const bases = {
    aer: L.tileLayer(AER, { maxZoom: 20, maxNativeZoom: 20, attribution: 'Aerial © State of Queensland (CC BY 4.0)' }),
    osm: L.tileLayer(OSM, { maxZoom: 20, maxNativeZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' })
  };
  // lot boundaries from the State's cadastre, drawn for each map tile (Queensland, zoom 15 and in)
  const Lots = L.TileLayer.extend({ getTileUrl(c) { const R = 20037508.342789244, s = 2 * R / Math.pow(2, c.z), x0 = -R + c.x * s, y1 = R - c.y * s;
    return CAD + '/export?bbox=' + [x0, y1 - s, x0 + s, y1].map(v => v.toFixed(2)).join(',') + '&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&dpi=96&layers=show:120&f=image'; } });
  const lots = new Lots('', { minZoom: 15, maxZoom: 20, attribution: 'Lots © State of Queensland (CC BY 4.0)', className: 'lots' });
  function setBase(k) { st.base = k; for (const [n, l] of Object.entries(bases)) { if (n === k) l.addTo(map); else map.removeLayer(l); } bases[k].bringToBack(); document.querySelectorAll('.layers [data-b]').forEach(b => b.classList.toggle('on', b.dataset.b === k)); }
  setBase('osm');
  document.querySelectorAll('.layers [data-b]').forEach(b => b.addEventListener('click', () => setBase(b.dataset.b)));
  $('lots').addEventListener('change', () => { if ($('lots').checked) lots.addTo(map); else map.removeLayer(lots); }); lots.addTo(map);
  const PIN = '<svg class="pin" width="30" height="42" viewBox="0 0 30 42" aria-hidden="true"><path d="M15 40.5S28 25 28 15A13 13 0 0 0 2 15C2 25 15 40.5 15 40.5Z" fill="#a4532c" stroke="#000" stroke-width="1.6"/><circle cx="15" cy="15" r="5" fill="#fff" stroke="#000" stroke-width="1.2"/></svg>';
  const marker = L.marker([0, 0], { draggable: true, keyboard: true, title: 'The point: drag it to move it', icon: L.divIcon({ className: '', html: PIN, iconSize: [30, 42], iconAnchor: [15, 41] }) });
  marker.on('dragend', () => { const ll = marker.getLatLng(); setPlace({ lat: ll.lat, lon: ll.lng, from: 'map' }); });
  map.on('click', e => setPlace({ lat: e.latlng.lat, lon: e.latlng.lng, from: 'map' }));

  // ---------------------------------------------------------------- the point
  function setPlace(p, fly) {
    p.lat = +p.lat; p.lon = +p.lon; if (!p.label) p.label = p.address || (p.lotplan ? 'Lot ' + p.lotplan : llText(p.lat, p.lon));
    st.place = p; marker.setLatLng([p.lat, p.lon]); if (!map.hasLayer(marker)) marker.addTo(map);
    if (fly) { map.setView([p.lat, p.lon], p.address || p.lotplan ? 18 : Math.max(map.getZoom(), 15)); setBase(C.inQld(p.lat, p.lon) ? 'aer' : 'osm'); }
    else if (st.base === 'aer' && !C.inQld(p.lat, p.lon)) setBase('osm');
    $('mapHint').textContent = 'Drag the pin or click the map to move the point';
    const EN = C.tmFwd(p.lat, p.lon), ok = C.inAus(p.lat, p.lon), rows = [];
    if (p.address) rows.push(['Address', esc(p.address)]); if (p.lotplan) rows.push(['Lot on plan', esc(p.lotplan)]);
    rows.push(['Latitude', p.lat.toFixed(5)], ['Longitude', p.lon.toFixed(5)]); if (ok) rows.push(['MGA zone ' + EN[2], fmt(EN[0], 0) + ' E, ' + fmt(EN[1], 0) + ' N']);
    rows.push(['From', { qld: 'Queensland address points', osm: 'OpenStreetMap (check the pin)', lot: 'the middle of the lot', typed: 'typed in', map: 'picked on the map' }[p.from] || '']);
    $('pt').innerHTML = '<dl class="kv">' + rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl>' + (ok ? '' : '<p class="note err">The ARR Data Hub covers Australia only: move the point onto Australia.</p>');
    $('dl').disabled = !ok || st.busy; $('res').innerHTML = ''; $('steps').innerHTML = ''; status('');
    $('bomLink').href = C.bomPage(p.lat, p.lon); $('bomLink').classList.toggle('dis', !ok); bomList();
    if (st.coef && st.coefCell == null) st.coefCell = C.bomCell(p.lat, p.lon); coefWhere();
  }

  // ---------------------------------------------------------------- search: Queensland address points as you type, lots, lat/long, OpenStreetMap for elsewhere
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
    const o = f.geometry.rings[0][0]; let a = 0, x = 0, y = 0;   // the area-weighted middle, worked relative to the first corner so no precision is lost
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
  function pick(s) { showSugg([]); $('q').value = s.label; if (s.place) setPlace(Object.assign({}, s.place), true); status(s.kind === 'osm' ? 'Found on OpenStreetMap: check the pin is on the site, and drag it if not.' : '', ''); }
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
  async function choose(s) { if (s.lot) { showSugg([]); status('Finding lot ' + s.lot + '…'); try { const p = await lotPlace(s.lot); if (!p) return status('There is no lot ' + s.lot + ' in the Queensland cadastre.', 'err'); $('q').value = p.label; setPlace(p, true); status(''); } catch (e) { status('The Queensland cadastre could not be searched (' + e.message + ').', 'err'); } return; } pick(s); }
  $('find').addEventListener('submit', async e => {
    e.preventDefault(); clearTimeout(timer); st.seq++; const v = $('q').value.trim(); if (!v) return;
    const ll = C.parseLatLon(v); if (ll) { showSugg([]); setPlace({ lat: ll[0], lon: ll[1], from: 'typed' }, true); return; }
    const lp = C.parseLotPlan(v); if (lp) return choose({ lot: lp });
    status('Searching…'); let found = [];
    try { if (!/\b(NSW|VIC|SA|WA|TAS|NT|ACT)\b/i.test(v)) found = await qldAddresses(v); } catch (err) { /* try OpenStreetMap */ }
    if (found.length === 1 || (found.length && found[0].label.toUpperCase().startsWith(v.toUpperCase().replace(/\s+/g, ' ')))) return pick(found[0]);
    if (found.length) { status('Pick the address from the list.'); return showSugg(found.slice(0, 8)); }
    try { found = await osmSearch(v); } catch (err) { return status('The address search could not be reached (' + err.message + '). Type a latitude and longitude, or click the map.', 'err'); }
    if (!found.length) return status('No address found for "' + v + '". Check the spelling, type a latitude and longitude, or click the map.', 'err');
    if (found.length === 1) return pick(found[0]); status('Pick the place from the list (OpenStreetMap).'); showSugg(found);
  });

  // ---------------------------------------------------------------- download
  const what = () => (document.querySelector('input[name=what]:checked') || {}).value || 'ifd';
  document.querySelectorAll('input[name=what]').forEach(r => r.addEventListener('change', () => { $('res').innerHTML = ''; $('steps').innerHTML = ''; status(''); }));
  function step(id, text, cls, small) {
    let li = $('st_' + id); if (!li) { li = document.createElement('li'); li.id = 'st_' + id; $('steps').appendChild(li); }
    li.className = cls || 'busy'; li.innerHTML = '<i>' + ({ ok: '✓', err: '✕', warn: '!' }[cls] || '') + '</i><span>' + esc(text) + (small ? ' <small>' + esc(small) + '</small>' : '') + '</span>';
  }
  const relayVer = h => { const m = /\/(\d+)$/.exec(h || ''); return m ? +m[1] : 0; };   // 0: an old relay (version 1 sent no readable version)
  const isZip = b => b && b.byteLength > 4 && new Uint8Array(b, 0, 2)[0] === 0x50 && new Uint8Array(b, 0, 2)[1] === 0x4b;
  async function askHub(q, layers, reload) {
    const r = await get(RELAY + q, 60000, reload ? { cache: 'reload' } : {}); const t = await r.text();
    if (!r.ok) throw new Error(r.status === 503 ? 'the Data Hub asked for a browser check' : r.status >= 500 ? 'the relay answered ' + r.status + ': ' + t.trim().slice(0, 140) : 'the relay answered ' + r.status);
    if (!/\[STARTTXT\]|Results - ARR Data Hub/.test(t)) throw new Error('what came back is not a Data Hub answer');
    return { raw: t, relay: r.headers.get('X-Relay') || '' };
  }
  async function patterns(kind, code) {
    const name = kind + '_' + code + '.zip', url = C.HUB + 'static/temporal_patterns/' + kind + '/' + name;
    try { const r = await get(RELAY + 'tp/' + name, 60000); if (!r.ok) throw new Error('the relay answered ' + r.status); const b = await r.arrayBuffer(); if (!isZip(b)) throw new Error('what came back is not a zip file'); return { name, bytes: new Uint8Array(b), url }; }
    catch (e) { return { name, error: e.message, url }; }
  }
  // the Queensland aerial round the point for the summary (500 m across)
  async function aerial(p) {
    if (!C.inQld(p.lat, p.lon)) return { why: 'the Queensland aerial covers Queensland only' };
    const EN = C.tmFwd(p.lat, p.lon), wkid = 7800 + EN[2], h = 250, prm = new URLSearchParams({ bbox: [EN[0] - h, EN[1] - h, EN[0] + h, EN[1] + h].map(v => v.toFixed(2)).join(','), bboxSR: wkid, imageSR: wkid, size: '640,640', format: 'jpgpng', interpolation: 'RSP_BilinearInterpolation', f: 'image' });
    try { const r = await get(IMG + '/exportImage?' + prm.toString(), 25000); if (!r.ok) throw new Error('it answered ' + r.status); const b = await r.blob(); if (!/^image\//.test(b.type || '')) throw new Error('it did not send a picture');
      const url = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(b); }); if (!url) throw new Error('the picture could not be read'); return { img: { url, w: 640, h: 640, across: 2 * h } }; }
    catch (e) { return { why: 'the Queensland aerial could not be fetched (' + e.message + ')' }; }
  }
  // names for the zip and its folder: the address, the lot, or the point (letters, digits, spaces, dots and dashes only)
  const placeName = p => p.address || (p.lotplan ? 'Lot ' + p.lotplan : Math.abs(p.lat).toFixed(4) + 'S ' + p.lon.toFixed(4) + 'E');
  const tidy = s => String(s).replace(/[^A-Za-z0-9 .-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'site';
  function save(bytes, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 8000); }

  async function download(given) {
    const p = st.place; if (!p || st.busy) return; const set = what(), layers = C.SETS[set], q = C.hubQuery(p.lat, p.lon, layers), hubUrl = C.HUB + q;
    st.busy = true; $('dl').disabled = true; $('steps').innerHTML = ''; $('res').innerHTML = ''; status('');
    try {
      // 1. the Data Hub's answer (through the relay), or a saved one
      let A = given && given.raw ? { raw: given.raw, relay: 'a saved file' } : st.cache.get(set + q);
      step('hub', 'Asking the ARR Data Hub', 'busy', set === 'all' ? 'every rainfall layer' : 'the IFD tables');
      if (!A) {
        try { A = await askHub(q, layers); if (C.missing(C.parseHub(A.raw), layers).length && relayVer(A.relay) < 3) { try { A = await askHub(q, layers, true); } catch (e) { /* keep the first answer */ } } }   // an old relay's answer may be one the browser kept: ask once past it
        catch (e) { step('hub', 'The ARR Data Hub could not be reached', 'err', e.message); offerSaved(hubUrl, e.message); return; }
        st.cache.set(set + q, A);
      }
      const H = C.parseHub(A.raw), T = C.ifdTables(H), miss = C.missing(H, layers), v = relayVer(A.relay);
      if (!T.length) { step('hub', 'The Data Hub sent no IFD table for this point', 'err'); status('Nothing to download: the Data Hub has no IFD table here. Is the point on land in Australia?', 'err'); return; }
      const missWhy = !miss.length ? '' : given && given.raw ? 'The saved file does not have them: save the Data Hub\'s results with every layer ticked.' : v > 0 && v < 3 || (v === 0 && A.relay !== 'a saved file') ? 'The relay is an older version that does not pass these layers on: paste the new arr-ifd-relay.js into the Cloudflare Worker.' : 'The Data Hub sent nothing for these at this point.';
      step('hub', 'The ARR Data Hub answered', miss.length ? 'warn' : 'ok', T.length + ' IFD table' + (T.length === 1 ? '' : 's') + (miss.length ? '; not included: ' + miss.map(k => C.LAYERS[k].name).join(', ') : ''));
      // 2. the temporal patterns (all rainfall data)
      const zips = {};
      if (set === 'all') {
        const tp = C.kv(C.find(H, 'TP')).code, atp = C.kv(C.find(H, 'ATP')).code;
        for (const [k, kind, code] of [['point', 'Point', tp], ['areal', 'Areal', atp]]) {
          if (!code) continue; step('tp' + k, 'Temporal patterns (' + k + '): ' + code);
          zips[k] = given && given.zips && given.zips[kind] ? { name: kind + '_' + code + '.zip', bytes: given.zips[kind], url: C.HUB + 'static/temporal_patterns/' + kind + '/' + kind + '_' + code + '.zip' } : await patterns(kind, code);
          step('tp' + k, 'Temporal patterns (' + k + '): ' + zips[k].name, zips[k].bytes ? 'ok' : 'warn', zips[k].bytes ? fmt(zips[k].bytes.length / 1024, 0) + ' kB' : zips[k].error + ' (the README has the link)');
        }
      }
      // 3. the summary's aerial, the files, the zip
      step('pack', 'Putting the download together'); const air = await aerial(p), when = new Date();
      const bomHere = st.bom.filter(f => sameCell(f, p)), fit = C.fitCoefficients(H), coef = coefHere() ? st.coef : fit ? C.coefficientTable(fit) : null, F = C.files(H, A.raw, set, zips, p, { bom: bomHere, coef }), sized = F.map(f => ({ name: f.name, size: typeof f.data === 'string' ? new TextEncoder().encode(f.data).length : f.data.length }));
      const o = { H, set, place: p, coef, zips, missing: miss, missingWhy: missWhy, relay: A.relay, when, made: MADE, aerial: air.img || null, aerialWhy: air.why || '', hubUrl, files: sized.concat([{ name: 'README.txt', size: null }, { name: 'Summary.html', size: null }]) };
      const summary = S.html(o), readme = S.readme(o), root = 'Raindown ' + tidy(placeName(p)) + (set === 'all' ? ' - all rainfall' : ' - IFD');
      const list = [{ name: 'README.txt', data: readme }, { name: 'Summary.html', data: summary }].concat(F).map(f => Object.assign({}, f, { name: root + '/' + f.name }));
      const bytes = await C.zip(list, when), name = 'Raindown_' + tidy(placeName(p)).replace(/ /g, '_') + '_' + (set === 'all' ? 'all-rainfall' : 'IFD') + '.zip';
      save(bytes, name, 'application/zip'); step('pack', 'Downloaded ' + name, 'ok', list.length + ' files, ' + fmt(bytes.length / 1024, 0) + ' kB');
      results(o, summary, bytes, name); status(miss.length ? 'Downloaded, without some layers: see the note.' : 'Downloaded.', miss.length ? '' : 'ok');
    } catch (e) { step('pack', 'Something went wrong', 'err', e && e.message); status('The download could not be made: ' + ((e && e.message) || e) + '.', 'err'); }
    finally { st.busy = false; $('dl').disabled = !st.place || !C.inAus(st.place.lat, st.place.lon); }
  }
  function results(o, summary, bytes, name) {
    const F = S.facts(o), show = F.T.filter(t => t.group !== 'CCADJIFD'), cc = F.T.length - show.length, d = (t, m, a) => { const v = C.depthAt(t, m, a); return v == null ? '' : fmt(v, 1); };
    let h = '<table><tr><th>IFD table (mm)</th><th class="n">1 h 1%</th><th class="n">24 h 1%</th></tr>' + show.map(t => '<tr><td>' + esc(t.name) + '</td><td class="n">' + d(t, 60, 1) + '</td><td class="n">' + d(t, 1440, 1) + '</td></tr>').join('') + '</table>';
    const more = []; if (cc) more.push(cc + ' climate change adjusted IFD tables');
    if (o.set === 'all') { if (F.tp.code) more.push('temporal patterns ' + F.tp.code); if (F.L['Storm Initial Losses (mm)']) more.push('losses IL ' + F.L['Storm Initial Losses (mm)'] + ' mm, CL ' + F.L['Storm Continuing Losses (mm/h)'] + ' mm/h (rural)'); if (F.arf.Zone) more.push('ARF zone ' + F.arf.Zone); if (F.rr['River Name']) more.push(F.rr['River Name']); }
    if (more.length) h += '<p class="hint" style="margin:0 0 4px">Also: ' + esc(more.join(' · ')) + '.</p>';
    const dr = o.files.filter(f => /^DRAINS\//.test(f.name)).map(f => f.name.slice(7)); if (dr.length) h += '<p class="hint" style="margin:0 0 4px">For DRAINS: ' + esc(dr.join(' · ')) + '.</p>';
    if (o.coef && o.coef.missing.length < 7) h += '<div class="coefRes"><b>IFD coefficients</b> ' + (o.coef.fitted ? '<span class="hint">fitted by Raindown to the BoM 2016 depths (' + esc(C.FIT_NOTE) + '). Not BoM\'s published numbers: paste those in step 3 to use them instead.</span>' : '<span class="hint">BoM\'s own, as pasted in step 3.</span>')
      + '<div id="coefOut2"><div class="scroll"><table><tr>' + o.coef.rows[0].map(x => '<th>' + esc(x) + '</th>').join('') + '</tr>' + o.coef.rows.slice(1).map(r => '<tr>' + r.map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table></div></div>'
      + '<div class="acts"><button class="btn" type="button" id="coefCopy2">Copy for the sheet</button><span class="hint" id="coefMsg2">Pastes into the red Coefficient cell.</span></div></div>';
    if (o.missing.length) h += '<p class="note"><b>Not included:</b> ' + esc(o.missing.map(k => C.LAYERS[k].name).join('; ')) + '. ' + esc(o.missingWhy) + '</p>';
    h += '<div class="acts"><button class="btn" type="button" id="openSum">Open the summary</button><button class="btn" type="button" id="again">Download again</button></div>';
    $('res').innerHTML = h;
    $('openSum').onclick = () => { const u = URL.createObjectURL(new Blob([summary], { type: 'text/html' })), w = window.open(u, '_blank'); if (!w) save(summary, name.replace(/\.zip$/, '_summary.html'), 'text/html'); setTimeout(() => URL.revokeObjectURL(u), 60000); };
    $('again').onclick = () => save(bytes, name, 'application/zip');
    if ($('coefCopy2')) $('coefCopy2').onclick = () => copyText(o.coef.tsv, $('coefMsg2'));
  }
  // the relay or the Data Hub out of reach: the Data Hub's page in a new tab, saved as text, read from here
  function offerSaved(hubUrl, why) {
    $('res').innerHTML = '<div class="note err"><b>The Data Hub could not be reached from this page</b> (' + esc(why) + '). <a href="' + esc(hubUrl) + '" target="_blank" rel="noopener">Open its results in a new tab</a>, save that page as a text file (Ctrl + S), then build the download from it here' + (what() === 'all' ? ' (add the Point_ and Areal_ temporal pattern zips from the Data Hub too, if you have them)' : '') + '.'
      + '<div class="acts"><label class="btn" for="saved">Build from a saved file…</label><input id="saved" type="file" accept=".txt,.text,.zip,text/plain,application/zip" multiple hidden></div></div>';
    status('The Data Hub could not be reached: see the note.', 'err');
    $('saved').onchange = async () => {
      const fs = [...$('saved').files]; let raw = null; const zips = {};
      for (const f of fs) { if (/\.zip$/i.test(f.name)) { const m = /(Point|Areal)_/i.exec(f.name); if (m) zips[m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()] = new Uint8Array(await f.arrayBuffer()); } else raw = await f.text(); }
      if (!raw || !/\[STARTTXT\]/.test(raw)) return status('That is not a saved Data Hub results page: save its results as text (Ctrl + S) and pick that file.', 'err');
      const H = C.parseHub(raw); if (H.lat != null && st.place && Math.hypot(H.lat - st.place.lat, H.lon - st.place.lon) > 0.01) status('Note: the saved file is for ' + llText(H.lat, H.lon) + ', not the point on the map.', '');
      st.busy = false; await download({ raw, zips });
    };
  }
  $('dl').addEventListener('click', () => download());

  // ---------------------------------------------------------------- the BoM files and coefficients for DRAINS (saved from the Bureau's page by the user)
  const sameCell = (f, p) => p && f.info.lat != null && C.bomCell(f.info.lat, f.info.lon) === C.bomCell(p.lat, p.lon);
  function bomList() {
    $('bomList').innerHTML = st.bom.map((f, i) => { const here = sameCell(f, st.place); return '<li class="' + (here ? 'ok' : 'warn') + '"><i>' + (here ? '✓' : '!') + '</i><span>' + esc(f.name) + ' <small>' + esc(f.info.title) + (here ? '' : st.place ? ': for ' + f.info.lat + ', ' + f.info.lon + ', another BoM grid cell, so not included' : '') + '</small></span><button type="button" data-i="' + i + '" title="Remove">✕</button></li>'; }).join('');
  }
  async function addBom(list) {
    for (const f of list) {
      if (!/\.csv$/i.test(f.name)) { status(f.name + ' is not a CSV file from the BoM page.', 'err'); continue; }
      const bytes = new Uint8Array(await f.arrayBuffer()), info = C.bomCsv(new TextDecoder().decode(bytes));
      if (!info) { status(f.name + ' is not a design rainfall CSV saved from the BoM page.', 'err'); continue; }
      st.bom = st.bom.filter(b => b.name !== f.name).concat([{ name: f.name, bytes, info }]); status('');
    }
    bomList();
  }
  $('bomFiles').addEventListener('change', () => { addBom([...$('bomFiles').files]); $('bomFiles').value = ''; });
  const drop = $('bomDrop');
  ['dragenter', 'dragover'].forEach(k => drop.addEventListener(k, e => { e.preventDefault(); drop.classList.add('on'); }));
  ['dragleave', 'drop'].forEach(k => drop.addEventListener(k, e => { e.preventDefault(); drop.classList.remove('on'); }));
  drop.addEventListener('drop', e => addBom([...(e.dataTransfer && e.dataTransfer.files) || []]));
  $('bomList').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { st.bom.splice(+b.dataset.i, 1); bomList(); } });
  async function copyText(text, msg) {
    try { await navigator.clipboard.writeText(text); msg.textContent = 'Copied: paste it into the red Coefficient cell.'; }
    catch (e) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); const okc = document.execCommand && document.execCommand('copy'); ta.remove(); msg.textContent = okc ? 'Copied: paste it into the red Coefficient cell.' : 'The browser would not copy: the CSV is in the download.'; }
  }
  // coefficients carry no place: they belong to the BoM grid cell of the point they were pasted for
  const coefHere = () => !!st.coef && !!st.place && st.coefCell === C.bomCell(st.place.lat, st.place.lon);
  function coefWhere() { const n = $('coefWhere'); if (n) n.hidden = !st.coef || !st.place || coefHere(); }
  function coefShow() {
    const P = C.parseCoefficients($('coefIn').value), T = C.coefficientTable(P); st.coef = P.full.length ? T : null; st.coefCell = st.place ? C.bomCell(st.place.lat, st.place.lon) : null;
    if (!$('coefIn').value.trim()) { $('coefOut').innerHTML = ''; return; }
    if (!P.full.length) { $('coefOut').innerHTML = '<p class="note err">No coefficient table found: copy the table from its header row (63.2% … 1%, or 12EY … 0.2EY) to the C6 row.</p>'; return; }
    $('coefOut').innerHTML = '<div class="scroll"><table><tr>' + T.rows[0].map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' + T.rows.slice(1).map(r => '<tr>' + r.map((v, i) => '<td' + (i && !v ? ' class="miss"' : '') + '>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table></div>'
      + (T.missing.length ? '<p class="note">Still missing: ' + esc(T.missing.join(', ')) + (T.missing.some(k => /EY/.test(k)) ? '. Paste the Very Frequent coefficients too: DRAINS takes 0.5EY and 0.2EY from them, not 50% and 20%.' : '.') + '</p>' : '')
      + (P.notes.length ? '<p class="hint">' + esc(P.notes.join(' ')) + '</p>' : '')
      + '<p class="note" id="coefWhere" hidden>These coefficients were pasted for another point (another BoM grid cell), so they are not included. Paste the ones for this point.</p>'
      + '<div class="acts"><button class="btn" type="button" id="coefCopy">Copy for the sheet</button><span class="hint" id="coefMsg">Pastes into the red Coefficient cell; goes in the zip as DRAINS/IFD_coefficients.csv.</span></div>';
    coefWhere();
    $('coefCopy').onclick = () => copyText(T.tsv, $('coefMsg'));
  }
  $('coefIn').addEventListener('input', coefShow);

  // ---------------------------------------------------------------- a link with a place in it: ?lat=-27.47&lon=153.02 or ?q=address
  const u = new URLSearchParams(location.search);
  if (u.has('lat') && u.has('lon') && C.inAus(+u.get('lat'), +u.get('lon'))) setPlace({ lat: +u.get('lat'), lon: +u.get('lon'), from: 'typed' }, true);
  else if (u.get('q')) { $('q').value = u.get('q'); $('find').requestSubmit(); }
  if (u.get('what') === 'all') document.querySelector('input[name=what][value=all]').checked = true;
  window.__raindown = { setPlace, download, st };
})();
