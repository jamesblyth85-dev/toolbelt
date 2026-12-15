// Scrape: a driveway or ramp long section checked for grades, changes of grade and the design vehicle's ground clearance (a car, a rigid truck,
// a refuse vehicle or a semi-trailer). The line is drawn on the map, where the ground levels come from the State's LiDAR model and the property
// boundary from the cadastre, or on the plan of an existing and a design surface opened from LandXML, DXF, DWG or points, which it cuts.
(function () {
  'use strict';
  const PR = window.Profile, S = window.Site, C = window.RaindownCore, $ = id => document.getElementById(id);
  const ITER = '__ITER__', MADE = 'Scrape v1.1 (iteration ' + ITER + ')', STORE = 'scrape.project';
  const DEM = 'https://spatial-img.information.qld.gov.au/arcgis/rest/services/Elevation/DEM_TimeSeries_AllUsers/ImageServer';
  const CAD = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/QSCF_LandParcelPropertyFramework/MapServer';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (v, d) => v == null || !isFinite(v) ? '' : (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const num = v => v === '' || v == null ? NaN : +v;
  const sgn = (v, d) => { const r = +(+v).toFixed(d); return (r > 0 ? '+' : r < 0 ? '−' : '') + fmt(Math.abs(r), d); };   // no "−0.000"
  const fresh = () => ({ name: '', job: '', by: '', rule: 'bcc', R: Object.assign({}, PR.RULES.bcc), vehKey: 'B99', veh: Object.assign({}, PR.VEHICLES.B99), bnd: '',
    pts: [{ ch: 0, rl: '', note: 'Start (road)' }, { ch: '', rl: '', note: '' }], ground: null, ve: 'auto', nose: 1, pos: null, line: null, sf: {}, designSurf: false });
  let P = fresh(), last = null;

  // ---------------------------------------------------------------- the rules and the vehicle
  $('rule').innerHTML = Object.entries(PR.RULES).map(([k, r]) => '<option value="' + k + '">' + esc(r.name) + '</option>').join('') + '<option value="custom">Custom (as set below)</option>';
  $('veh').innerHTML = Object.entries(PR.VEHICLES).map(([k, v]) => '<option value="' + k + '">' + esc(v.name) + '</option>').join('') + '<option value="custom">Custom (as set below)</option>';
  // the vehicle's dimensions: [key, label, unit; mm for the clearances]
  const VF = {
    rigid: [['wb', 'Wheelbase, to the rear group\'s centre (m)'], ['fo', 'Front overhang (m)'], ['ro', 'Rear overhang, from the rear group\'s centre (m)'], ['n', 'Rear axles'], ['s', 'Rear axle spacing (m)'], ['c', 'Under the body (mm)'], ['af', 'Approach angle (°)'], ['ar', 'Departure angle (°)']],
    artic: [['sep', 'Prime mover'], ['wb', 'Wheelbase, to the drive group\'s centre (m)'], ['fo', 'Front overhang (m)'], ['n', 'Drive axles'], ['s', 'Drive axle spacing (m)'], ['kp', 'Kingpin ahead of the drive group\'s centre (m)'], ['pro', 'Rear overhang, from the drive group\'s centre (m)'], ['c', 'Under the prime mover (mm)'], ['af', 'Approach angle (°)'],
      ['sep', 'Semi-trailer'], ['tw', 'Kingpin to the axle group\'s centre (m)'], ['tfo', 'Front overhang, ahead of the kingpin (m)'], ['tn', 'Trailer axles'], ['ts', 'Trailer axle spacing (m)'], ['tro', 'Rear overhang, from the axle group\'s centre (m)'], ['tc', 'Under the trailer (mm)'], ['ar', 'Departure angle (°)'], ['pl', 'Fifth wheel pitch limit (°)']]
  };
  const mm = k => k === 'c' || k === 'tc';
  const vehName = () => P.vehKey === 'custom' ? (P.veh.name && /^Custom/.test(P.veh.name) ? P.veh.name : 'Custom vehicle') : PR.VEHICLES[P.vehKey].name;
  const vehShort = () => P.vehKey === 'custom' ? 'vehicle' : PR.VEHICLES[P.vehKey].short;
  function vehText(v) {
    v = PR.norm(v); const ax = (n, s) => n > 1 ? n + ' axles ' + s + ' m apart' : 'a single axle';
    return v.kind === 'artic'
      ? 'Prime mover: wheelbase ' + v.wb + ' m to the drive group (' + ax(v.n, v.s) + '), front overhang ' + v.fo + ' m, kingpin ' + v.kp + ' m ahead of the drive group, ' + Math.round(v.c * 1000) + ' mm under it, ' + v.af + '° approach. Semi-trailer: ' + v.tw + ' m from the kingpin to its axle group (' + ax(v.tn, v.ts) + '), rear overhang ' + v.tro + ' m, ' + Math.round(v.tc * 1000) + ' mm under it, ' + v.ar + '° departure. ' + fmt(PR.lenOf(v), 2) + ' m long.'
      : 'Wheelbase ' + v.wb + ' m' + (v.n > 1 ? ' to the centre of the rear group (' + ax(v.n, v.s) + ')' : '') + ', overhangs ' + v.fo + ' m front and ' + v.ro + ' m rear, ' + Math.round(v.c * 1000) + ' mm under the body, ' + v.af + '° and ' + v.ar + '° at the ends. ' + fmt(PR.lenOf(v), 2) + ' m long.';
  }
  function drawVeh() {
    const v = PR.norm(P.veh);
    $('vehBox').innerHTML = VF[v.kind].map(([k, l]) => k === 'sep' ? '<div class="sep">' + l + '</div>' : '<label class="field"><span>' + l + '</span><input class="in num" data-v="' + k + '" type="number" step="' + (mm(k) ? 1 : k === 'n' || k === 'tn' ? 1 : 0.01) + '"' + (k === 'pl' ? ' placeholder="report only"' : '') + ' value="' + (v[k] == null ? '' : mm(k) ? Math.round(v[k] * 1000) : v[k]) + '"></label>').join('');
    $('vehSrc').textContent = (P.vehKey !== 'custom' ? PR.VEHICLES[P.vehKey].src + ' ' : 'Custom, from the dimensions above. ') + 'Changing any of them makes it a custom vehicle.';
  }
  function drawRules() {
    $('rule').value = P.rule; $('veh').value = P.vehKey; $('bnd').value = P.bnd;
    document.querySelectorAll('[data-r]').forEach(el => { const v = P.R[el.dataset.r]; el.value = v == null ? '' : v; });
    drawVeh();
    $('ruleSrc').textContent = (P.rule !== 'custom' && PR.RULES[P.rule] ? PR.RULES[P.rule].src + ' ' : '') + 'Vehicle: ' + vehName() + '. ' + vehText(P.veh);
  }
  $('rule').addEventListener('change', () => { P.rule = $('rule').value; if (PR.RULES[P.rule]) { P.R = Object.assign({}, PR.RULES[P.rule]); if (P.vehKey !== 'custom') { P.vehKey = P.R.veh; P.veh = Object.assign({}, PR.VEHICLES[P.vehKey]); } } drawRules(); later(); });
  $('veh').addEventListener('change', () => { P.vehKey = $('veh').value; if (PR.VEHICLES[P.vehKey]) P.veh = Object.assign({}, PR.VEHICLES[P.vehKey]); else P.veh = Object.assign({}, P.veh, { name: 'Custom (from ' + (P.veh.short || P.veh.name || 'the last vehicle') + ')' }); drawRules(); later(); });
  document.querySelectorAll('[data-r]').forEach(el => el.addEventListener('input', () => { P.R[el.dataset.r] = el.value === '' ? null : +el.value; P.rule = 'custom'; $('rule').value = 'custom'; later(); }));
  $('vehBox').addEventListener('input', e => {
    const el = e.target.closest('[data-v]'); if (!el) return; const k = el.dataset.v;
    if (el.value === '' && k !== 'pl') return; P.veh[k] = el.value === '' ? null : mm(k) ? +el.value / 1000 : +el.value;
    if (P.vehKey !== 'custom') { P.veh.name = 'Custom (from ' + PR.VEHICLES[P.vehKey].short + ')'; P.vehKey = 'custom'; $('veh').value = 'custom'; }
    $('vehSrc').textContent = 'Custom, from the dimensions above.'; $('ruleSrc').textContent = (P.rule !== 'custom' && PR.RULES[P.rule] ? PR.RULES[P.rule].src + ' ' : '') + 'Vehicle: ' + vehName() + '. ' + vehText(P.veh); later();
  });
  $('bnd').addEventListener('input', () => { P.bnd = $('bnd').value; later(true); });
  for (const [id, f] of [['pName', 'name'], ['pJob', 'job'], ['pBy', 'by']]) $(id).addEventListener('input', () => { P[f] = $(id).value; keep(); });

  // ---------------------------------------------------------------- the design points
  const valid = () => PR.clean(P.pts.map(q => ({ ch: num(q.ch), rl: num(q.rl), note: q.note })));
  const groundAt = ch => { if (!P.ground || !P.ground.pts || P.ground.pts.length < 2) return null; const g = PR.clean(P.ground.pts); if (ch < g[0].ch - 0.5 || ch > g[g.length - 1].ch + 0.5) return null; if ((P.ground.gaps || []).some(q => ch > q[0] + 1e-6 && ch < q[1] - 1e-6)) return null; return PR.levelFn(g)(ch); };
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
  const handEdit = () => { if (P.designSurf) { P.designSurf = false; $('ptsMsg').textContent = 'Changed by hand: the design no longer follows the design surface (Design from the surface takes it again).'; } };
  $('pts').addEventListener('input', e => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; if (e.target.dataset.f !== 'note') handEdit(); P.pts[+tr.dataset.i][e.target.dataset.f] = e.target.value; later(); });
  $('pts').addEventListener('change', e => { if (e.target.dataset.f === 'ch') { sortPts(); drawPts(); } });
  $('pts').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { handEdit(); P.pts.splice(+b.dataset.rm, 1); drawPts(); later(); } });
  function sortPts() { P.pts.sort((a, b) => (isFinite(num(a.ch)) ? num(a.ch) : 1e9) - (isFinite(num(b.ch)) ? num(b.ch) : 1e9)); }
  $('addPt').addEventListener('click', () => { handEdit(); const p = valid(), l = p[p.length - 1]; P.pts.push({ ch: l ? +(l.ch + 2).toFixed(2) : 0, rl: l ? l.rl : '', note: '' }); drawPts(); later(); const r = $('pts').querySelectorAll('tr[data-i]'); r[r.length - 1].querySelector('[data-f=rl]').focus(); });
  $('addSeg').addEventListener('click', () => {
    handEdit();
    const L = num($('addLen').value), g = num($('addG').value), p = valid(); if (!(L > 0) || !isFinite(g)) { $('ptsMsg').textContent = 'Give the new grade\'s length (m) and grade (%, negative falling).'; return; }
    const l = p[p.length - 1] || { ch: 0, rl: 0 }; P.pts = P.pts.filter(q => isFinite(num(q.ch)) && isFinite(num(q.rl))); if (!P.pts.length) P.pts.push({ ch: 0, rl: 0, note: 'Start (road)' });
    P.pts.push({ ch: +(l.ch + L).toFixed(3), rl: +(l.rl + L * g / 100).toFixed(3), note: '' }); drawPts(); later();
  });
  $('fix').addEventListener('click', () => {
    const p = valid(); if (p.length < 3) { $('ptsMsg').textContent = 'There is no change of grade to fix yet.'; return; }
    const T = PR.transitions(p, P.R); P.designSurf = false; P.pts = T.pts.map(q => ({ ch: q.ch, rl: q.rl, note: q.note || '' }));
    $('ptsMsg').textContent = (T.fixed.length ? 'Transitions (' + (P.R.trans || 2) + ' m each) at ch ' + T.fixed.map(c => fmt(c, 2)).join(', ') + '.' : 'Every change of grade is within the rules already.') + (T.noRoom.length ? ' No room for them at ch ' + T.noRoom.map(c => fmt(c, 2)).join(', ') + ': move the points apart.' : '') + ' Check the vehicle again below: transitions don\'t always stop it scraping.';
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
    if (pasteFor === 'pts') { P.designSurf = false; P.pts = PR.clean(r).map(q => ({ ch: q.ch, rl: q.rl, note: q.note || '' })); drawPts(); }
    else { P.ground = { pts: PR.clean(r).map(q => ({ ch: q.ch, rl: q.rl })), from: 'pasted' }; groundInfo(); drawPts(); }
    later();
  });
  $('groundClear').addEventListener('click', () => { P.ground = null; groundInfo(); drawPts(); later(); });
  $('fromGround').addEventListener('click', () => {
    const G = P.ground; if (!G || !G.pts || G.pts.length < 2) { $('ptsMsg').textContent = 'No ground levels yet: draw the line on the map (Queensland) or paste them.'; return; }
    const g = PR.clean(G.pts), f = PR.levelFn(g), a = g[0].ch, e = g[g.length - 1].ch, b = num(P.bnd), r3 = v => +v.toFixed(3);
    P.designSurf = false; P.pts = [{ ch: r3(a), rl: r3(f(a)), note: 'Start (road)' }].concat(isFinite(b) && b > a + 0.5 && b < e - 0.5 ? [{ ch: r3(b), rl: r3(f(b)), note: 'Property boundary' }] : [], [{ ch: r3(e), rl: r3(f(e)), note: 'End (garage)' }]);
    $('ptsMsg').textContent = 'A start: the ground at the road, the boundary and the end. Now set the levels you want (the garage floor, the boundary) and add points or grades.'; drawPts(); later();
  });

  // ---------------------------------------------------------------- the line: on the map, or on the surfaces' plan
  const SU = window.Surface, map = S.map, LN = { a: null, b: null, drawing: false, layer: L.layerGroup().addTo(map), sfLayer: L.layerGroup().addTo(map), seq: 0 };
  const SF = { ex: null, de: null };   // the surfaces themselves: not saved (open them again)
  const hasSurf = () => !!(SF.ex || SF.de), mgaOn = () => $('sfMGA').checked, zone = () => +$('sfZone').value;
  // MGA2020 to latitude and longitude: the forward series turned round by Newton's method (to well under a millimetre)
  function tmInv(E, N, z) {
    let lat = (N - 10000000) / 110574, lon = z * 6 - 183 + (E - 500000) / (111320 * Math.cos(lat * Math.PI / 180));
    for (let k = 0; k < 8; k++) {
      const f = C.tmFwd(lat, lon, z), d = 1e-6, fa = C.tmFwd(lat + d, lon, z), fo = C.tmFwd(lat, lon + d, z), a = (fa[0] - f[0]) / d, b = (fo[0] - f[0]) / d, c = (fa[1] - f[1]) / d, e = (fo[1] - f[1]) / d, det = a * e - b * c, rE = E - f[0], rN = N - f[1];
      lat += (e * rE - b * rN) / det; lon += (a * rN - c * rE) / det; if (Math.abs(rE) + Math.abs(rN) < 1e-5) break;
    }
    return [lat, lon];
  }
  const toGrid = ll => C.tmFwd(ll.lat, ll.lng, zone()).slice(0, 2), toLL = EN => L.latLng(tmInv(EN[0], EN[1], zone()));
  const mk = t => L.divIcon({ className: '', html: '<div class="lmark">' + t + '</div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  function drawLine() {
    LN.layer.clearLayers(); if (!LN.a) return;
    const ma = L.marker(LN.a, { icon: mk('S'), draggable: true, title: 'The start (the road): drag to move' }).addTo(LN.layer);
    ma.on('dragend', () => { LN.a = ma.getLatLng(); drawLine(); lineChanged('map'); });
    if (!LN.b) return;
    L.polyline([LN.a, LN.b], { color: '#a4532c', weight: 4, opacity: 0.95 }).addTo(LN.layer);
    const mb = L.marker(LN.b, { icon: mk('E'), draggable: true, title: 'The end (the garage): drag to move' }).addTo(LN.layer);
    mb.on('dragend', () => { LN.b = mb.getLatLng(); drawLine(); lineChanged('map'); });
    const K = P.cad; if (K && K.lotRing) L.polygon(K.lotRing, { color: '#000', weight: 1.5, fill: false, dashArray: '4 4' }).addTo(LN.layer);
    if (K && K.bndLL) L.circleMarker(K.bndLL, { radius: 6, color: '#000', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindTooltip('Property boundary, ch ' + fmt(K.bnd, 2)).addTo(LN.layer);
  }
  $('drawBtn').addEventListener('click', () => { LN.drawing = true; LN.a = LN.b = null; drawLine(); document.body.classList.add('drawing'); $('lineMsg').textContent = 'Click where the driveway starts: the road, the channel or the kerb.'; });
  $('clearLine').addEventListener('click', () => {
    LN.drawing = false; LN.a = LN.b = null; P.line = null; P.cad = null; document.body.classList.remove('drawing'); drawLine(); lineXY(); pvDraw();
    if (P.ground && (P.ground.from === 'LiDAR' || P.ground.from === 'surface')) { P.ground = null; groundInfo(); drawPts(); later(); }
    $('lineMsg').textContent = 'Press Draw, then click the start and the end of the driveway.';
  });
  S.onMapClick = e => {
    if (!LN.drawing) return false;
    if (!LN.a) { LN.a = e.latlng; drawLine(); $('lineMsg').textContent = 'Now click where it ends: the garage floor or the parking space.'; return true; }
    LN.b = e.latlng; LN.drawing = false; document.body.classList.remove('drawing'); drawLine(); lineChanged('map'); return true;
  };
  // the line moved: from the map (latitude and longitude) or from the plan (grid coordinates); the other follows on MGA
  function lineChanged(src) {
    if (src === 'map' && LN.a && LN.b) P.line = hasSurf() && mgaOn() ? { A: toGrid(LN.a), B: toGrid(LN.b), zone: zone() } : null;
    if (src === 'plan' && P.line) { if (mgaOn()) { LN.a = toLL(P.line.A); LN.b = toLL(P.line.B); drawLine(); } else { LN.a = LN.b = null; drawLine(); } }
    lineXY(); pvDraw(); cutSurfaces();
    if (LN.a && LN.b) fetchGround(!!SF.ex); else if (P.line) $('lineMsg').textContent = 'Line ' + fmt(Math.hypot(P.line.B[0] - P.line.A[0], P.line.B[1] - P.line.A[1]), 2) + ' m on the surfaces\' plan.';
    keep();
  }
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
  // the LiDAR levels along the map's line (unless the existing surface gives them) and the property boundary from the cadastre (Queensland)
  async function fetchGround(boundaryOnly) {
    if (!LN.a || !LN.b) return; const my = ++LN.seq, a = LN.a, b = LN.b;
    if (!C.inQld(a.lat, a.lng) || !C.inQld(b.lat, b.lng)) { if (!boundaryOnly) $('groundMsg').textContent = 'The LiDAR levels and lot boundaries are for Queensland: open a surface or paste the ground levels instead.'; return; }
    const z = hasSurf() && mgaOn() ? zone() : C.tmFwd(a.lat, a.lng)[2], A = C.tmFwd(a.lat, a.lng, z), B = C.tmFwd(b.lat, b.lng, z), wkid = 7800 + z, len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (len < 1) { $('groundMsg').textContent = 'The line is under a metre long: draw it again.'; return; }
    if (len > 300) { $('groundMsg').textContent = 'The line is ' + fmt(len, 0) + ' m long: keep it under 300 m.'; return; }
    let pts = null, survey = '', cell = null;
    try {
      if (!boundaryOnly) {
        $('groundMsg').innerHTML = '<span class="spin"></span>Reading the LiDAR levels along the line (' + fmt(len, 1) + ' m)…';
        const sd = Math.max(0.25, len / 300), ux = (B[0] - A[0]) / len, uy = (B[1] - A[1]) / len, Bx = [B[0] + ux * sd * 2, B[1] + uy * sd * 2];
        const j = await getJSON(DEM + '/getSamples', { geometry: JSON.stringify({ paths: [[[A[0], A[1]], Bx]], spatialReference: { wkid } }), geometryType: 'esriGeometryPolyline', sampleDistance: String(sd), returnFirstValueOnly: 'true', interpolation: 'RSP_BilinearInterpolation', outFields: '', f: 'json' });
        if (my !== LN.seq) return;
        const sm = (j.samples || []).map(s => ({ ch: Math.hypot(s.location.x - A[0], s.location.y - A[1]), rl: parseFloat(s.value), raster: s.rasterId })).filter(s => isFinite(s.rl) && s.rl > -100 && s.ch <= len + sd + 1e-6).sort((p, q) => p.ch - q.ch);
        if (sm.length < 2) throw new Error('no levels came back for the line');
        const f = PR.levelFn(sm); pts = sm.filter(s => s.ch < len - 1e-6).map(s => ({ ch: +s.ch.toFixed(3), rl: +s.rl.toFixed(3) })); pts.push({ ch: +len.toFixed(3), rl: +f(len).toFixed(3) });
        const raster = sm[Math.floor(sm.length / 2)].raster;
        try { const s2 = await getJSON(DEM + '/query', { objectIds: String(raster), outFields: 'name,year,title,res_value', returnGeometry: 'false', f: 'json' }, 12000); const at = ((s2.features || [])[0] || {}).attributes || {}, tt = at.title || at.name || ''; survey = tt + (at.year && tt.indexOf(String(at.year)) < 0 ? ' (' + at.year + ')' : ''); if (at.res_value > 0) cell = +at.res_value; } catch (e) { /* the survey name is a nicety */ }
      }
    } catch (e) { if (my === LN.seq) $('groundMsg').textContent = 'The LiDAR levels could not be read (' + e.message + '). Open a surface or paste the ground levels instead.'; return; }
    // the lot at the end of the line, and where the line enters it
    let cad = null;
    try {
      const q = await getJSON(CAD + '/120/query', { geometry: JSON.stringify({ x: b.lng, y: b.lat, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'lotplan,locality', returnGeometry: 'true', outSR: String(wkid), f: 'json' }, 15000);
      const ft = (q.features || [])[0];
      if (ft && ft.geometry && ft.geometry.rings) { cad = { lot: (ft.attributes || {}).lotplan || '', bnd: null, bndLL: null, lotRing: null }; const t = crossing(A, B, ft.geometry.rings); if (t != null) { cad.bnd = t * len; cad.bndLL = [a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]; } }
      const q2 = await getJSON(CAD + '/120/query', { geometry: JSON.stringify({ x: b.lng, y: b.lat, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'lotplan', returnGeometry: 'true', outSR: '4326', f: 'json' }, 15000);
      const f2 = (q2.features || [])[0]; if (cad && f2 && f2.geometry) cad.lotRing = f2.geometry.rings.map(r => r.map(c => [c[1], c[0]]));
    } catch (e) { /* no boundary: the user can type it */ }
    if (my !== LN.seq) return;
    P.cad = cad; if (cad && cad.bnd != null) { P.bnd = +cad.bnd.toFixed(2); $('bnd').value = P.bnd; }
    if (pts) P.ground = { pts, from: 'LiDAR', survey, res: cell, len, line: { a: [a.lat, a.lng], b: [b.lat, b.lng] } };
    groundInfo(); drawLine(); drawPts(); later();
    $('lineMsg').textContent = 'Line ' + fmt(len, 2) + ' m. Drag either end to move it.';
  }
  function groundInfo() {
    const G = P.ground, K = P.cad;
    if (!G) { $('groundInfo').innerHTML = K && K.bnd != null ? '<dl class="kv"><dt>Boundary</dt><dd>ch ' + fmt(K.bnd, 2) + (K.lot ? ' (lot ' + esc(K.lot) + ')' : '') + '</dd></dl>' : ''; $('groundMsg').textContent = hasSurf() && !SF.ex ? 'No existing surface: the ground comes from the LiDAR (draw the line on the map) or paste it.' : 'Draw the line and the ground levels along it come from the State\'s LiDAR, and the property boundary from the cadastre (Queensland). Or open an existing surface, or paste a ground profile.'; return; }
    const g = PR.clean(G.pts), src = G.from === 'LiDAR' ? 'State LiDAR model' + (G.survey ? ': ' + esc(G.survey) : '') + (G.res ? ', ' + fmt(G.res, 1) + ' m cells' : '') : G.from === 'surface' ? 'Existing surface: ' + esc(G.name || '') : 'pasted';
    const rows = [['From', src], ['Length', fmt(g[g.length - 1].ch - g[0].ch, 2) + ' m, ' + g.length + ' levels'], ['Levels', fmt(g[0].rl, 2) + ' at ch ' + fmt(g[0].ch, 2) + ', ' + fmt(g[g.length - 1].rl, 2) + ' at ch ' + fmt(g[g.length - 1].ch, 2)]];
    if (G.gaps && G.gaps.length) rows.push(['Gaps', G.gaps.map(q => 'ch ' + fmt(q[0], 2) + ' to ' + fmt(q[1], 2)).join(', ') + ': off the surface']);
    if (G.from !== 'pasted') rows.push(['Boundary', K && K.bnd != null ? 'ch ' + fmt(K.bnd, 2) + (K.lot ? ' (lot ' + esc(K.lot) + ')' : '') : 'not found: type it in step 3']);
    $('groundInfo').innerHTML = '<dl class="kv">' + rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl>';
    $('groundMsg').textContent = G.from === 'LiDAR' ? 'The ground along the line (dashed on the long section). LiDAR is accurate to about 0.1 to 0.3 m and misses kerbs and edges: survey the levels for the design.' : G.from === 'surface' ? 'The existing surface along the line (dashed on the long section).' : 'The pasted ground (dashed on the long section).';
  }

  // ---------------------------------------------------------------- the surfaces: open, cut along the line, and their plan
  let sfFor = 'ex';
  // the reader of Civil 3D surfaces in a DWG (acadrust as WebAssembly, MPL 2.0): fetched from the toolbelt's shared folder the first time a DWG is
  // opened, as the DWG reader is. Without it (Scrape opened from a file, or offline) a DWG's 3D faces are still read.
  let kitP = null;
  const dwgKit = () => kitP || (kitP = new Promise(res => {
    if (window.DwgBridge) return res(window.DwgBridge);
    const base = window.DWGKIT_BASE || '../shared/vendor/dwgkit/', s = document.createElement('script');
    window.DWGKIT_URL = base + 'cadwasm.wasm.gz'; s.src = base + 'dwgkit.js';
    s.onload = () => res(window.DwgBridge || null); s.onerror = () => { kitP = null; res(null); };
    document.head.append(s);
  }));
  const pickName = (list, k) => { const re = k === 'ex' ? /\b(ex|eg|existing|natural|ns|ngl|survey|ground)/i : /\b(des|design|fin|fsl|dsn|ds|proposed|top)/i; return list.find(q => re.test(q.name)) || list[0]; };
  function sfInfo() {
    for (const k of ['ex', 'de']) {
      const S0 = SF[k], I = P.sf && P.sf[k], el = $(k === 'ex' ? 'sfExInfo' : 'sfDeInfo');
      el.innerHTML = S0 ? esc(S0.name) + ' (' + esc(I.file) + '): ' + S0.n.toLocaleString('en-AU') + ' triangles, ' + fmt(S0.zr[0], 2) + ' to ' + fmt(S0.zr[1], 2) + ' m' + (I.note ? '. ' + esc(I.note) : '') + (I.others ? '. Also in the file: ' + esc(I.others) : '')
        : I ? esc(I.file) + ' was used: open it again to cut it along the line (surfaces are not kept in the project).' : k === 'ex' ? 'None: the ground comes from the LiDAR, or paste it.' : 'None: put the design points in by hand.';
    }
    $('fromDesign').hidden = !SF.de; $('planWrap').hidden = !hasSurf();
  }
  document.querySelectorAll('[data-sf]').forEach(b => b.addEventListener('click', () => { sfFor = b.dataset.sf; $('sfFile').click(); }));
  document.querySelectorAll('[data-sfclear]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.sfclear; SF[k] = null; if (P.sf) delete P.sf[k];
    if (k === 'ex' && P.ground && P.ground.from === 'surface') { P.ground = null; if (LN.a && LN.b) fetchGround(false); }
    if (k === 'de') P.designSurf = false;
    sfInfo(); sfMap(); pvDraw(); groundInfo(); drawPts(); later();
  }));
  $('sfFile').addEventListener('change', async () => {
    const f = $('sfFile').files[0], k = sfFor; $('sfFile').value = ''; if (!f) return;
    const el = $(k === 'ex' ? 'sfExInfo' : 'sfDeInfo'); el.innerHTML = '<span class="spin"></span>Reading ' + esc(f.name) + (/\.dwg$/i.test(f.name) ? ' (the DWG readers load the first time, a few MB)' : '') + '…';
    try {
      // a DWG from Civil 3D: its surfaces are listed to choose from (the one whose name looks like the existing or the design ground ticked)
      const c3d = async bytes => { const B = await dwgKit(); if (!B) return null; const nameRe = l => Math.max(0, l.indexOf(pickName(l, k))); return B.chooseSurfaces(bytes, f.name, { ownFaces: true, pre: nameRe }); };
      const r = await SU.read(f.name, new Uint8Array(await f.arrayBuffer()), /\.dwg$/i.test(f.name) ? { c3d } : null), S0 = pickName(r.surfaces, k), first = !hasSurf();
      SF[k] = S0; P.sf = P.sf || {}; P.sf[k] = { name: S0.name, file: f.name, n: S0.n, from: S0.from, note: r.note, others: r.surfaces.filter(q => q !== S0).map(q => q.name).join(', ') };
      if (first) {   // on MGA? the zone from where the map is
        // the zone: the line's, else the site's, else the map's if it is zoomed in on a place, else 56 (South East Queensland); the outline on the map shows if it is right
        const mga = SU.looksMGA(S0), pl = S.now().place, c = map.getCenter(); $('sfMGA').checked = mga;
        if (mga) $('sfZone').value = String(P.line && P.line.zone || (LN.a ? C.tmFwd(LN.a.lat, LN.a.lng)[2] : pl && isFinite(pl.lon) ? C.tmFwd(pl.lat, pl.lon)[2] : map.getZoom() >= 12 ? C.tmFwd(c.lat, c.lng)[2] : 56));
      }
      sfInfo(); sfMap(true); pvFit();
      if (k === 'de' && (P.designSurf || !valid().length || valid().length < 2)) P.designSurf = true;
      if (!P.line && LN.a && LN.b && mgaOn()) lineChanged('map');
      else if (P.line) { cutSurfaces(); if (LN.a && LN.b && k === 'ex') fetchGround(true); }
      else { $('lineMsg').textContent = mgaOn() ? 'Draw the line on the map or on the surfaces\' plan.' : 'The surface is not on MGA: draw the line on its plan (step 2) or type its ends.'; }
    } catch (e) { el.textContent = 'Could not read ' + f.name + ': ' + e.message + '.'; }
  });
  // the surfaces' outlines on the map (on MGA)
  function sfMap(fit) {
    LN.sfLayer.clearLayers(); if (!mgaOn()) return; const all = [];
    for (const [k, col] of [['ex', '#8a6d4b'], ['de', '#a4532c']]) { const S0 = SF[k]; if (!S0) continue; const e = S0.ext, ring = [[e[0], e[1]], [e[2], e[1]], [e[2], e[3]], [e[0], e[3]]].map(toLL); all.push(...ring); L.polygon(ring, { color: col, weight: 1.5, dashArray: '6 4', fillOpacity: 0.04, interactive: false }).addTo(LN.sfLayer); }
    if (fit && all.length && !(LN.a && LN.b)) map.fitBounds(L.latLngBounds(all).pad(0.2), { maxZoom: 19 });
  }
  $('sfMGA').addEventListener('change', () => { sfMap(true); if (mgaOn() && P.line) lineChanged('plan'); else if (!mgaOn()) { LN.a = LN.b = null; drawLine(); } keep(); });
  $('sfZone').addEventListener('change', () => { sfMap(true); if (P.line) { P.line.zone = zone(); lineChanged('plan'); } });
  function cutSurfaces() {
    if (!P.line) return; const r3 = v => +v.toFixed(3);
    if (SF.ex) {
      const c = SU.cut(SF.ex, P.line.A, P.line.B);
      if (c.pts.length >= 2) P.ground = { pts: c.pts.map(q => ({ ch: r3(q.ch), rl: r3(q.rl) })), from: 'surface', name: SF.ex.name, gaps: c.gaps.filter(g => g[1] - g[0] > 0.01), len: c.L };
      else { P.ground = null; $('groundMsg').textContent = 'The line misses the existing surface.'; }
      groundInfo();
    }
    if (SF.de && P.designSurf) designFromSurface(false);
    drawPts(); later();
  }
  function designFromSurface(user) {
    if (!SF.de) return; if (!P.line) { $('ptsMsg').textContent = 'Draw the line first (on the map or the surfaces\' plan).'; return; }
    const c = SU.cut(SF.de, P.line.A, P.line.B); if (c.pts.length < 2) { $('ptsMsg').textContent = 'The line misses the design surface.'; return; }
    const tol = Math.max(0, num($('simpTol').value) || 0) / 1000, s0 = SU.simplify(c.pts, tol).map(q => ({ ch: +q.ch.toFixed(3), rl: +q.rl.toFixed(3), note: '' }));
    s0[0].note = 'Design surface'; s0[s0.length - 1].note = 'Design surface';
    P.pts = s0; P.designSurf = true;
    const gaps = c.gaps.filter(g => g[1] - g[0] > 0.01);
    $('ptsMsg').textContent = 'The design surface along the line: ' + s0.length + ' points (of ' + c.pts.length + ' where the line crosses its triangles), each within ' + Math.round(tol * 1000) + ' mm' + (gaps.length ? '. It has gaps at ' + gaps.map(g => 'ch ' + fmt(g[0], 2) + ' to ' + fmt(g[1], 2)).join(', ') + ': the profile runs straight across them' : '') + '. It follows the surface while the line moves; change a point and it stops.';
    drawPts(); if (user) later();
  }
  $('fromDesign').addEventListener('click', () => designFromSurface(true));
  $('simpTol').addEventListener('change', () => { if (P.designSurf) designFromSurface(true); });
  // the line's ends typed in
  function lineXY() { const l = P.line; for (const [id, v] of [['lnAE', l && l.A[0]], ['lnAN', l && l.A[1]], ['lnBE', l && l.B[0]], ['lnBN', l && l.B[1]]]) if (document.activeElement !== $(id)) $(id).value = v == null ? '' : v.toFixed(3); }
  ['lnAE', 'lnAN', 'lnBE', 'lnBN'].forEach(id => $(id).addEventListener('change', () => {
    const v = ['lnAE', 'lnAN', 'lnBE', 'lnBN'].map(k => num($(k).value)); if (!v.every(isFinite) || Math.hypot(v[2] - v[0], v[3] - v[1]) < 0.5) return;
    P.line = { A: [v[0], v[1]], B: [v[2], v[3]], zone: mgaOn() ? zone() : null }; lineChanged('plan');
  }));
  // the plan: the surfaces' triangles and the line; drag to pan, wheel to zoom, Draw then click the two ends
  const PV = { cv: $('plan'), s: 1, cx: 0, cy: 0, drawing: false, a: null, drag: null };
  function pvDims() { const r = PV.cv.getBoundingClientRect(), d = window.devicePixelRatio || 1, W = Math.max(10, Math.round(r.width)), H = Math.max(10, Math.round(r.height)); if (PV.cv.width !== W * d || PV.cv.height !== H * d) { PV.cv.width = W * d; PV.cv.height = H * d; } return [W, H, d]; }
  const w2s = (E, N, W, H) => [W / 2 + (E - PV.cx) * PV.s, H / 2 - (N - PV.cy) * PV.s];
  const s2w = (x, y) => { const [W, H] = pvDims(); return [PV.cx + (x - W / 2) / PV.s, PV.cy - (y - H / 2) / PV.s]; };
  function pvFit() {
    if ($('planWrap').hidden) return; const [W, H] = pvDims(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const S0 of [SF.ex, SF.de]) if (S0) { grow(S0.ext[0], S0.ext[1]); grow(S0.ext[2], S0.ext[3]); }
    if (P.line) { grow(...P.line.A); grow(...P.line.B); }
    if (!isFinite(x0)) return; PV.cx = (x0 + x1) / 2; PV.cy = (y0 + y1) / 2; PV.s = Math.min((W - 30) / Math.max(x1 - x0, 1), (H - 30) / Math.max(y1 - y0, 1)); pvDraw();
  }
  function pvDraw() {
    if ($('planWrap').hidden) return; const [W, H, d] = pvDims(), g = PV.cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    for (const [k, col] of [['ex', 'rgba(138,109,75,.45)'], ['de', 'rgba(164,83,44,.55)']]) {
      const S0 = SF[k]; if (!S0) continue; const { x, y, tri, n } = S0, step = Math.max(1, Math.ceil(n / 60000)); g.strokeStyle = col; g.lineWidth = 0.6; g.beginPath();
      for (let i = 0; i < n; i += step) { const a = tri[3 * i], b = tri[3 * i + 1], c = tri[3 * i + 2], A = w2s(x[a], y[a], W, H), B = w2s(x[b], y[b], W, H), Cc = w2s(x[c], y[c], W, H); if (Math.max(A[0], B[0], Cc[0]) < 0 || Math.min(A[0], B[0], Cc[0]) > W || Math.max(A[1], B[1], Cc[1]) < 0 || Math.min(A[1], B[1], Cc[1]) > H) continue; g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(Cc[0], Cc[1]); g.closePath(); }
      g.stroke();
    }
    const dot = (p, t) => { g.fillStyle = '#000'; g.beginPath(); g.arc(p[0], p[1], 9, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '700 11px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, p[0], p[1] + 0.5); };
    const l = P.line; if (l) { const A = w2s(l.A[0], l.A[1], W, H), B = w2s(l.B[0], l.B[1], W, H); g.strokeStyle = '#a4532c'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); dot(A, 'S'); dot(B, 'E'); }
    if (PV.a) dot(w2s(PV.a[0], PV.a[1], W, H), 'S');
    // a scale bar
    const m = Math.pow(10, Math.floor(Math.log10(80 / PV.s))), bar = [1, 2, 5].map(k => k * m).filter(v => v * PV.s <= 120).pop() || m; g.fillStyle = '#000'; g.fillRect(10, H - 22, bar * PV.s, 3); g.font = '11px Arial, sans-serif'; g.textAlign = 'left'; g.fillText(bar + ' m', 12 + bar * PV.s, H - 20);
  }
  $('pvFit').addEventListener('click', pvFit);
  $('pvDraw').addEventListener('click', () => { PV.drawing = true; PV.a = null; $('planBox').classList.add('draw'); $('lineMsg').textContent = 'On the surfaces\' plan: click the start of the driveway (the road), then its end.'; });
  PV.cv.addEventListener('pointerdown', e => { PV.drag = { x: e.clientX, y: e.clientY, cx: PV.cx, cy: PV.cy, moved: false }; PV.cv.setPointerCapture(e.pointerId); });
  PV.cv.addEventListener('pointermove', e => {
    const r = PV.cv.getBoundingClientRect(), w = s2w(e.clientX - r.left, e.clientY - r.top); $('pvXY').textContent = 'E ' + fmt(w[0], 2) + '  N ' + fmt(w[1], 2);
    const D = PV.drag; if (!D) return; const dx = e.clientX - D.x, dy = e.clientY - D.y; if (Math.abs(dx) + Math.abs(dy) > 3) D.moved = true;
    if (D.moved) { PV.cx = D.cx - dx / PV.s; PV.cy = D.cy + dy / PV.s; pvDraw(); }
  });
  PV.cv.addEventListener('pointerup', e => {
    const D = PV.drag; PV.drag = null; if (!D || D.moved || !PV.drawing) return;
    const r = PV.cv.getBoundingClientRect(), w = s2w(e.clientX - r.left, e.clientY - r.top);
    if (!PV.a) { PV.a = w; pvDraw(); $('lineMsg').textContent = 'Now click its end: the garage floor or the parking space.'; return; }
    P.line = { A: PV.a, B: w, zone: mgaOn() ? zone() : null }; PV.a = null; PV.drawing = false; $('planBox').classList.remove('draw'); lineChanged('plan');
  });
  PV.cv.addEventListener('wheel', e => { e.preventDefault(); const r = PV.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, w = s2w(x, y), [W, H] = pvDims(); PV.s *= Math.exp(-e.deltaY * 0.0015); PV.cx = w[0] - (x - W / 2) / PV.s; PV.cy = w[1] + (y - H / 2) / PV.s; pvDraw(); }, { passive: false });
  window.addEventListener('resize', () => pvDraw());

  // ---------------------------------------------------------------- the check
  let timer = null;
  function later(redraw) { clearTimeout(timer); timer = setTimeout(() => { if (redraw) drawPts(); run(); }, 150); keep(); }
  function run() {
    keep(); const p = valid();
    if (p.length < 2) { last = null; fillPts(); $('out').innerHTML = '<p class="hint">Put in at least two points (a chainage and a level each) and the check appears here.</p>'; return; }
    const K = PR.check(p, P.R, P.veh, P.bnd); last = { K, p }; fillPts(); P.pos = null;   // a changed profile: the car goes back to its tightest spot
    const gf = K.fails.filter(f => f.kind !== 'change'), cf = K.fails.filter(f => f.kind === 'change'), dIn = K.drive.in, dOut = K.drive.out;
    const card = (title, ok, big, small) => '<div class="' + (ok ? 'good' : 'bad') + '"><small>' + title + '</small><b>' + big + '</b><small>' + small + '</small></div>';
    const carTxt = d => { const w = d.parts[d.worst]; return d.scrapes ? 'Scrapes' : w ? (BELLY.includes(d.worst) ? fmt(w.margin * 1000, 0) + ' mm clear' : fmt(w.margin, 1) + '° to spare') : ''; };
    const carSmall = d => { const w = d.parts[d.worst]; return (w ? partName(d.worst) + ' at ch ' + fmt(w.ch, 2) : '') + (d.pitch ? '; fifth wheel ' + fmt(Math.max(Math.abs(d.pitch.max), Math.abs(d.pitch.min)), 1) + '°' + (d.pitch.over ? ' (over ' + d.pitch.lim + '°)' : '') : ''); };
    const vs = vehShort(), Vs = vs.charAt(0).toUpperCase() + vs.slice(1);
    let h = '<div class="sum">' + card('Grades', !gf.length, gf.length ? gf.length + ' over' : 'All within', K.segs.length + ' grades checked') + card('Changes of grade', !cf.length, cf.length ? cf.length + ' too sharp' : 'All within', K.verts.length + ' changes')
      + card(Vs + ', nose into the property', !dIn.scrapes && !(dIn.pitch && dIn.pitch.over), carTxt(dIn), carSmall(dIn)) + card(Vs + ', nose to the road', !dOut.scrapes && !(dOut.pitch && dOut.pitch.over), carTxt(dOut), carSmall(dOut)) + '</div>';
    const scr = scrapeLines(dIn).concat(scrapeLines(dOut));
    h += K.fails.length || scr.length ? '<ul class="fails">' + K.fails.map(f => '<li class="e">' + esc(f.text) + '</li>').join('') + scr.map(t => '<li class="e">' + esc(t) + '</li>').join('') + '</ul>' : '<p class="note ok">Every grade and change of grade is within the rules, and the ' + esc(vs) + ' clears the profile both ways.</p>';
    h += '<div class="drivebar"><div class="tabs" id="noseTabs"><button type="button" data-n="1"' + (P.nose > 0 ? ' class="on"' : '') + '>Nose in</button><button type="button" data-n="-1"' + (P.nose < 0 ? ' class="on"' : '') + '>Nose out</button></div>'
      + '<input type="range" id="pos" min="0" max="1000" step="1" aria-label="Move the vehicle along the driveway"><button class="btn sm" type="button" id="tight">Tightest spot</button>'
      + '<label class="small muted">Vertical scale <select class="in" id="ve" style="width:auto;display:inline-block"><option value="auto">auto</option><option value="1">1:1</option><option value="2">×2</option><option value="5">×5</option><option value="10">×10</option></select></label></div><div class="now" id="now"></div>';
    h += '<div id="ls"></div><h3 class="small" style="margin:10px 0 2px;text-transform:uppercase;letter-spacing:.05em">Clearance as the ' + esc(vs) + ' drives it</h3><div id="trace"></div>';
    $('out').innerHTML = h;
    $('ve').value = P.ve;
    $('noseTabs').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; P.nose = +b.dataset.n; P.pos = null; $('noseTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); setPos(); keep(); });
    $('pos').addEventListener('input', () => { const d = cur(); P.pos = d.trace[Math.round(+$('pos').value / 1000 * (d.trace.length - 1))].at; draw(); keep(); });
    $('tight').addEventListener('click', () => { P.pos = null; setPos(); });
    $('ve').addEventListener('change', () => { P.ve = $('ve').value; draw(); keep(); });
    setPos();
  }
  const cur = () => P.nose > 0 ? last.K.drive.in : last.K.drive.out;
  const BELLY = ['belly', 'tbelly'], partName = k => ({ belly: PR.norm(P.veh).kind === 'artic' ? 'under the prime mover' : 'under the body', tbelly: 'under the trailer', front: 'under the front', rear: 'under the back' })[k];
  function scrapeLines(d) {
    const o = [], N = d.nose > 0 ? 'Nose in' : 'Nose out', artic = PR.norm(P.veh).kind === 'artic';
    for (const k of ['belly', 'tbelly', 'front', 'rear']) { const w = d.parts[k]; if (w && w.scrapes) o.push(N + ': ' + ({ belly: (artic ? 'the prime mover' : 'the body') + ' scrapes by ' + fmt(-w.margin * 1000, 0) + ' mm', tbelly: 'the trailer scrapes by ' + fmt(-w.margin * 1000, 0) + ' mm', front: 'the front overhang scrapes (' + fmt(-w.margin, 1) + '° short)', rear: (artic ? 'the trailer\'s' : 'the') + ' back overhang scrapes (' + fmt(-w.margin, 1) + '° short)' })[k] + ' at ch ' + fmt(w.ch, 2)); }
    if (d.pitch && d.pitch.over) { const up = Math.abs(d.pitch.max) >= Math.abs(d.pitch.min); o.push(N + ': the trailer pitches ' + fmt(Math.abs(up ? d.pitch.max : d.pitch.min), 1) + '° on the fifth wheel (limit ' + d.pitch.lim + '°) with the drive axles at ch ' + fmt(up ? d.pitch.maxAt : d.pitch.minAt, 2)); }
    return o;
  }
  // the vehicle at the tightest spot unless moved
  function setPos() { const d = cur(); if (P.pos == null) { const w = d.parts[d.worst]; P.pos = w ? w.at : d.trace[0].at; } const i = nearestI(d, P.pos); $('pos').value = Math.round(i / Math.max(1, d.trace.length - 1) * 1000); draw(); }
  const nearestI = (d, x) => { let bi = 0, bd = Infinity; d.trace.forEach((t, i) => { const e = Math.abs(t.at - x); if (e < bd) { bd = e; bi = i; } }); return bi; };
  function draw() {
    if (!last) return; const d = cur(), t = d.trace[nearestI(d, P.pos)], artic = PR.norm(P.veh).kind === 'artic', bad = ['belly', 'tbelly', 'front', 'rear'].some(k => t[k] != null && t[k] < -1e-4);
    $('ls').innerHTML = lsSvg({ w: 980, pose: PR.pose(last.p, P.veh, P.nose, t.at), t });
    const mmTxt = v => v == null ? '–' : fmt(v * 1000, 0) + ' mm', dgTxt = v => v == null ? '–' : fmt(v, 1) + '°';
    $('now').innerHTML = (vehShort().charAt(0).toUpperCase() + vehShort().slice(1)) + ' at ch ' + fmt(t.a, 2) + ' to ' + fmt(t.b, 2) + ' (wheels): ' + (artic ? 'under the prime mover <b>' + mmTxt(t.belly) + '</b>, under the trailer <b>' + mmTxt(t.tbelly) + '</b>' : 'under the body <b>' + mmTxt(t.belly) + '</b>') + ', front <b>' + dgTxt(t.front) + '</b>, back <b>' + dgTxt(t.rear) + '</b> to spare' + (artic ? ', fifth wheel <b>' + sgn(t.pitch, 1) + '°</b>' : '') + (bad ? ' <b style="color:var(--err)">scrapes</b>' : '');
    $('trace').innerHTML = traceSvg(d, t, 980, 184);
  }

  // ---------------------------------------------------------------- the long section (SVG)
  let clipN = 0;
  function lsSvg(o) {
    const p = last.p, K = last.K, G = P.ground && P.ground.pts ? PR.clean(P.ground.pts) : [], W = o.w || 980, m = { l: 68, r: 16, t: 16, b: 160 };
    const xs = p.map(q => q.ch).concat(G.map(q => q.ch)), ys = p.map(q => q.rl).concat(G.map(q => q.rl)); if (o.pose) for (const poly of o.pose.bodies.concat(o.pose.under)) for (const q of poly) { ys.push(q[1]); }
    const vx = o.pose ? o.pose.bodies.concat(o.pose.under).flat().map(q => q[0]) : [];   // wide enough for the whole vehicle
    const x0 = Math.min(...p.map(q => q.ch), ...vx) - 1.5, x1 = Math.max(...p.map(q => q.ch), ...vx) + 1.5, pw = W - m.l - m.r, sx = pw / (x1 - x0);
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
    if (G.length > 1) { const gaps = (P.ground.gaps || []).filter(q => q[1] - q[0] > 0.01), runs = [[]];   // the ground broken where it is off the surface
      G.forEach((q, i) => { if (i && gaps.some(c => G[i - 1].ch <= c[0] + 1e-3 && q.ch >= c[1] - 1e-3)) runs.push([]); runs[runs.length - 1].push([q.ch, q.rl]); });
      g += runs.filter(r => r.length > 1).map(r => '<path d="' + pl(r) + '" fill="none" stroke="#8a6d4b" stroke-width="1.5" stroke-dasharray="5 4"/>').join(''); }
    if (o.pose) { const ps = o.pose; g += ps.bodies.map(bd => '<path d="' + pl(bd) + 'Z" fill="#a4532c" fill-opacity=".12" stroke="#a4532c" stroke-width="1.2"/>').join('') + ps.under.map(u => '<path d="' + pl(u) + '" fill="none" stroke="#a4532c" stroke-width="1.8"/>').join('')
      + ps.wheels.map(q => { const r = Math.max(3, (ps.wr || 0.33) * sx); return '<circle cx="' + X(q[0]) + '" cy="' + (Y(q[1]) - r) + '" r="' + r + '" fill="#fff" fill-opacity=".85" stroke="#000" stroke-width="1.5"/>'; }).join(''); }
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
    g += '<text x="' + (m.l + pw) + '" y="' + (H - 2) + '" text-anchor="end" font-size="10.5" fill="#555">Vertical scale ' + (ve === 1 ? 'true' : '×' + ve) + '. ' + (G.length > 1 ? 'Dashed: the ground. ' : '') + 'The ' + esc(vehShort()) + ', ' + (P.nose > 0 ? 'nose into the property' : 'nose to the road') + '.</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H.toFixed(0) + '" xmlns="http://www.w3.org/2000/svg" font-family="Arial Narrow, Arial, sans-serif" font-size="12">' + g + '</svg>';
  }
  function traceSvg(d, t, W, H) {
    const m = { l: 58, r: 50, t: 10, b: 40 }, pw = W - m.l - m.r, ph = H - m.t - m.b, tr = d.trace, mid = q => (q.a + q.b) / 2, artic = d.kind === 'artic';
    const xs = tr.map(mid), x0 = Math.min(...xs), x1 = Math.max(...xs), fin = a => a.filter(v => v != null && isFinite(v));
    const bm = fin(tr.flatMap(q => [q.belly, q.tbelly]).map(v => v == null ? null : v * 1000)), am = fin(tr.flatMap(q => [q.front, q.rear]));
    let b0 = Math.min(0, ...bm) - 10, b1 = Math.max(...bm) + 10, a0 = Math.min(0, ...am) - 1, a1 = Math.max(...am) + 1;
    { const f = Math.max(-b0 / (b1 - b0), -a0 / (a1 - a0)); b0 = -f * b1 / (1 - f); a0 = -f * a1 / (1 - f); }   // nil clearance at the same height on both scales: below the red line, it scrapes
    const X = x => m.l + (x - x0) / (x1 - x0 || 1) * pw, YB = v => m.t + ph - (v - b0) / (b1 - b0) * ph, YA = v => m.t + ph - (v - a0) / (a1 - a0) * ph;
    const line = (f, Yf) => { let o = '', pen = false; for (const q of tr) { const v = f(q); if (v == null || !isFinite(v)) { pen = false; continue; } o += (pen ? 'L' : 'M') + X(mid(q)).toFixed(1) + ' ' + Yf(v).toFixed(1); pen = true; } return o; };
    let g = '<rect x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#000"/><line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + YB(0) + '" y2="' + YB(0) + '" stroke="#b3261e" stroke-dasharray="5 4"/>';
    g += '<path d="' + line(q => q.belly == null ? null : q.belly * 1000, YB) + '" fill="none" stroke="#000" stroke-width="2"/>' + (artic ? '<path d="' + line(q => q.tbelly == null ? null : q.tbelly * 1000, YB) + '" fill="none" stroke="#000" stroke-width="2" stroke-dasharray="7 3"/>' : '')
      + '<path d="' + line(q => q.front, YA) + '" fill="none" stroke="#a4532c" stroke-width="1.5"/><path d="' + line(q => q.rear, YA) + '" fill="none" stroke="#3b6ea5" stroke-width="1.5"/>';
    g += '<line x1="' + X(mid(t)) + '" x2="' + X(mid(t)) + '" y1="' + m.t + '" y2="' + (m.t + ph) + '" stroke="#555" stroke-dasharray="2 3"/>';
    g += '<text x="' + (m.l - 5) + '" y="' + (YB(b1) + 10) + '" text-anchor="end">' + fmt(b1, 0) + '</text><text x="' + (m.l - 5) + '" y="' + (YB(0) + 4) + '" text-anchor="end">0</text>' + (YB(0) - YB(b0) > 14 ? '<text x="' + (m.l - 5) + '" y="' + (YB(b0)) + '" text-anchor="end">' + fmt(b0, 0) + '</text>' : '')
      + '<text x="' + (m.l + pw + 5) + '" y="' + (YA(a1) + 10) + '" fill="#a4532c">' + fmt(a1, 0) + '°</text><text x="' + (m.l + pw + 5) + '" y="' + (YA(0) + 4) + '" fill="#a4532c">0°</text>'
      + '<text x="' + m.l + '" y="' + (m.t + ph + 14) + '">ch ' + fmt(x0, 1) + '</text><text x="' + (m.l + pw) + '" y="' + (m.t + ph + 14) + '" text-anchor="end">ch ' + fmt(x1, 1) + '</text><text x="' + (m.l + pw / 2) + '" y="' + (m.t + ph + 14) + '" text-anchor="middle" fill="#555">the middle of the wheels</text>'
      + '<text x="' + (m.l + pw / 2) + '" y="' + (H - 4) + '" text-anchor="middle"><tspan font-weight="700">' + (artic ? 'mm under the prime mover (solid) and the trailer (dashed)' : 'mm under the body') + '</tspan>; degrees to spare under the <tspan fill="#a4532c">front</tspan> and the <tspan fill="#3b6ea5">back</tspan>; below the red line it scrapes</text>';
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
  $('csv').addEventListener('click', () => { if (!last) return; const site = S.now().place || {}; save([['Scrape: driveway profile'], ['Project', P.name], ['Site', site.label || ''], ['Rules', P.rule === 'custom' ? 'custom' : PR.RULES[P.rule].name], ['Vehicle', vehName()], ['Property boundary (ch)', P.bnd], []].concat(rows()).map(r => r.map(q).join(',')).join('\r\n') + '\r\n', 'Scrape_' + tidy(P.name || site.label) + '.csv', 'text/csv'); });
  $('print').addEventListener('click', () => { if (!last) return; report(); window.print(); });
  function report() {
    const K = last.K, site = S.now().place || {}, d = new Date(), G = P.ground, Kc = P.cad || {}, kv = a => '<dl class="kv">' + a.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl>';
    const rn = P.rule === 'custom' ? 'Custom' : PR.RULES[P.rule].name, R = P.R, lim = v => v == null ? 'not checked' : fmt(v, v % 1 ? 2 : 0) + '%', vs = vehShort();
    const where = site.label || (Kc.lot ? 'Lot ' + Kc.lot : '') || (G && G.line ? fmt(G.line.a[0], 5) + ', ' + fmt(G.line.a[1], 5) : '') || (P.line ? 'E ' + fmt(P.line.A[0], 2) + ', N ' + fmt(P.line.A[1], 2) : '');
    const ground = G ? (G.from === 'LiDAR' ? 'State LiDAR model' + (G.survey ? ': ' + esc(G.survey) : '') + ', along a ' + fmt(G.len, 2) + ' m line' : G.from === 'surface' ? 'Existing surface ' + esc(G.name || '') + (P.sf && P.sf.ex ? ' (' + esc(P.sf.ex.file) + ')' : '') + (G.gaps && G.gaps.length ? '; off the surface at ' + G.gaps.map(q => 'ch ' + fmt(q[0], 2) + ' to ' + fmt(q[1], 2)).join(', ') : '') : 'pasted') : 'none';
    const line = P.line ? 'from E ' + fmt(P.line.A[0], 3) + ' N ' + fmt(P.line.A[1], 3) + ' to E ' + fmt(P.line.B[0], 3) + ' N ' + fmt(P.line.B[1], 3) + (P.line.zone ? ' (MGA2020 zone ' + P.line.zone + ')' : ' (the surfaces\' coordinates)') + ', ' + fmt(Math.hypot(P.line.B[0] - P.line.A[0], P.line.B[1] - P.line.A[1]), 2) + ' m' : null;
    let h = '<div class="rhead"><h1>' + document.querySelector('h1').innerHTML + '</h1><div class="meta"><b>Driveway profile check</b><br>' + esc(P.name || where) + (P.job ? '<br>Job ' + esc(P.job) : '') + '<br>' + d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) + (P.by ? ' · ' + esc(P.by) : '') + '</div></div>';
    h += '<h2>Site, rules and vehicle</h2>' + kv([['Site', esc(where) || 'not given']].concat(line ? [['Line', line]] : [], [['Ground', ground]], P.designSurf && P.sf && P.sf.de ? [['Design', 'design surface ' + esc(P.sf.de.name) + ' (' + esc(P.sf.de.file) + ') along the line, points within ' + esc($('simpTol').value) + ' mm of it']] : [], [['Property boundary', isFinite(num(P.bnd)) ? 'ch ' + fmt(num(P.bnd), 2) + (Kc.lot ? ' (lot ' + esc(Kc.lot) + ')' : '') : 'not set'], ['Rules', esc(rn)],
      ['Grades', 'inside the property ' + lim(R.maxIn) + ', outside ' + lim(R.maxOut) + (R.first6 != null ? ', first ' + (R.firstLen || 6) + ' m inside ' + lim(R.first6) : '') + (R.longLen != null && R.maxLong != null ? ', ' + lim(R.maxLong) + ' beyond ' + R.longLen + ' m' : '')],
      ['Changes of grade', 'crest ' + lim(R.summit) + ', dip ' + lim(R.sag) + (R.win ? ' in any ' + R.win + ' m of travel' : ' at a point') + (R.minSeg != null ? ', at least ' + R.minSeg + ' m between them' : '')],
      ['Vehicle', esc(vehName()) + '. ' + esc(vehText(P.veh))]]));
    h += '<p class="fine">' + (P.rule !== 'custom' ? esc(PR.RULES[P.rule].src) + ' ' : '') + (P.vehKey !== 'custom' ? esc(PR.VEHICLES[P.vehKey].src) : '') + '</p>';
    const dIn = K.drive.in, dOut = K.drive.out, nm = { belly: PR.norm(P.veh).kind === 'artic' ? 'prime mover ' : 'body ', tbelly: 'trailer ', front: 'front ', rear: 'back ' };
    const dtxt = dd => ['belly', 'tbelly', 'front', 'rear'].map(k => { const w = dd.parts[k]; return w ? nm[k] + (BELLY.includes(k) ? fmt(w.margin * 1000, 0) + ' mm' : fmt(w.margin, 1) + '°') + (w.scrapes ? ' (scrapes)' : '') + ' at ch ' + fmt(w.ch, 2) : ''; }).filter(Boolean).join('; ') + (dd.pitch ? '; fifth wheel ' + sgn(dd.pitch.min, 1) + '° to ' + sgn(dd.pitch.max, 1) + '°' + (dd.pitch.lim ? ' (limit ' + dd.pitch.lim + '°)' : '') : '');
    const pOk = dd => !(dd.pitch && dd.pitch.over), pass = K.ok && pOk(dIn) && pOk(dOut);
    h += '<h2>Result</h2>' + (pass ? '<p><b>Passes:</b> every grade and change of grade is within the rules and the ' + esc(vs) + ' clears the profile both ways.</p>' : '<p><b>Does not pass:</b></p><ul>' + K.fails.map(f => '<li>' + esc(f.text) + '</li>').join('') + scrapeLines(dIn).concat(scrapeLines(dOut)).map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>')
      + kv([['Nose in', dtxt(dIn)], ['Nose out', dtxt(dOut)]]);
    const dd = P.nose > 0 ? dIn : dOut, w = dd.parts[dd.worst];
    h += '<h2>Long section, the ' + esc(vs) + ' at its tightest (' + (P.nose > 0 ? 'nose in' : 'nose out') + ')</h2>' + lsSvg({ w: 760, pose: w ? PR.pose(last.p, P.veh, P.nose, w.at) : null });
    const R2 = rows(); h += '<h2>Points</h2><table class="t"><tr>' + R2[0].map((x, i) => '<th' + (i === 8 ? ' class="l"' : '') + '>' + esc(x) + '</th>').join('') + '</tr>' + R2.slice(1).map(r => '<tr>' + r.map((x, i) => '<td' + (i === 8 ? ' class="l"' : '') + '>' + esc(x) + '</td>').join('') + '</tr>').join('') + '</table>';
    h += '<h2>Method</h2><p>Grades between the points, against the limit for where each one is (inside or outside the property boundary, the first part inside it, long runs); changes of grade at each point, a dip where the grade steepens upward, a crest where it eases, and where the rules give a length of travel, every run of changes closer together than that added up. The vehicle: the ground clearance template, its wheels knife edges on the profile; a single axle on it, an axle group\'s centre at the mean of its axles\' levels; each body\'s clearance above the chord between its supports (a semi-trailer\'s from its kingpin, on the prime mover, to its axle group); lines rising from the last axles at the end angles under the overhangs. It is moved along the profile in 20 mm steps, nose into the property and nose to the road; the profile carries on at its end grades past its ends. Clearances under the bodies measured vertically.' + (G && G.from === 'surface' || P.designSurf ? ' The surfaces cut along the line where it crosses each triangle\'s edges.' : '') + '</p><p class="fine">' + MADE + ', ' + d.toLocaleString('en-AU') + '. Ground levels and lot boundaries © State of Queensland (CC BY 4.0). Check the rules, the vehicle, the levels and the job\'s own requirements before relying on this: no warranty is given.</p>';
    $('report').innerHTML = h;
  }

  // ---------------------------------------------------------------- save, open, and keep the work in this browser
  function keep() { try { localStorage.setItem(STORE, JSON.stringify({ P, site: S.save() })); } catch (e) { /* nothing kept */ } }
  function load(o) {
    if (!o || !o.P) return false; const f = fresh(); P = Object.assign(f, o.P); P.R = Object.assign({}, f.R, o.P.R || {}); P.veh = Object.assign({}, f.veh, o.P.veh || {}); if (!Array.isArray(P.pts) || !P.pts.length) P.pts = f.pts;
    $('pName').value = P.name || ''; $('pJob').value = P.job || ''; $('pBy').value = P.by || ''; if (o.site) S.restore(o.site);
    if (!P.cad && P.ground && (P.ground.lotRing || P.ground.bnd != null)) P.cad = { lot: P.ground.lot, bnd: P.ground.bnd, bndLL: P.ground.bndLL, lotRing: P.ground.lotRing };   // version 1 kept these with the ground
    SF.ex = SF.de = null; P.sf = P.sf || {}; if (P.line && P.line.zone) { $('sfMGA').checked = true; $('sfZone').value = String(P.line.zone); }
    LN.a = P.ground && P.ground.line ? L.latLng(P.ground.line.a) : P.line && P.line.zone ? toLL(P.line.A) : null; LN.b = P.ground && P.ground.line ? L.latLng(P.ground.line.b) : P.line && P.line.zone ? toLL(P.line.B) : null; drawLine();
    if (LN.a && LN.b) map.fitBounds(L.latLngBounds([LN.a, LN.b]).pad(1.2), { maxZoom: 20 });
    sfInfo(); lineXY(); drawRules(); groundInfo(); drawPts(); run(); return true;
  }
  $('save').addEventListener('click', () => { const s = S.save(); save(JSON.stringify({ tool: 'Scrape', version: 2, made: MADE, saved: new Date().toISOString(), P, site: s }, null, 1), 'Scrape_' + tidy(P.name || (s.place && s.place.label)) + '.json', 'application/json'); });
  $('open').addEventListener('click', () => $('openFile').click());
  $('openFile').addEventListener('change', async () => { const f = $('openFile').files[0]; $('openFile').value = ''; if (!f) return; try { const o = JSON.parse(await f.text()); if (o.tool !== 'Scrape') throw new Error('not a Scrape file'); load(o); $('ptsMsg').textContent = 'Opened ' + f.name + '.'; } catch (e) { $('ptsMsg').textContent = 'That file could not be opened (' + e.message + ').'; } });

  let kept = null; try { kept = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { kept = null; }
  const u = new URLSearchParams(location.search);
  if (!(kept && !u.has('lat') && !u.has('q') && load(kept))) { drawRules(); groundInfo(); drawPts(); run(); }
  window.__scrape = { get P() { return P; }, run, load, last: () => last, report, fetchGround, LN, SF, PV, setLine(a, b) { LN.a = L.latLng(a); LN.b = L.latLng(b); drawLine(); lineChanged('map'); return LN.seq; }, setGridLine(A, B) { P.line = { A, B, zone: mgaOn() ? zone() : null }; lineChanged('plan'); }, tmInv };
})();
