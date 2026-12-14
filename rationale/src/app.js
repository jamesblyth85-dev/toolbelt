// Rationale: rational method peak flows to QUDM, for one or more catchments, with the site's IFD from the ARR Data Hub.
(function () {
  'use strict';
  const H = window.Hydro, S = window.Site, $ = id => document.getElementById(id);
  const ITER = '__ITER__', MADE = 'Rationale v1.0 (iteration ' + ITER + ')', STORE = 'rationale.project';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (v, d) => v == null || !isFinite(v) ? '' : (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const num = v => v === '' || v == null ? NaN : +v;
  const newCat = n => ({ name: 'Catchment ' + n, area: '', c: { mode: 'fi', fi: '', land: 'medium', perm: 'med', c10: '' }, tc: { kind: 'set', t: 5 } });
  let P = { name: '', job: '', by: '', cats: [newCat(1)], combine: true, units: 'ls' }, last = null;

  // ---------------------------------------------------------------- the catchments
  const LANDS = Object.entries(H.LAND).map(([k, v]) => [k, v.short || v.name]), PERMS = [['high', 'High perm.'], ['med', 'Medium perm.'], ['low', 'Low perm.']];
  const opt = (list, v) => list.map(([k, n]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  const tcText = t => window.Tc.text(t), tcHow = t => window.Tc.how(t);
  function drawCats() {
    const h = ['<tr><th class="l">Catchment</th><th>Area (m²)</th><th>fi</th><th class="l">C10 from</th><th>C10</th><th>tc (min)</th><th></th></tr>'];
    P.cats.forEach((k, i) => {
      const m = k.c.mode;
      h.push('<tr data-i="' + i + '"><td class="in-cell nm"><input class="in" data-f="name" value="' + esc(k.name) + '"></td>'
        + '<td class="in-cell ar"><input class="in num" data-f="area" type="number" min="0" step="1" value="' + esc(k.area) + '" placeholder="m²"></td>'
        + '<td class="in-cell fi"><input class="in num" data-f="fi" type="number" min="0" max="1" step="0.05" value="' + esc(k.c.fi) + '"' + (m !== 'fi' ? ' disabled title="Not used: C10 comes from the land table or is entered"' : '') + ' placeholder="0-1"></td>'
        + '<td class="in-cell c10"><select class="in" data-f="mode">' + opt([['fi', 'Fraction impervious (Table 4.5.3)'], ['land', '0% impervious land'], ['set', 'Entered']], m) + '</select>'
        + (m === 'land' ? '<div class="two"><select class="in" data-f="land">' + opt(LANDS, k.c.land) + '</select><select class="in" data-f="perm">' + opt(PERMS, k.c.perm) + '</select></div>' : '') + '</td>'
        + '<td class="in-cell" style="width:70px">' + (m === 'set' ? '<input class="in num" data-f="c10" type="number" min="0" max="1" step="0.01" value="' + esc(k.c.c10) + '">' : '<span class="cv" data-cv="' + i + '"></span>') + '</td>'
        + '<td class="in-cell"><div class="tcb"><input class="in num' + (k.tc.kind !== 'set' ? ' auto' : '') + '" data-f="tc" type="number" min="0" step="0.1" value="' + esc(tcText(k.tc)) + '" title="' + esc(tcHow(k.tc)) + '"><button class="btn sm" type="button" data-tc="' + i + '" title="Build up the tc">⏱</button></div></td>'
        + '<td><button class="x" type="button" data-dup="' + i + '" title="Copy this catchment">⧉</button><button class="x" type="button" data-del="' + i + '" title="Remove"' + (P.cats.length < 2 ? ' disabled' : '') + '>✕</button></td></tr>');
    });
    $('cat').innerHTML = h.join('');
    calc();
  }
  $('cat').addEventListener('input', e => {
    const el = e.target, tr = el.closest('tr[data-i]'); if (!tr) return; const k = P.cats[+tr.dataset.i], f = el.dataset.f, v = el.value;
    if (f === 'name') k.name = v; else if (f === 'area') k.area = v; else if (f === 'fi') k.c.fi = v; else if (f === 'c10') k.c.c10 = v;
    else if (f === 'tc') { k.tc = { kind: 'set', t: v }; el.classList.remove('auto'); el.title = 'entered'; }
    else if (f === 'land' || f === 'perm') k.c[f] = v;
    else if (f === 'mode') { k.c.mode = v; return drawCats(); }
    calc();
  });
  $('cat').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.del != null) { P.cats.splice(+b.dataset.del, 1); drawCats(); }
    else if (b.dataset.dup != null) { const k = JSON.parse(JSON.stringify(P.cats[+b.dataset.dup])); k.name += ' (copy)'; P.cats.splice(+b.dataset.dup + 1, 0, k); drawCats(); }
    else if (b.dataset.tc != null) tcOpen(+b.dataset.tc);
  });
  $('add').addEventListener('click', () => { P.cats.push(newCat(P.cats.length + 1)); drawCats(); const r = $('cat').querySelectorAll('tr[data-i]'); const nm = r[r.length - 1].querySelector('[data-f=area]'); if (nm) nm.focus(); });
  for (const [id, f] of [['pName', 'name'], ['pJob', 'job'], ['pBy', 'by']]) $(id).addEventListener('input', () => { P[f] = $(id).value; keep(); });

  function tcOpen(i) { window.Tc.open(P.cats[i].tc, P.cats[i].name, t => { P.cats[i].tc = t; drawCats(); }); }

  // ---------------------------------------------------------------- the flows
  function valid(k) {
    const a = num(k.area), tc = H.tcOf(k.tc), why = [];
    if (!(a > 0)) why.push('area'); if (k.c.mode === 'fi' && !(num(k.c.fi) >= 0 && num(k.c.fi) <= 1)) why.push('fi (0 to 1)'); if (k.c.mode === 'set' && !(num(k.c.c10) > 0 && num(k.c.c10) <= 1)) why.push('C10'); if (!(tc > 0)) why.push('tc');
    return why;
  }
  const kOf = k => ({ area: num(k.area), c: { mode: k.c.mode, fi: num(k.c.fi), land: k.c.land, perm: k.c.perm, c10: num(k.c.c10) }, tc: H.tcOf(k.tc) });
  function calc() {
    keep();
    const now = S.now(), T = now.table, out = $('out'), I10 = T ? H.i10(T) : null;
    document.querySelectorAll('#cat [data-cv]').forEach(el => { const k = P.cats[+el.dataset.cv]; if (!T || !I10) { el.textContent = '–'; el.title = ''; return; } const c = H.c10({ mode: k.c.mode, fi: num(k.c.fi), land: k.c.land, perm: k.c.perm }, I10); el.textContent = isFinite(c.c10) && (k.c.mode !== 'fi' || k.c.fi !== '') ? fmt(c.c10, 2) : '–'; el.title = c.how + (c.note ? '. ' + c.note : ''); });
    if (!T) { last = null; out.innerHTML = '<p class="hint">' + (now.place ? 'Waiting for the design rainfall (step 2).' : 'Find the site (step 1): the flows appear here.') + '</p>'; $('msg').textContent = ''; return; }
    if (!I10) { last = null; out.innerHTML = '<p class="note err">The chosen IFD table has no 1 hour 10% AEP depth, so C10 cannot be read from QUDM Table 4.5.3. Choose another table.</p>'; return; }
    const ok = [], bad = [];
    P.cats.forEach((k, i) => { const w = valid(k); if (w.length) bad.push(esc(k.name || 'Catchment ' + (i + 1)) + ': ' + w.join(', ')); else ok.push({ k, i, R: H.rational(T, kOf(k)) }); });
    const comb = ok.length > 1 && P.combine ? H.combined(T, ok.map(o => kOf(o.k))) : null; last = { T, ok, comb, I10, now };
    const ls = P.units === 'ls', unit = ls ? 'L/s' : 'm³/s', qf = v => v == null ? '–' : ls ? fmt(v * 1000, 1) : fmt(v, 3);
    let h = '<div class="row" style="justify-content:space-between;margin-bottom:6px"><div class="tabs" id="unitTabs"><button type="button" data-u="ls"' + (ls ? ' class="on"' : '') + '>L/s</button><button type="button" data-u="m3"' + (!ls ? ' class="on"' : '') + '>m³/s</button></div>'
      + (ok.length > 1 ? '<label class="chip"><input type="checkbox" id="comb"' + (P.combine ? ' checked' : '') + '>All catchments to one point</label>' : '') + '</div>';
    h += '<div class="scroll"><table class="t" id="res"><tr><th class="l">Catchment</th><th>Area (ha)</th><th>C10</th><th>tc (min)</th>' + H.AEPS.map(a => '<th>' + a.name + (a.ey ? '<span class="sub">' + a.ey + '</span>' : '') + '</th>').join('') + '</tr>';
    for (const o of ok) h += '<tr><td class="l">' + esc(o.k.name) + '</td><td>' + fmt(o.R.Aha, 4) + '</td><td>' + fmt(o.R.c10, 2) + '</td><td>' + fmt(o.R.tc, 1) + '</td>' + o.R.rows.map(r => '<td class="q">' + qf(r.Q) + '</td>').join('') + '</tr>';
    if (comb) h += '<tr class="tot"><td class="l">All to one point<span class="sub">Σ C·A at the longest tc</span></td><td>' + fmt(comb.Aha, 4) + '</td><td></td><td>' + fmt(comb.tc, 1) + '</td>' + comb.rows.map(r => '<td class="q">' + qf(r.Q) + '<span class="sub">Σ peaks ' + qf(r.sum) + '</span></td>').join('') + '</tr>';
    h += '</table></div><p class="hint">Peak flows in ' + unit + ' by AEP. Q = C<sub>y</sub> I A / 360 with C<sub>y</sub> = F<sub>y</sub> × C10 (at most 1.0); I at tc from ' + esc(T.name) + ' (<sup>1</sup>I<sub>10</sub> ' + fmt(I10, 1) + ' mm/h).</p>';
    // the working
    h += '<details class="more"><summary>The working, AEP by AEP</summary><div class="scroll">' + working(ok, comb, unit, qf) + '</div></details>';
    h += '<details class="more"><summary>Design rainfall intensities (mm/h)</summary><div class="scroll">' + ifdTable(T, ok) + '</div></details>';
    out.innerHTML = h;
    const notes = []; for (const o of ok) if (o.R.note) notes.push(esc(o.k.name) + ': ' + esc(o.R.note) + '.'); for (const o of ok) if (+H.tcOf(o.k.tc) < 5) notes.push(esc(o.k.name) + ': tc under 5 minutes, 5 minutes used.');
    $('msg').innerHTML = (bad.length ? '<span class="err">Not worked out yet, as they need: ' + bad.join('; ') + '.</span> ' : '') + notes.join(' ');
    out.querySelectorAll('#unitTabs button').forEach(b => b.addEventListener('click', () => { P.units = b.dataset.u; calc(); }));
    if ($('comb')) $('comb').addEventListener('change', () => { P.combine = $('comb').checked; calc(); });
  }
  function working(ok, comb, unit, qf) {
    let h = '<table class="t"><tr><th class="l">Catchment</th><th class="l">AEP</th><th>F<sub>y</sub></th><th>C10</th><th>C<sub>y</sub></th><th>tc (min)</th><th>I (mm/h)</th><th>A (ha)</th><th>Q (' + unit + ')</th></tr>';
    for (const o of ok) o.R.rows.forEach((r, j) => { h += '<tr>' + (j ? '' : '<td class="l" rowspan="7">' + esc(o.k.name) + '<span class="sub">' + esc(o.R.how) + '</span></td>') + '<td class="l">' + H.aepLabel(r.a) + '</td><td>' + fmt(r.a.fy, 2) + '</td><td>' + fmt(o.R.c10, 2) + '</td><td>' + fmt(r.cy, 2) + '</td><td>' + fmt(o.R.tc, 1) + '</td><td>' + fmt(r.I, 1) + '</td><td>' + fmt(o.R.Aha, 4) + '</td><td>' + qf(r.Q) + '</td></tr>'; });
    if (comb) comb.rows.forEach((r, j) => { h += '<tr class="tot">' + (j ? '' : '<td class="l" rowspan="7">All to one point</td>') + '<td class="l">' + H.aepLabel(r.a) + '</td><td></td><td></td><td>' + fmt(r.cy, 3) + '</td><td>' + fmt(comb.tc, 1) + '</td><td>' + fmt(r.I, 1) + '</td><td>' + fmt(comb.Aha, 4) + '</td><td>' + qf(r.Q) + '</td></tr>'; });
    return h + '</table>';
  }
  function ifdTable(T, ok) {
    const durs = [5, 10, 15, 20, 25, 30, 45, 60, 90, 120], tcs = [...new Set(ok.map(o => Math.round(o.R.tc * 10) / 10))].filter(t => !durs.includes(t));
    const all = durs.concat(tcs).sort((a, b) => a - b);
    return '<table class="t"><tr><th>Duration (min)</th>' + H.AEPS.map(a => '<th>' + a.name + '</th>').join('') + '</tr>' + all.map(d => '<tr' + (tcs.includes(d) ? ' class="tot" title="A catchment\'s tc"' : '') + '><td>' + fmt(d, d % 1 ? 1 : 0) + (tcs.includes(d) ? ' (tc)' : '') + '</td>' + H.AEPS.map(a => '<td>' + fmt(H.intensity(T, d, a.aep), 1) + '</td>').join('') + '</tr>').join('') + '</table>';
  }

  // ---------------------------------------------------------------- copy, CSV, print
  function rowsOut() {
    if (!last) return null; const R = [['Catchment', 'Area (ha)', 'C10', 'tc (min)'].concat(H.AEPS.map(a => H.aepLabel(a) + ' Q (L/s)'))];
    for (const o of last.ok) R.push([o.k.name, +o.R.Aha.toFixed(4), o.R.c10, +o.R.tc.toFixed(1)].concat(o.R.rows.map(r => r.Q == null ? '' : +(r.Q * 1000).toFixed(1))));
    if (last.comb) R.push(['All to one point (sum of C x A at the longest tc)', +last.comb.Aha.toFixed(4), '', +last.comb.tc.toFixed(1)].concat(last.comb.rows.map(r => r.Q == null ? '' : +(r.Q * 1000).toFixed(1))));
    return R;
  }
  function flash(t) { $('msg').textContent = t; }
  $('copy').addEventListener('click', async () => {
    const R = rowsOut(); if (!R) return flash('Nothing to copy yet.'); const t = R.map(r => r.join('\t')).join('\n');
    try { await navigator.clipboard.writeText(t); flash('Copied: paste it into a sheet.'); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand && document.execCommand('copy'); ta.remove(); flash('Copied.'); }
  });
  const q = v => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const tidy = s => String(s || '').replace(/[^A-Za-z0-9 .-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).replace(/ /g, '_') || 'site';
  function save(text, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000); }
  $('csv').addEventListener('click', () => {
    if (!last) return flash('Nothing to save yet.'); const R = rowsOut(), W = [['Catchment', 'AEP', 'Fy', 'C10', 'Cy', 'tc (min)', 'I (mm/h)', 'A (ha)', 'Q (m3/s)', 'Q (L/s)']];
    for (const o of last.ok) for (const r of o.R.rows) W.push([o.k.name, H.aepLabel(r.a), r.a.fy, o.R.c10, r.cy, +o.R.tc.toFixed(1), r.I, +o.R.Aha.toFixed(4), r.Q == null ? '' : +r.Q.toFixed(4), r.Q == null ? '' : +(r.Q * 1000).toFixed(1)]);
    const p = last.now.place || {}, head = [['Rationale: rational method (QUDM)'], ['Project', P.name], ['Job', P.job], ['Site', p.label || ''], ['Latitude', p.lat], ['Longitude', p.lon], ['IFD', last.T.name], ['1I10 (mm/h)', +last.I10.toFixed(1)], ['Made', MADE + ', ' + new Date().toLocaleString('en-AU')], []];
    save(head.concat(R, [[]], W).map(r => r.map(q).join(',')).join('\r\n') + '\r\n', 'Rationale_' + tidy(P.name || p.label) + '.csv', 'text/csv');
  });
  $('print').addEventListener('click', () => { if (!last) return flash('Nothing to print yet.'); report(); window.print(); });
  function report() {
    const L = last, p = L.now.place || {}, H2 = window.RaindownCore.parseHub(L.now.raw || ''), d = new Date();
    const kv = (a) => '<dl class="kv">' + a.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl>';
    let h = '<div class="rhead"><h1>' + document.querySelector('h1').innerHTML + '</h1><div class="meta"><b>Rational method calculation</b><br>' + esc(P.name || p.label || '') + (P.job ? '<br>Job ' + esc(P.job) : '') + '<br>' + d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) + (P.by ? ' · ' + esc(P.by) : '') + '</div></div>';
    h += '<h2>Site and design rainfall</h2>' + kv([['Site', esc(p.label || '')], ['Latitude, longitude', p.lat != null ? p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) : ''], ['IFD', esc(L.T.name) + ' (ARR Data Hub' + (H2.version ? ' ' + esc(H2.version) : '') + ')'], ['<sup>1</sup>I<sub>10</sub>', fmt(L.I10, 1) + ' mm/h (1 hour, 10% AEP)']]);
    h += '<h2>Method</h2><p>Rational method to the Queensland Urban Drainage Manual (QUDM): Q = C<sub>y</sub> I A / 360 (Q m³/s, I mm/h, A ha). C<sub>y</sub> = F<sub>y</sub> × C10, at most 1.0 (QUDM Table 4.5.2). C10 from QUDM Table 4.5.3 by the fraction impervious and <sup>1</sup>I<sub>10</sub>, read straight between its columns, from the 0% impervious land table, or as entered. I is the intensity for a storm of duration tc, read log-log between the IFD table\'s durations; tc is at least 5 minutes. C10 and C<sub>y</sub> are rounded to 2 places and I to 0.1 mm/h before Q is worked out.</p>';
    h += '<h2>Catchments</h2><table class="t"><tr><th class="l">Catchment</th><th>Area (m²)</th><th>fi</th><th>C10</th><th class="l">C10 from</th><th>tc (min)</th><th class="l">tc from</th></tr>' + L.ok.map(o => '<tr><td class="l">' + esc(o.k.name) + '</td><td>' + fmt(num(o.k.area), 0) + '</td><td>' + (o.k.c.mode === 'fi' ? fmt(num(o.k.c.fi), 2) : '') + '</td><td>' + fmt(o.R.c10, 2) + '</td><td class="l" style="white-space:normal">' + esc(o.R.how) + '</td><td>' + fmt(o.R.tc, 1) + '</td><td class="l" style="white-space:normal">' + esc(tcHow(o.k.tc)) + '</td></tr>').join('') + '</table>';
    const qf = v => v == null ? '–' : fmt(v * 1000, 1);
    h += '<h2>Peak flows (L/s)</h2><table class="t"><tr><th class="l">Catchment</th><th>tc (min)</th>' + H.AEPS.map(a => '<th>' + H.aepLabel(a).replace(' AEP', '') + '</th>').join('') + '</tr>' + L.ok.map(o => '<tr><td class="l">' + esc(o.k.name) + '</td><td>' + fmt(o.R.tc, 1) + '</td>' + o.R.rows.map(r => '<td>' + qf(r.Q) + '</td>').join('') + '</tr>').join('')
      + (L.comb ? '<tr class="tot"><td class="l">All to one point (Σ C·A at the longest tc)</td><td>' + fmt(L.comb.tc, 1) + '</td>' + L.comb.rows.map(r => '<td>' + qf(r.Q) + '</td>').join('') + '</tr>' : '') + '</table>';
    h += '<h2>Working</h2>' + working(L.ok, L.comb, 'L/s', qf);
    h += '<p class="fine">' + MADE + ', ' + d.toLocaleString('en-AU') + '. Design rainfall: ARR Data Hub, Bureau of Meteorology (CC BY 4.0). Check every figure against what the council or the job asks for: no warranty is given.</p>';
    $('report').innerHTML = h;
  }

  // ---------------------------------------------------------------- save, open, and keep the work in this browser
  function keep() { try { localStorage.setItem(STORE, JSON.stringify({ P, site: S.save() })); } catch (e) { /* private mode: nothing kept */ } }
  function load(o) {
    if (!o || !o.P) return false; P = Object.assign({ name: '', job: '', by: '', cats: [newCat(1)], combine: true, units: 'ls' }, o.P); if (!P.cats.length) P.cats = [newCat(1)];
    $('pName').value = P.name || ''; $('pJob').value = P.job || ''; $('pBy').value = P.by || ''; if (o.site) S.restore(o.site); drawCats(); return true;
  }
  $('save').addEventListener('click', () => { const s = S.save(); save(JSON.stringify({ tool: 'Rationale', version: 1, made: MADE, saved: new Date().toISOString(), P, site: s }, null, 1), 'Rationale_' + tidy(P.name || (s.place && s.place.label)) + '.json', 'application/json'); flash('Saved: open it again with Open.'); });
  $('open').addEventListener('click', () => $('openFile').click());
  $('openFile').addEventListener('change', async () => { const f = $('openFile').files[0]; $('openFile').value = ''; if (!f) return; try { const o = JSON.parse(await f.text()); if (o.tool !== 'Rationale') throw new Error('not a Rationale file'); load(o); flash('Opened ' + f.name + '.'); } catch (e) { flash('That file could not be opened (' + e.message + ').'); } });

  S.on(() => calc());
  let kept = null; try { kept = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { kept = null; }
  if (!(kept && !new URLSearchParams(location.search).has('lat') && !new URLSearchParams(location.search).has('q') && load(kept))) drawCats();
  window.__rationale = { get P() { return P; }, calc, load, last: () => last, report };
})();
