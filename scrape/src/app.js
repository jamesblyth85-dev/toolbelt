// Scrape: a driveway or ramp long section checked for grades, changes of grade and the design car's ground clearance. The line can be drawn on
// the map: the ground levels along it come from the State's LiDAR model and the property boundary from the cadastre.
(function () {
  'use strict';
  const PR = window.Profile, S = window.Site, C = window.RaindownCore, $ = id => document.getElementById(id);
  const ITER = '__ITER__', MADE = 'Scrape v1.0 (iteration ' + ITER + ')', STORE = 'scrape.project';
  const DEM = 'https://spatial-img.information.qld.gov.au/arcgis/rest/services/Elevation/DEM_TimeSeries_AllUsers/ImageServer';
  const CAD = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/QSCF_LandParcelPropertyFramework/MapServer';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (v, d) => v == null || !isFinite(v) ? '' : (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const num = v => v === '' || v == null ? NaN : +v;
  const sgn = (v, d) => { const r = +(+v).toFixed(d); return (r > 0 ? '+' : r < 0 ? '−' : '') + fmt(Math.abs(r), d); };   // no "−0.000"
  const RKEYS = ['maxIn', 'maxOut', 'summit', 'sag', 'first6', 'longLen', 'maxLong', 'minSeg'];
  const fresh = () => ({ name: '', job: '', by: '', rule: 'bcc', R: Object.assign({}, PR.RULES.bcc), vehKey: 'B99', veh: Object.assign({}, PR.VEHICLES.B99), bnd: '',
    pts: [{ ch: 0, rl: '', note: 'Start (road)' }, { ch: '', rl: '', note: '' }], ground: null, ve: 'auto', nose: 1, pos: null });
  let P = fresh(), last = null;

  // ---------------------------------------------------------------- the rules and the car
  $('rule').innerHTML = Object.entries(PR.RULES).map(([k, r]) => '<option value="' + k + '">' + esc(r.name) + '</option>').join('') + '<option value="custom">Custom (as set below)</option>';
  function drawRules() {
    $('rule').value = P.rule; $('veh').value = P.vehKey; $('bnd').value = P.bnd;
    document.querySelectorAll('[data-r]').forEach(el => { const v = P.R[el.dataset.r]; el.value = v == null ? '' : v; });
    document.querySelectorAll('[data-v]').forEach(el => { const k = el.dataset.v, v = P.veh[k]; el.value = v == null ? '' : k === 'c' ? Math.round(v * 1000) : v; });
    $('vehBox').hidden = P.vehKey !== 'custom';
    $('ruleSrc').textContent = (P.rule !== 'custom' && PR.RULES[P.rule] ? PR.RULES[P.rule].src + ' ' : '') + 'Car: ' + (P.vehKey === 'custom' ? 'custom' : PR.VEHICLES[P.vehKey].name) + ', wheelbase ' + P.veh.wb + ' m, overhangs ' + P.veh.fo + ' m front and ' + P.veh.ro + ' m rear, ' + Math.round(P.veh.c * 1000) + ' mm under the body, ' + P.veh.af + '° and ' + P.veh.ar + '° at the ends (the ground clearance template).';
  }
  $('rule').addEventListener('change', () => { P.rule = $('rule').value; if (PR.RULES[P.rule]) { P.R = Object.assign({}, PR.RULES[P.rule]); if (P.vehKey !== 'custom') { P.vehKey = P.R.veh; P.veh = Object.assign({}, PR.VEHICLES[P.vehKey]); } } drawRules(); later(); });
  $('veh').addEventListener('change', () => { P.vehKey = $('veh').value; if (PR.VEHICLES[P.vehKey]) P.veh = Object.assign({}, PR.VEHICLES[P.vehKey]); drawRules(); later(); });
  document.querySelectorAll('[data-r]').forEach(el => el.addEventListener('input', () => { P.R[el.dataset.r] = el.value === '' ? null : +el.value; P.rule = 'custom'; $('rule').value = 'custom'; later(); }));
  document.querySelectorAll('[data-v]').forEach(el => el.addEventListener('input', () => { const k = el.dataset.v; P.veh[k] = el.value === '' ? P.veh[k] : k === 'c' ? +el.value / 1000 : +el.value; drawRules(); later(); }));
  $('bnd').addEventListener('input', () => { P.bnd = $('bnd').value; later(true); });
  for (const [id, f] of [['pName', 'name'], ['pJob', 'job'], ['pBy', 'by']]) $(id).addEventListener('input', () => { P[f] = $(id).value; keep(); });

  // ---------------------------------------------------------------- the design points
  const valid = () => PR.clean(P.pts.map(q => ({ ch: num(q.ch), rl: num(q.rl), note: q.note })));
  const groundAt = ch => { if (!P.ground || !P.ground.pts || P.ground.pts.length < 2) return null; const g = PR.clean(P.ground.pts); if (ch < g[0].ch - 0.5 || ch > g[g.length - 1].ch + 0.5) return null; return PR.levelFn(g)(ch); };
  function drawPts() {
    const b = num(P.bnd), h = ['<tr><th>#</th><th>Chainage (m)</th><th>Design RL (m)</th><th class="l">Note</th><th>Ground RL</th><th>Depth</th><th>Grade to next</th><th>Change here</th><th></th></tr>'];
    let bDone = !isFinite(b) || P.pts.some(q => Math.abs(num(q.ch) - b) < 0.005);
    P.pts.forEach((q, i) => {
      if (!bDone && isFinite(num(q.ch)) && num(q.ch) > b + 1e-9) { h.push('<tr class="bnd"><td></td><td>' + fmt(b, 2) + '</td><td data-bl></td><td class="l">Property boundary</td><td>' + fmt(groundAt(b), 3) + '</td><td></td><td></td><td></td><td></td></tr>'); bDone = true; }
      h.push('<tr data-i="' + i + '"><td>' + (i + 1) + '</td><td class="in-cell"><input class="in num" data-f="ch" type="number" step="0.01" value="' + esc(q.ch) + '"></td><td class="in-cell"><input class="in num" data-f="rl" type="number" step="0.001" value="' + esc(q.rl) + '"></td><td class="in-cell nt"><input class="in" data-f="note" value="' + esc(q.note || '') + '"></td><td data-gr></td><td data-dp></td><td class="g" data-g></td><td class="dg" data-dg></td><td><button class="x" type="button" data-rm="' + i + '" title="Remove"' + (P.pts.length < 3 ? ' disabled' : '') + '>✕</button></td></tr>');
    });
    if (!bDone && isFinite(b)) h.push('<tr class="bnd"><td></td><td>' + fmt(b, 2) + '</td><td data-bl></td><td class="l">Property boundary</td><td>' + fmt(groundAt(b), 3) + '</td><td></td><td></td><td></td><td></td></tr>');
    $('pts').innerHTML = h.join(''); fillPts();
  }
  // the computed columns, without redrawing the inputs (so typing is not interrupted)
  function fillPts() {
    const K = last && last.K, segs = K ? K.segs : [], verts = K ? K.verts : [], R = P.R;
    document.querySelectorAll('#pts tr[data-i]').forEach(tr => {
      const q = P.pts[+tr.dataset.i], ch = num(q.ch), rl = num(q.rl), gr = isFinite(ch) ? groundAt(ch) : null;
      tr.querySelector('[data-gr]').textContent = gr == null ? '' : fmt(gr, 3);
      tr.querySelector('[data-dp]').textContent = gr == null || !isFinite(rl) ? '' : sgn(rl - gr, 3);
      const s = segs.find(x => Math.abs(x.ch0 - ch) < 1e-9), v = verts.find(x => Math.abs(x.ch - ch) < 1e-9), g = tr.querySelector('[data-g]'), d = tr.querySelector('[data-dg]');
      g.innerHTML = s ? (s.g >= 0 ? '+' : '−') + fmt(Math.abs(s.g), 2) + '% <span class="muted">' + PR.ratio(s.g) + '</span>' : ''; g.className = 'g' + (s ? (s.ok && !s.short ? '' : ' bad') : '');
      g.title = s && s.lim != null ? 'at most ' + s.lim + '% (' + s.why + ')' : '';
      d.textContent = v ? (v.dg >= 0 ? '+' : '−') + fmt(Math.abs(v.dg), 2) + '% ' + (v.kind === 'sag' ? 'dip' : 'crest') : ''; d.className = 'dg' + (v ? (v.ok ? ' okc' : ' bad') : '');
      d.title = v && v.lim != null ? 'at most ' + v.lim + '% at a ' + (v.kind === 'sag' ? 'dip' : 'crest') : '';
    });
    const bl = document.querySelector('#pts [data-bl]'), b = num(P.bnd); if (bl) { const p = valid(); bl.textContent = p.length > 1 && isFinite(b) ? fmt(PR.levelFn(p)(b), 3) : ''; }
    void R;
  }
  $('pts').addEventListener('input', e => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; P.pts[+tr.dataset.i][e.target.dataset.f] = e.target.value; later(); });
  $('pts').addEventListener('change', e => { if (e.target.dataset.f === 'ch') { sortPts(); drawPts(); } });
  $('pts').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { P.pts.splice(+b.dataset.rm, 1); drawPts(); later(); } });
  function sortPts() { P.pts.sort((a, b) => (isFinite(num(a.ch)) ? num(a.ch) : 1e9) - (isFinite(num(b.ch)) ? num(b.ch) : 1e9)); }
  $('addPt').addEventListener('click', () => { const p = valid(), l = p[p.length - 1]; P.pts.push({ ch: l ? +(l.ch + 2).toFixed(2) : 0, rl: l ? l.rl : '', note: '' }); drawPts(); later(); const r = $('pts').querySelectorAll('tr[data-i]'); r[r.length - 1].querySelector('[data-f=rl]').focus(); });
  $('addSeg').addEventListener('click', () => {
    const L = num($('addLen').value), g = num($('addG').value), p = valid(); if (!(L > 0) || !isFinite(g)) { $('ptsMsg').textContent = 'Give the new grade\'s length (m) and grade (%, negative falling).'; return; }
    const l = p[p.length - 1] || { ch: 0, rl: 0 }; P.pts = P.pts.filter(q => isFinite(num(q.ch)) && isFinite(num(q.rl))); if (!P.pts.length) P.pts.push({ ch: 0, rl: 0, note: 'Start (road)' });
    P.pts.push({ ch: +(l.ch + L).toFixed(3), rl: +(l.rl + L * g / 100).toFixed(3), note: '' }); drawPts(); later();
  });
  $('fix').addEventListener('click', () => {
    const p = valid(); if (p.length < 3) { $('ptsMsg').textContent = 'There is no change of grade to fix yet.'; return; }
    const T = PR.transitions(p, P.R); P.pts = T.pts.map(q => ({ ch: q.ch, rl: q.rl, note: q.note || '' }));
    $('ptsMsg').textContent = (T.fixed.length ? 'Transitions (' + (P.R.trans || 2) + ' m each) at ch ' + T.fixed.map(c => fmt(c, 2)).join(', ') + '.' : 'Every change of grade is within the rules already.') + (T.noRoom.length ? ' No room for them at ch ' + T.noRoom.map(c => fmt(c, 2)).join(', ') + ': move the points apart.' : '') + ' Check the car again below: transitions don\'t always stop it scraping.';
    drawPts(); later();
  });

  // ---------------------------------------------------------------- paste (design points or ground levels)
  let pasteFor = 'pts';
  function parsePaste(t) {
    const out = []; for (const line of String(t || '').split(/\r?\n/)) { const c = line.trim().split(/\t|,|;|\s+/).filter(Boolean); if (c.length < 2) continue; const ch = parseFloat(c[0]), rl = parseFloat(c[1]); if (!isFinite(ch) || !isFinite(rl)) continue; out.push({ ch, rl, note: c.slice(2).join(' ') }); }
    return out;
  }
  function openPaste(f) { pasteFor = f; $('pasteTitle').textContent = f === 'pts' ? 'Paste the design points' : 'Paste the ground levels'; $('pasteIn').value = ''; $('pasteMsg').textContent = ''; $('pasteDlg').showModal(); }
  $('pastePts').addEventListener('click', () => openPaste('pts')); $('groundPaste').addEventListener('click', () => openPaste('ground'));
  $('pasteIn').addEventListener('input', () => { const n = parsePaste($('pasteIn').value).length; $('pasteMsg').textContent = n ? n + ' points read.' : 'No points read yet: each line a chainage and a level.'; });
  $('pasteCancel').addEventListener('click', () => $('pasteDlg').close());
  $('pasteOk').addEventListener('click', () => {
    const r = parsePaste($('pasteIn').value); if (r.length < 2) { $('pasteMsg').textContent = 'At least two points, each a chainage and a level.'; return; }
    $('pasteDlg').close();
    if (pasteFor === 'pts') { P.pts = PR.clean(r).map(q => ({ ch: q.ch, rl: q.rl, note: q.note || '' })); drawPts(); }
    else { P.ground = { pts: PR.clean(r).map(q => ({ ch: q.ch, rl: q.rl })), from: 'pasted' }; groundInfo(); drawPts(); }
    later();
  });
  $('groundClear').addEventListener('click', () => { P.ground = null; groundInfo(); drawPts(); later(); });
  $('fromGround').addEventListener('click', () => {
    const G = P.ground; if (!G || !G.pts || G.pts.length < 2) { $('ptsMsg').textContent = 'No ground levels yet: draw the line on the map (Queensland) or paste them.'; return; }
    const g = PR.clean(G.pts), f = PR.levelFn(g), a = g[0].ch, e = g[g.length - 1].ch, b = num(P.bnd), r3 = v => +v.toFixed(3);
    P.pts = [{ ch: r3(a), rl: r3(f(a)), note: 'Start (road)' }].concat(isFinite(b) && b > a + 0.5 && b < e - 0.5 ? [{ ch: r3(b), rl: r3(f(b)), note: 'Property boundary' }] : [], [{ ch: r3(e), rl: r3(f(e)), note: 'End (garage)' }]);
    $('ptsMsg').textContent = 'A start: the ground at the road, the boundary and the end. Now set the levels you want (the garage floor, the boundary) and add points or grades.'; drawPts(); later();
  });

  // ---------------------------------------------------------------- the line on the map, the LiDAR levels and the boundary
  const map = S.map, LN = { a: null, b: null, drawing: false, layer: L.layerGroup().addTo(map), seq: 0 };
  const mk = t => L.divIcon({ className: '', html: '<div class="lmark">' + t + '</div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  function drawLine() {
    LN.layer.clearLayers(); if (!LN.a) return;
    const ma = L.marker(LN.a, { icon: mk('S'), draggable: true, title: 'The start (the road): drag to move' }).addTo(LN.layer);
    ma.on('dragend', () => { LN.a = ma.getLatLng(); drawLine(); fetchGround(); });
    if (!LN.b) return;
    L.polyline([LN.a, LN.b], { color: '#a4532c', weight: 4, opacity: 0.95 }).addTo(LN.layer);
    const mb = L.marker(LN.b, { icon: mk('E'), draggable: true, title: 'The end (the garage): drag to move' }).addTo(LN.layer);
    mb.on('dragend', () => { LN.b = mb.getLatLng(); drawLine(); fetchGround(); });
    if (P.ground && P.ground.lotRing) L.polygon(P.ground.lotRing, { color: '#000', weight: 1.5, fill: false, dashArray: '4 4' }).addTo(LN.layer);
    if (P.ground && P.ground.bndLL) L.circleMarker(P.ground.bndLL, { radius: 6, color: '#000', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindTooltip('Property boundary, ch ' + fmt(P.ground.bnd, 2)).addTo(LN.layer);
  }
  $('drawBtn').addEventListener('click', () => { LN.drawing = true; LN.a = LN.b = null; drawLine(); document.body.classList.add('drawing'); $('lineMsg').textContent = 'Click where the driveway starts: the road, the channel or the kerb.'; });
  $('clearLine').addEventListener('click', () => { LN.drawing = false; LN.a = LN.b = null; document.body.classList.remove('drawing'); drawLine(); if (P.ground && P.ground.from === 'LiDAR') { P.ground = null; groundInfo(); drawPts(); later(); } $('lineMsg').textContent = 'Press Draw, then click the start and the end of the driveway.'; });
  S.onMapClick = e => {
    if (!LN.drawing) return false;
    if (!LN.a) { LN.a = e.latlng; drawLine(); $('lineMsg').textContent = 'Now click where it ends: the garage floor or the parking space.'; return true; }
    LN.b = e.latlng; LN.drawing = false; document.body.classList.remove('drawing'); drawLine(); fetchGround(); return true;
  };
  async function getJSON(url, prm, ms) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms || 25000);
    try { const r = await fetch(url + '?' + new URLSearchParams(prm).toString(), { signal: ac.signal }); if (!r.ok) throw new Error('it answered ' + r.status); const j = await r.json(); if (j && j.error) throw new Error(j.error.message || 'an error'); return j; }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'no answer in time' : e.message); } finally { clearTimeout(to); }
  }
  // where the line A to B (grid metres) crosses a lot's rings: the last crossing before B (the line runs from the road into the lot)
  function crossing(A, B, rings) {
    let best = null; const dx = B[0] - A[0], dy = B[1] - A[1];
    for (const r of rings) for (let i = 0; i < r.length - 1; i++) {
      const p = r[i], q = r[i + 1], ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue;
      const t = ((p[0] - A[0]) * ey - (p[1] - A[1]) * ex) / den, s = ((p[0] - A[0]) * dy - (p[1] - A[1]) * dx) / den;
      if (t > 1e-6 && t < 1 - 1e-6 && s >= -1e-9 && s <= 1 + 1e-9 && (best == null || t > best)) best = t;
    }
    return best;
  }
  async function fetchGround() {
    if (!LN.a || !LN.b) return; const my = ++LN.seq, a = LN.a, b = LN.b;
    if (!C.inQld(a.lat, a.lng) || !C.inQld(b.lat, b.lng)) { $('groundMsg').textContent = 'The LiDAR levels and lot boundaries are for Queensland: paste the ground levels instead.'; return; }
    const A = C.tmFwd(a.lat, a.lng), z = A[2], B = C.tmFwd(b.lat, b.lng, z), wkid = 7800 + z, len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (len < 1) { $('groundMsg').textContent = 'The line is under a metre long: draw it again.'; return; }
    if (len > 300) { $('groundMsg').textContent = 'The line is ' + fmt(len, 0) + ' m long: keep it under 300 m.'; return; }
    $('groundMsg').innerHTML = '<span class="spin"></span>Reading the LiDAR levels along the line (' + fmt(len, 1) + ' m)…';
    const sd = Math.max(0.25, len / 300), ux = (B[0] - A[0]) / len, uy = (B[1] - A[1]) / len, Bx = [B[0] + ux * sd * 2, B[1] + uy * sd * 2];
    try {
      const j = await getJSON(DEM + '/getSamples', { geometry: JSON.stringify({ paths: [[[A[0], A[1]], Bx]], spatialReference: { wkid } }), geometryType: 'esriGeometryPolyline', sampleDistance: String(sd), returnFirstValueOnly: 'true', interpolation: 'RSP_BilinearInterpolation', outFields: '', f: 'json' });
      if (my !== LN.seq) return;
      const sm = (j.samples || []).map(s => ({ ch: Math.hypot(s.location.x - A[0], s.location.y - A[1]), rl: parseFloat(s.value), raster: s.rasterId, res: s.resolution })).filter(s => isFinite(s.rl) && s.rl > -100 && s.ch <= len + sd + 1e-6).sort((p, q) => p.ch - q.ch);
      if (sm.length < 2) throw new Error('no levels came back for the line');
      const f = PR.levelFn(sm), pts = sm.filter(s => s.ch < len - 1e-6).map(s => ({ ch: +s.ch.toFixed(3), rl: +s.rl.toFixed(3) })); pts.push({ ch: +len.toFixed(3), rl: +f(len).toFixed(3) });
      const raster = sm[Math.floor(sm.length / 2)].raster;
      let survey = '', cell = null; try { const s2 = await getJSON(DEM + '/query', { objectIds: String(raster), outFields: 'name,year,title,res_value', returnGeometry: 'false', f: 'json' }, 12000); const at = ((s2.features || [])[0] || {}).attributes || {}, tt = at.title || at.name || ''; survey = tt + (at.year && tt.indexOf(String(at.year)) < 0 ? ' (' + at.year + ')' : ''); if (at.res_value > 0) cell = +at.res_value; } catch (e) { /* the survey name is a nicety */ }
      // the lot at the end of the line, and where the line enters it
      let bnd = null, lot = '', lotRing = null, bndLL = null;
      try {
        const q = await getJSON(CAD + '/120/query', { geometry: JSON.stringify({ x: b.lng, y: b.lat, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'lotplan,locality', returnGeometry: 'true', outSR: String(wkid), f: 'json' }, 15000);
        const ft = (q.features || [])[0]; if (ft && ft.geometry && ft.geometry.rings) { lot = (ft.attributes || {}).lotplan || ''; const t = crossing(A, B, ft.geometry.rings); if (t != null) { bnd = t * len; bndLL = [a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]; } }
        const q2 = await getJSON(CAD + '/120/query', { geometry: JSON.stringify({ x: b.lng, y: b.lat, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'lotplan', returnGeometry: 'true', outSR: '4326', f: 'json' }, 15000);
        const f2 = (q2.features || [])[0]; if (f2 && f2.geometry) lotRing = f2.geometry.rings.map(r => r.map(c => [c[1], c[0]]));
      } catch (e) { /* no boundary: the user can type it */ }
      if (my !== LN.seq) return;
      P.ground = { pts, from: 'LiDAR', survey, res: cell, len, line: { a: [a.lat, a.lng], b: [b.lat, b.lng] }, lot, bnd, bndLL, lotRing };
      if (bnd != null) { P.bnd = +bnd.toFixed(2); $('bnd').value = P.bnd; }
      groundInfo(); drawLine(); drawPts(); later();
      $('lineMsg').textContent = 'Line ' + fmt(len, 2) + ' m. Drag either end to move it.';
    } catch (e) { if (my === LN.seq) $('groundMsg').textContent = 'The LiDAR levels could not be read (' + e.message + '). Paste the ground levels instead.'; }
  }
  function groundInfo() {
    const G = P.ground; if (!G) { $('groundInfo').innerHTML = ''; $('groundMsg').textContent = 'Draw the line and the ground levels along it come from the State\'s LiDAR, and the property boundary from the cadastre (Queensland). Or paste a ground profile.'; return; }
    const g = PR.clean(G.pts), rows = [['From', G.from === 'LiDAR' ? 'State LiDAR model' + (G.survey ? ': ' + esc(G.survey) : '') + (G.res ? ', ' + fmt(G.res, 1) + ' m cells' : '') : 'pasted'], ['Length', fmt(g[g.length - 1].ch - g[0].ch, 2) + ' m, ' + g.length + ' levels'], ['Levels', fmt(g[0].rl, 2) + ' at the start, ' + fmt(g[g.length - 1].rl, 2) + ' at the end']];
    if (G.from === 'LiDAR') rows.push(['Boundary', G.bnd != null ? 'ch ' + fmt(G.bnd, 2) + (G.lot ? ' (lot ' + esc(G.lot) + ')' : '') : 'not found: type it in step 3']);
    $('groundInfo').innerHTML = '<dl class="kv">' + rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl>';
    $('groundMsg').textContent = G.from === 'LiDAR' ? 'The ground along the line (dashed on the long section). LiDAR is accurate to about 0.1 to 0.3 m and misses kerbs and edges: survey the levels for the design.' : 'The pasted ground (dashed on the long section).';
  }

  // ---------------------------------------------------------------- the check
  let timer = null;
  function later(redraw) { clearTimeout(timer); timer = setTimeout(() => { if (redraw) drawPts(); run(); }, 150); keep(); }
  function run() {
    keep(); const p = valid();
    if (p.length < 2) { last = null; fillPts(); $('out').innerHTML = '<p class="hint">Put in at least two points (a chainage and a level each) and the check appears here.</p>'; return; }
    const K = PR.check(p, P.R, P.veh, P.bnd); last = { K, p }; fillPts(); P.pos = null;   // a changed profile: the car goes back to its tightest spot
    const gf = K.fails.filter(f => f.kind !== 'change'), cf = K.fails.filter(f => f.kind === 'change'), dIn = K.drive.in, dOut = K.drive.out;
    const card = (title, ok, big, small) => '<div class="' + (ok ? 'good' : 'bad') + '"><small>' + title + '</small><b>' + big + '</b><small>' + small + '</small></div>';
    const carTxt = d => { const w = d.parts[d.worst]; return d.scrapes ? 'Scrapes' : w ? (d.worst === 'belly' ? fmt(w.margin * 1000, 0) + ' mm clear' : fmt(w.margin, 1) + '° to spare') : ''; };
    const carSmall = d => { const w = d.parts[d.worst]; return w ? ({ belly: 'under the body', front: 'under the front', rear: 'under the back' })[d.worst] + ' at ch ' + fmt(w.ch, 2) : ''; };
    let h = '<div class="sum">' + card('Grades', !gf.length, gf.length ? gf.length + ' over' : 'All within', K.segs.length + ' grades checked') + card('Changes of grade', !cf.length, cf.length ? cf.length + ' too sharp' : 'All within', K.verts.length + ' changes')
      + card('Car, nose into the property', !dIn.scrapes, carTxt(dIn), carSmall(dIn)) + card('Car, nose to the road', !dOut.scrapes, carTxt(dOut), carSmall(dOut)) + '</div>';
    const scr = []; for (const d of [dIn, dOut]) for (const k of ['belly', 'front', 'rear']) { const w = d.parts[k]; if (w && w.scrapes) scr.push((d.nose > 0 ? 'Nose in' : 'Nose out') + ': ' + ({ belly: 'the body scrapes by ' + fmt(-w.margin * 1000, 0) + ' mm', front: 'the front overhang scrapes (' + fmt(-w.margin, 1) + '° short)', rear: 'the back overhang scrapes (' + fmt(-w.margin, 1) + '° short)' })[k] + ' at ch ' + fmt(w.ch, 2)); }
    h += K.fails.length || scr.length ? '<ul class="fails">' + K.fails.map(f => '<li class="e">' + esc(f.text) + '</li>').join('') + scr.map(t => '<li class="e">' + esc(t) + '</li>').join('') + '</ul>' : '<p class="note ok">Every grade and change of grade is within the rules, and the ' + esc(P.vehKey === 'custom' ? 'design car' : P.vehKey + ' car') + ' clears the profile both ways.</p>';
    h += '<div class="drivebar"><div class="tabs" id="noseTabs"><button type="button" data-n="1"' + (P.nose > 0 ? ' class="on"' : '') + '>Nose in</button><button type="button" data-n="-1"' + (P.nose < 0 ? ' class="on"' : '') + '>Nose out</button></div>'
      + '<input type="range" id="pos" min="0" max="1000" step="1" aria-label="Move the car along the driveway"><button class="btn sm" type="button" id="tight">Tightest spot</button>'
      + '<label class="small muted">Vertical scale <select class="in" id="ve" style="width:auto;display:inline-block"><option value="auto">auto</option><option value="1">1:1</option><option value="2">×2</option><option value="5">×5</option><option value="10">×10</option></select></label></div><div class="now" id="now"></div>';
    h += '<div id="ls"></div><h3 class="small" style="margin:10px 0 2px;text-transform:uppercase;letter-spacing:.05em">Clearance as the car drives it</h3><div id="trace"></div>';
    $('out').innerHTML = h;
    $('ve').value = P.ve;
    $('noseTabs').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; P.nose = +b.dataset.n; P.pos = null; $('noseTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); setPos(); keep(); });
    $('pos').addEventListener('input', () => { const d = cur(); P.pos = d.trace[Math.round(+$('pos').value / 1000 * (d.trace.length - 1))].rear; draw(); keep(); });
    $('tight').addEventListener('click', () => { P.pos = null; setPos(); });
    $('ve').addEventListener('change', () => { P.ve = $('ve').value; draw(); keep(); });
    setPos();
  }
  const cur = () => P.nose > 0 ? last.K.drive.in : last.K.drive.out;
  // the car at the tightest spot unless moved
  function setPos() { const d = cur(); if (P.pos == null) { const w = d.parts[d.worst]; P.pos = w ? w.rear : d.trace[0].rear; } const i = nearestI(d, P.pos); $('pos').value = Math.round(i / Math.max(1, d.trace.length - 1) * 1000); draw(); }
  const nearestI = (d, x) => { let bi = 0, bd = Infinity; d.trace.forEach((t, i) => { const e = Math.abs(t.rear - x); if (e < bd) { bd = e; bi = i; } }); return bi; };
  function draw() {
    if (!last) return; const d = cur(), t = d.trace[nearestI(d, P.pos)];
    $('ls').innerHTML = lsSvg({ w: 980, pose: PR.pose(last.p, P.veh, P.nose, t.rear), t });
    $('now').innerHTML = 'Car at ch ' + fmt(Math.min(t.rear, t.front), 2) + ' to ' + fmt(Math.max(t.rear, t.front), 2) + ' (wheels): under the body <b>' + fmt(t.belly * 1000, 0) + ' mm</b>, front <b>' + fmt(t.frontM, 1) + '°</b>, back <b>' + fmt(t.rearM, 1) + '°</b> to spare' + (t.belly < -1e-4 || t.frontM < -1e-4 || t.rearM < -1e-4 ? ' <b style="color:var(--err)">scrapes</b>' : '');
    $('trace').innerHTML = traceSvg(d, t, 980, 170);
  }

  // ---------------------------------------------------------------- the long section (SVG)
  let clipN = 0;
  function lsSvg(o) {
    const p = last.p, K = last.K, G = P.ground && P.ground.pts ? PR.clean(P.ground.pts) : [], W = o.w || 980, m = { l: 68, r: 16, t: 16, b: 160 };
    const xs = p.map(q => q.ch).concat(G.map(q => q.ch)), ys = p.map(q => q.rl).concat(G.map(q => q.rl)); if (o.pose) for (const q of o.pose.body.concat(o.pose.under)) { ys.push(q[1]); }
    const x0 = Math.min(...p.map(q => q.ch)) - 1.5, x1 = Math.max(...p.map(q => q.ch)) + 1.5, pw = W - m.l - m.r, sx = pw / (x1 - x0);
    let y0 = Math.min(...ys) - 0.3, y1 = Math.max(...ys) + 0.3; const span = Math.max(y1 - y0, 0.5);
    let ve = P.ve === 'auto' || !(+P.ve > 0) ? [1, 2, 5, 10, 20].find(v => span * sx * v >= 160) || 20 : +P.ve; if (P.ve === 'auto') { while (ve > 1 && span * sx * ve > 340) ve = [1, 2, 5, 10, 20][[1, 2, 5, 10, 20].indexOf(ve) - 1]; }
    const sy = sx * ve, ph = Math.max(140, span * sy), H = m.t + ph + m.b; y1 = y0 + ph / sy;
    const X = x => m.l + (x - x0) * sx, Y = y => m.t + (y1 - y) * sy, pl = a => a.map((q, i) => (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1)).join('');
    const nice = v => { const e = Math.pow(10, Math.floor(Math.log10(v))), r = v / e; return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * e; };
    const cid = 'lsclip' + (++clipN); let g = '<defs><clipPath id="' + cid + '"><rect x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '"/></clipPath></defs>';
    const yst = nice((y1 - y0) / 6), xst = nice((x1 - x0) / 12);
    for (let y = Math.ceil(y0 / yst) * yst; y <= y1 + 1e-9; y += yst) g += '<line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + Y(y) + '" y2="' + Y(y) + '" stroke="#e6e6e6"/><text x="' + (m.l - 5) + '" y="' + (Y(y) + 4) + '" text-anchor="end">' + fmt(y, yst < 0.1 ? 2 : yst < 1 ? 1 : 0) + '</text>';
    for (let x = Math.ceil(x0 / xst) * xst; x <= x1 + 1e-9; x += xst) g += '<line x1="' + X(x) + '" x2="' + X(x) + '" y1="' + m.t + '" y2="' + (m.t + ph) + '" stroke="#f0f0f0"/>';
    g += '<rect x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#000"/>';
    const b = num(P.bnd); if (isFinite(b) && b > x0 && b < x1) g += '<line x1="' + X(b) + '" x2="' + X(b) + '" y1="' + m.t + '" y2="' + (m.t + ph) + '" stroke="#000" stroke-dasharray="6 4"/><text x="' + (X(b) + 4) + '" y="' + (m.t + 12) + '">Property boundary</text>';
    g += '<g clip-path="url(#' + cid + ')">';
    if (G.length > 1) g += '<path d="' + pl(G.map(q => [q.ch, q.rl])) + '" fill="none" stroke="#8a6d4b" stroke-width="1.5" stroke-dasharray="5 4"/>';
    if (o.pose) { const ps = o.pose; g += '<path d="' + pl(ps.body) + 'Z" fill="#a4532c" fill-opacity=".12" stroke="#a4532c" stroke-width="1.2"/><path d="' + pl(ps.under) + '" fill="none" stroke="#a4532c" stroke-width="1.8"/>'
      + ps.wheels.map(q => { const r = Math.max(3, 0.33 * sx); return '<circle cx="' + X(q[0]) + '" cy="' + (Y(q[1]) - r) + '" r="' + r + '" fill="#fff" fill-opacity=".85" stroke="#000" stroke-width="1.5"/>'; }).join(''); }
    g += '<path d="' + pl(p.map(q => [q.ch, q.rl])) + '" fill="none" stroke="#000" stroke-width="2.4"/>' + p.map(q => '<circle cx="' + X(q.ch) + '" cy="' + Y(q.rl) + '" r="3" fill="#000"/>').join('') + '</g>';
    // grades along each grade, changes under each point
    for (const s of K.segs) { const xm = (s.ch0 + s.ch1) / 2, ym = (s.rl0 + s.rl1) / 2, ang = -Math.atan2((s.rl1 - s.rl0) * sy, (s.ch1 - s.ch0) * sx) * 180 / Math.PI, wpx = (s.ch1 - s.ch0) * sx;
      if (wpx > 34) g += '<text x="' + X(xm) + '" y="' + (Y(ym) - 7) + '" text-anchor="middle" transform="rotate(' + ang.toFixed(1) + ' ' + X(xm) + ' ' + (Y(ym) - 7) + ')" fill="' + (s.ok && !s.short ? '#000' : '#b3261e') + '" font-weight="700">' + (s.g >= 0 ? '+' : '−') + fmt(Math.abs(s.g), 1) + '%' + (wpx > 80 ? ' (' + PR.ratio(s.g) + ')' : '') + '</text>'; }
    for (const v of K.verts) if (!v.ok) g += '<text x="' + X(v.ch) + '" y="' + (Y(v.rl) + 16) + '" text-anchor="middle" fill="#b3261e" font-weight="700">Δ' + fmt(Math.abs(v.dg), 1) + '%</text>';
    // the band: chainage and levels at each point, written up the page in three rows
    const by = m.t + ph, RH = 46, rows3 = [['Ch', 0], ['Design RL', 1], ['Ground RL', 2]];
    for (const [t, k] of rows3) g += '<line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + (by + RH * (k + 1)) + '" y2="' + (by + RH * (k + 1)) + '" stroke="#ccc"/><text x="' + (m.l - 5) + '" y="' + (by + RH * k + RH / 2 + 4) + '" text-anchor="end" font-weight="700" font-size="11">' + t + '</text>';
    let lastX = -1e9; for (const q of p) { const xx = X(q.ch); if (xx - lastX < 13) continue; lastX = xx; const gr = groundAt(q.ch), cell = (k, txt, col) => '<text transform="translate(' + (xx + 4) + ' ' + (by + RH * k + RH / 2) + ') rotate(-90)" text-anchor="middle" font-size="10.5"' + (col ? ' fill="' + col + '"' : '') + '>' + txt + '</text>';
      g += '<line x1="' + xx + '" x2="' + xx + '" y1="' + by + '" y2="' + (by + 6) + '" stroke="#000"/>' + cell(0, fmt(q.ch, 2)) + cell(1, fmt(q.rl, 3)) + (gr != null ? cell(2, fmt(gr, 3), '#8a6d4b') : ''); }
    g += '<text x="' + (m.l + pw) + '" y="' + (H - 2) + '" text-anchor="end" font-size="10.5" fill="#555">Vertical scale ' + (ve === 1 ? 'true' : '×' + ve) + '. ' + (G.length > 1 ? 'Dashed: the ground. ' : '') + 'The ' + (P.vehKey === 'custom' ? 'design' : P.vehKey) + ' car, ' + (P.nose > 0 ? 'nose into the property' : 'nose to the road') + '.</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H.toFixed(0) + '" xmlns="http://www.w3.org/2000/svg" font-family="Arial Narrow, Arial, sans-serif" font-size="12">' + g + '</svg>';
  }
  function traceSvg(d, t, W, H) {
    const m = { l: 58, r: 50, t: 10, b: 26 }, pw = W - m.l - m.r, ph = H - m.t - m.b, tr = d.trace, mid = q => (q.rear + q.front) / 2;
    const xs = tr.map(mid), x0 = Math.min(...xs), x1 = Math.max(...xs), bm = tr.map(q => q.belly * 1000), am = tr.flatMap(q => [q.frontM, q.rearM]);
    let b0 = Math.min(0, ...bm) - 10, b1 = Math.max(...bm) + 10, a0 = Math.min(0, ...am) - 1, a1 = Math.max(...am) + 1;
    { const f = Math.max(-b0 / (b1 - b0), -a0 / (a1 - a0)); b0 = -f * b1 / (1 - f); a0 = -f * a1 / (1 - f); }   // nil clearance at the same height on both scales: below the red line, it scrapes
    const X = x => m.l + (x - x0) / (x1 - x0 || 1) * pw, YB = v => m.t + ph - (v - b0) / (b1 - b0) * ph, YA = v => m.t + ph - (v - a0) / (a1 - a0) * ph;
    const line = (f, Yf) => tr.map((q, i) => (i ? 'L' : 'M') + X(mid(q)).toFixed(1) + ' ' + Yf(f(q)).toFixed(1)).join('');
    let g = '<rect x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#000"/><line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + YB(0) + '" y2="' + YB(0) + '" stroke="#b3261e" stroke-dasharray="5 4"/>';
    g += '<path d="' + line(q => q.belly * 1000, YB) + '" fill="none" stroke="#000" stroke-width="2"/><path d="' + line(q => q.frontM, YA) + '" fill="none" stroke="#a4532c" stroke-width="1.5"/><path d="' + line(q => q.rearM, YA) + '" fill="none" stroke="#3b6ea5" stroke-width="1.5"/>';
    g += '<line x1="' + X(mid(t)) + '" x2="' + X(mid(t)) + '" y1="' + m.t + '" y2="' + (m.t + ph) + '" stroke="#555" stroke-dasharray="2 3"/>';
    g += '<text x="' + (m.l - 5) + '" y="' + (YB(b1) + 10) + '" text-anchor="end">' + fmt(b1, 0) + '</text><text x="' + (m.l - 5) + '" y="' + (YB(0) + 4) + '" text-anchor="end">0</text>' + (YB(0) - YB(b0) > 14 ? '<text x="' + (m.l - 5) + '" y="' + (YB(b0)) + '" text-anchor="end">' + fmt(b0, 0) + '</text>' : '')
      + '<text x="' + (m.l + pw + 5) + '" y="' + (YA(a1) + 10) + '" fill="#a4532c">' + fmt(a1, 0) + '°</text><text x="' + (m.l + pw + 5) + '" y="' + (YA(0) + 4) + '" fill="#a4532c">0°</text>'
      + '<text x="' + m.l + '" y="' + (H - 6) + '">ch ' + fmt(x0, 1) + '</text><text x="' + (m.l + pw) + '" y="' + (H - 6) + '" text-anchor="end">ch ' + fmt(x1, 1) + ' (the middle of the car)</text>'
      + '<text x="' + (m.l + pw / 2) + '" y="' + (H - 6) + '" text-anchor="middle"><tspan font-weight="700">Under the body (mm)</tspan>  <tspan fill="#a4532c">front</tspan> and <tspan fill="#3b6ea5">back</tspan> overhangs (degrees to spare); below the red line it scrapes</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" font-family="Arial Narrow, Arial, sans-serif" font-size="12">' + g + '</svg>';
  }

  // ---------------------------------------------------------------- CSV, print
  const q = v => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const tidy = s => String(s || '').replace(/[^A-Za-z0-9 .-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).replace(/ /g, '_') || 'driveway';
  function save(text, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000); }
  function rows() {
    const K = last.K, R = [['Point', 'Chainage (m)', 'Design RL (m)', 'Ground RL (m)', 'Depth (m)', 'Grade to next (%)', 'Grade to next (1:x)', 'Change of grade here (%)', 'Note']];
    last.p.forEach((pt, i) => { const s = K.segs[i], v = K.verts.find(x => x.i === i), gr = groundAt(pt.ch); R.push([i + 1, pt.ch.toFixed(2), pt.rl.toFixed(3), gr == null ? '' : gr.toFixed(3), gr == null ? '' : (Math.abs(pt.rl - gr) < 5e-4 ? 0 : pt.rl - gr).toFixed(3), s ? s.g.toFixed(2) : '', s ? PR.ratio(s.g) : '', v ? v.dg.toFixed(2) + ' ' + (v.kind === 'sag' ? 'dip' : 'crest') + (v.ok ? '' : ' (over)') : '', pt.note || '']); });
    return R;
  }
  $('csv').addEventListener('click', () => { if (!last) return; const site = S.now().place || {}; save([['Scrape: driveway profile'], ['Project', P.name], ['Site', site.label || ''], ['Rules', P.rule === 'custom' ? 'custom' : PR.RULES[P.rule].name], ['Car', P.vehKey], ['Property boundary (ch)', P.bnd], []].concat(rows()).map(r => r.map(q).join(',')).join('\r\n') + '\r\n', 'Scrape_' + tidy(P.name || site.label) + '.csv', 'text/csv'); });
  $('print').addEventListener('click', () => { if (!last) return; report(); window.print(); });
  function report() {
    const K = last.K, site = S.now().place || {}, d = new Date(), G = P.ground, kv = a => '<dl class="kv">' + a.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl>';
    const rn = P.rule === 'custom' ? 'Custom' : PR.RULES[P.rule].name, R = P.R, lim = v => v == null ? 'not checked' : fmt(v, v % 1 ? 2 : 0) + '%';
    const where = site.label || (G && G.lot ? 'Lot ' + G.lot : '') || (G && G.line ? fmt(G.line.a[0], 5) + ', ' + fmt(G.line.a[1], 5) : '');
    let h = '<div class="rhead"><h1>' + document.querySelector('h1').innerHTML + '</h1><div class="meta"><b>Driveway profile check</b><br>' + esc(P.name || where) + (P.job ? '<br>Job ' + esc(P.job) : '') + '<br>' + d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) + (P.by ? ' · ' + esc(P.by) : '') + '</div></div>';
    h += '<h2>Site, rules and car</h2>' + kv([['Site', esc(where) || 'not given'], ['Ground', G ? (G.from === 'LiDAR' ? 'State LiDAR model' + (G.survey ? ': ' + esc(G.survey) : '') + ', along a ' + fmt(G.len, 2) + ' m line' : 'pasted') : 'none'], ['Property boundary', isFinite(num(P.bnd)) ? 'ch ' + fmt(num(P.bnd), 2) + (G && G.lot ? ' (lot ' + esc(G.lot) + ')' : '') : 'not set'], ['Rules', esc(rn)],
      ['Grades', 'inside the property ' + lim(R.maxIn) + ', outside ' + lim(R.maxOut) + (R.first6 != null ? ', first 6 m inside ' + lim(R.first6) : '') + (R.longLen != null && R.maxLong != null ? ', ' + lim(R.maxLong) + ' beyond ' + R.longLen + ' m' : '')],
      ['Changes of grade', 'crest ' + lim(R.summit) + ', dip ' + lim(R.sag) + (R.minSeg != null ? ', at least ' + R.minSeg + ' m between them' : '')],
      ['Car', (P.vehKey === 'custom' ? 'Custom' : esc(PR.VEHICLES[P.vehKey].name)) + ': wheelbase ' + P.veh.wb + ' m, overhangs ' + P.veh.fo + ' m front, ' + P.veh.ro + ' m back, ' + Math.round(P.veh.c * 1000) + ' mm under the body, ' + P.veh.af + '° and ' + P.veh.ar + '° at the ends']]);
    if (P.rule !== 'custom') h += '<p class="fine">' + esc(PR.RULES[P.rule].src) + '</p>';
    const dIn = K.drive.in, dOut = K.drive.out, dtxt = dd => ['belly', 'front', 'rear'].map(k => { const w = dd.parts[k]; return w ? ({ belly: 'body ', front: 'front ', rear: 'back ' })[k] + (k === 'belly' ? fmt(w.margin * 1000, 0) + ' mm' : fmt(w.margin, 1) + '°') + (w.scrapes ? ' (scrapes)' : '') + ' at ch ' + fmt(w.ch, 2) : ''; }).join('; ');
    h += '<h2>Result</h2>' + (K.ok ? '<p><b>Passes:</b> every grade and change of grade is within the rules and the car clears the profile both ways.</p>' : '<p><b>Does not pass:</b></p><ul>' + K.fails.map(f => '<li>' + esc(f.text) + '</li>').join('') + (dIn.scrapes ? '<li>The car scrapes nose in.</li>' : '') + (dOut.scrapes ? '<li>The car scrapes nose out.</li>' : '') + '</ul>')
      + kv([['Car, nose in', dtxt(dIn)], ['Car, nose out', dtxt(dOut)]]);
    const keepPos = P.pos, keepNose = P.nose, dd = P.nose > 0 ? dIn : dOut, w = dd.parts[dd.worst];
    h += '<h2>Long section, the car at its tightest (' + (P.nose > 0 ? 'nose in' : 'nose out') + ')</h2>' + lsSvg({ w: 760, pose: w ? PR.pose(last.p, P.veh, P.nose, w.rear) : null });
    P.pos = keepPos; P.nose = keepNose;
    const R2 = rows(); h += '<h2>Points</h2><table class="t"><tr>' + R2[0].map((x, i) => '<th' + (i === 8 ? ' class="l"' : '') + '>' + esc(x) + '</th>').join('') + '</tr>' + R2.slice(1).map(r => '<tr>' + r.map((x, i) => '<td' + (i === 8 ? ' class="l"' : '') + '>' + esc(x) + '</td>').join('') + '</tr>').join('') + '</table>';
    h += '<h2>Method</h2><p>Grades between the points, against the limit for where each one is (inside or outside the property boundary, the first 6 m inside it, long runs); changes of grade at each point, a dip where the grade steepens upward, a crest where it eases. The car: the ground clearance template (knife-edge wheels on the profile, one wheelbase apart along the chord between them; the clearance under the body above that chord; lines rising from each wheel at the end angles under the overhangs), moved along the profile in 20 mm steps, nose into the property and nose to the road; the profile carries on at its end grades past its ends. Clearances measured vertically.</p><p class="fine">' + MADE + ', ' + d.toLocaleString('en-AU') + '. Ground levels and lot boundaries © State of Queensland (CC BY 4.0). Check the rules, the levels and the job\'s own requirements before relying on this: no warranty is given.</p>';
    $('report').innerHTML = h;
  }

  // ---------------------------------------------------------------- save, open, and keep the work in this browser
  function keep() { try { localStorage.setItem(STORE, JSON.stringify({ P, site: S.save() })); } catch (e) { /* nothing kept */ } }
  function load(o) {
    if (!o || !o.P) return false; const f = fresh(); P = Object.assign(f, o.P); P.R = Object.assign({}, f.R, o.P.R || {}); P.veh = Object.assign({}, f.veh, o.P.veh || {}); if (!Array.isArray(P.pts) || !P.pts.length) P.pts = f.pts;
    $('pName').value = P.name || ''; $('pJob').value = P.job || ''; $('pBy').value = P.by || ''; if (o.site) S.restore(o.site);
    LN.a = P.ground && P.ground.line ? L.latLng(P.ground.line.a) : null; LN.b = P.ground && P.ground.line ? L.latLng(P.ground.line.b) : null; drawLine();
    if (LN.a && LN.b) map.fitBounds(L.latLngBounds([LN.a, LN.b]).pad(1.2), { maxZoom: 20 });
    drawRules(); groundInfo(); drawPts(); run(); return true;
  }
  $('save').addEventListener('click', () => { const s = S.save(); save(JSON.stringify({ tool: 'Scrape', version: 1, made: MADE, saved: new Date().toISOString(), P, site: s }, null, 1), 'Scrape_' + tidy(P.name || (s.place && s.place.label)) + '.json', 'application/json'); });
  $('open').addEventListener('click', () => $('openFile').click());
  $('openFile').addEventListener('change', async () => { const f = $('openFile').files[0]; $('openFile').value = ''; if (!f) return; try { const o = JSON.parse(await f.text()); if (o.tool !== 'Scrape') throw new Error('not a Scrape file'); load(o); $('ptsMsg').textContent = 'Opened ' + f.name + '.'; } catch (e) { $('ptsMsg').textContent = 'That file could not be opened (' + e.message + ').'; } });

  let kept = null; try { kept = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { kept = null; }
  const u = new URLSearchParams(location.search);
  if (!(kept && !u.has('lat') && !u.has('q') && load(kept))) { drawRules(); groundInfo(); drawPts(); run(); }
  window.__scrape = { get P() { return P; }, run, load, last: () => last, report, fetchGround, LN, setLine(a, b) { LN.a = L.latLng(a); LN.b = L.latLng(b); drawLine(); return fetchGround(); } };
})();
