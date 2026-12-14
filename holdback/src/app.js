// Holdback: first-pass on-site detention. The PSD from the pre-developed site, the developed site split into the part that drains to the storage
// and the part that bypasses it, a tank with stacked orifices and an overflow weir (and a tailwater, if any), sized and checked by routing storms
// through it: the rational method's (QUDM, 5 minutes to 24 hours) or the ARR 2019 ensemble (losses, pre-burst and temporal patterns from the Data Hub).
(function () {
  'use strict';
  const H = window.Hydro, S = window.Site, $ = id => document.getElementById(id);
  const ITER = '__ITER__', MADE = 'Holdback v1.1 (iteration ' + ITER + ')', STORE = 'holdback.project';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (v, d) => v == null || !isFinite(v) ? '' : (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const num = v => v === '' || v == null ? NaN : +v;
  const cat = (mode, fi, t) => ({ c: { mode, fi, land: 'medium', perm: 'med', c10: '' }, tc: { kind: 'set', t } });
  const fresh = () => ({ name: '', job: '', author: '', area: '', osdArea: '', pre: cat('land', 0, 10), osd: cat('fi', 0.9, 5), by: cat('fi', 0.3, 5), psd: {}, method: 'rational',
    arr: { pil: '', pcl: '', iil: 1.5, icl: 0, pre: '1', stat: 'mean', maxDur: '1440' },
    st: { top: 1.2, area: '', len: '', rl: '', cd: 0.6, dmin: 50, wl: 1.0, cw: 1.7, tw: '', control: ['39', '10', '1'], checks: ['63', '39', '18', '10', '5', '2', '1'] }, ori: [], areaAuto: null, chartId: '1' });
  const arrOn = () => P.method === 'arr';
  let P = fresh(), last = null;

  // ---------------------------------------------------------------- the catchments
  const LANDS = Object.entries(H.LAND).map(([k, v]) => [k, v.short || v.name]), PERMS = [['high', 'High perm.'], ['med', 'Medium perm.'], ['low', 'Low perm.']];
  const opt = (list, v) => list.map(([k, n]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  const ROWS = [['pre', 'Whole site, before (for the PSD)'], ['osd', 'Developed: drains to the storage'], ['by', 'Developed: bypasses the storage']];
  const byArea = () => num(P.area) - num(P.osdArea);
  function drawCats() {
    const h = ['<tr><th class="l">Catchment</th><th>Area (m²)</th><th>fi</th><th class="l cc">C10 from</th><th class="cc">C10</th><th>tc (min)</th></tr>'];
    for (const [k, name] of ROWS) {
      const r = P[k], m = r.c.mode, area = k === 'pre' ? '<input class="in num" data-f="area" type="number" min="0" step="1" value="' + esc(P.area) + '" placeholder="site m²">' : k === 'osd' ? '<input class="in num" data-f="osdArea" type="number" min="0" step="1" value="' + esc(P.osdArea) + '" placeholder="m²">' : '<span id="byArea" title="The site less the part that drains to the storage"></span>';
      h.push('<tr data-k="' + k + '"><td class="l">' + name + '</td><td class="in-cell ar">' + area + '</td>'
        + '<td class="in-cell fi"><input class="in num" data-f="fi" type="number" min="0" max="1" step="0.05" value="' + esc(r.c.fi) + '"' + (m !== 'fi' && !arrOn() ? ' disabled' : '') + ' placeholder="0-1"></td>'
        + '<td class="in-cell c10 cc"><select class="in" data-f="mode">' + opt([['fi', 'Fraction impervious (Table 4.5.3)'], ['land', '0% impervious land'], ['set', 'Entered']], m) + '</select>' + (m === 'land' ? '<div class="two"><select class="in" data-f="land">' + opt(LANDS, r.c.land) + '</select><select class="in" data-f="perm">' + opt(PERMS, r.c.perm) + '</select></div>' : '') + '</td>'
        + '<td class="in-cell cc" style="width:70px">' + (m === 'set' ? '<input class="in num" data-f="c10" type="number" min="0" max="1" step="0.01" value="' + esc(r.c.c10) + '">' : '<span data-cv="' + k + '"></span>') + '</td>'
        + '<td class="in-cell"><div class="tcb"><input class="in num' + (r.tc.kind !== 'set' ? ' auto' : '') + '" data-f="tc" type="number" min="0" step="0.1" value="' + esc(window.Tc.text(r.tc)) + '" title="' + esc(window.Tc.how(r.tc)) + '"><button class="btn sm" type="button" data-tc="' + k + '" title="Build up the tc">⏱</button></div></td></tr>');
    }
    $('cats').innerHTML = h.join(''); $('cats').classList.toggle('arr', arrOn()); drawMethod();
    $('psd').innerHTML = '<tr><th class="l">AEP</th>' + H.AEPS.map(a => '<th>' + a.name + (a.ey ? '<span class="sub">' + a.ey + '</span>' : '') + '</th>').join('') + '</tr><tr><td class="l">Pre-developed peak (L/s)</td>' + H.AEPS.map(a => '<td data-pre="' + a.id + '"></td>').join('') + '</tr><tr><td class="l">PSD entered (L/s)</td>' + H.AEPS.map(a => '<td class="in-cell"><input class="in num" data-psd="' + a.id + '" type="number" min="0" step="0.1" value="' + esc(P.psd[a.id] == null ? '' : P.psd[a.id]) + '"></td>').join('') + '</tr>';
    run();
  }
  $('cats').addEventListener('input', e => {
    const el = e.target, tr = el.closest('tr[data-k]'); if (!tr) return; const k = tr.dataset.k, r = P[k], f = el.dataset.f, v = el.value;
    if (f === 'area') P.area = v; else if (f === 'osdArea') P.osdArea = v; else if (f === 'fi') r.c.fi = v; else if (f === 'c10') r.c.c10 = v; else if (f === 'land' || f === 'perm') r.c[f] = v;
    else if (f === 'tc') { r.tc = { kind: 'set', t: v }; el.classList.remove('auto'); el.title = 'entered'; }
    else if (f === 'mode') { r.c.mode = v; return drawCats(); }
    stale(); run();
  });
  $('cats').addEventListener('click', e => { const b = e.target.closest('[data-tc]'); if (!b) return; const k = b.dataset.tc; window.Tc.open(P[k].tc, ROWS.find(r => r[0] === k)[1], t => { P[k].tc = t; stale(); drawCats(); }); });
  $('psd').addEventListener('input', e => { const id = e.target.dataset.psd; if (!id) return; if (e.target.value === '') delete P.psd[id]; else P.psd[id] = e.target.value; stale(); run(); });
  for (const [id, f] of [['pName', 'name'], ['pJob', 'job'], ['pBy', 'author']]) $(id).addEventListener('input', () => { P[f] = $(id).value; keep(); });

  // ---------------------------------------------------------------- the method: rational or the ARR ensemble
  const AR = [['aPil', 'pil'], ['aPcl', 'pcl'], ['aIil', 'iil'], ['aIcl', 'icl'], ['aPre', 'pre'], ['aStat', 'stat'], ['aMax', 'maxDur']];
  function hubLoss() { const raw = S.now().raw; if (!raw) return null; const L = window.RaindownCore.kv(window.RaindownCore.find(window.RaindownCore.parseHub(raw), 'LOSSES')); const il = num(L['Storm Initial Losses (mm)']), cl = num(L['Storm Continuing Losses (mm/h)']); return isFinite(il) && isFinite(cl) ? { il, cl } : null; }
  function hubPre() { const raw = S.now().raw; if (!raw) return null; const C2 = window.RaindownCore, b = C2.find(C2.parseHub(raw), 'PREBURST'); return b && C2.isPre(b) ? C2.preTable(b) : null; }
  function drawMethod() {
    document.querySelectorAll('#method button').forEach(b => b.classList.toggle('on', b.dataset.m === P.method)); $('arrBox').hidden = !arrOn();
    $('psdHint').textContent = 'The PSD is the pre-developed site\'s peak flow (the whole site, ' + (arrOn() ? 'by the same ARR ensemble, with its fi as the impervious fraction)' : 'by the rational method)');
    $('methodHint').textContent = arrOn() ? 'Losses, pre-burst and 10 temporal patterns a duration, from the ARR Data Hub.' : 'C10 and the rational method\'s storms, as QUDM.';
    for (const [id, f] of AR) $(id).value = P.arr[f] == null ? '' : P.arr[f];
    const L = hubLoss(); $('aPil').placeholder = L ? 'Data Hub: ' + L.il : 'from the Data Hub'; $('aPcl').placeholder = L ? 'Data Hub: ' + L.cl : 'from the Data Hub';
    tpInfo();
  }
  function tpInfo() {
    const n = S.now(), el = $('tpInfo'); if (!el) return;
    const L = hubLoss(); if ($('aPil')) { $('aPil').placeholder = L ? 'Data Hub: ' + L.il : 'from the Data Hub'; $('aPcl').placeholder = L ? 'Data Hub: ' + L.cl : 'from the Data Hub'; }
    if (n.pat) { const c = H.parsePatterns(n.pat.text).length; el.innerHTML = esc(n.pat.code) + ': ' + c + ' patterns <span class="muted">(' + esc(n.pat.from) + ')</span>'; }
    else if (n.patMsg === 'busy') el.innerHTML = '<span class="spin"></span>Fetching the ' + esc(n.tpCode) + ' patterns…';
    else el.innerHTML = n.patMsg || (n.raw ? 'None yet' : 'Find the site first');
  }
  $('method').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b || b.dataset.m === P.method) return; P.method = b.dataset.m; stale(); drawCats(); });
  for (const [id, f] of AR) $(id).addEventListener('input', () => { P.arr[f] = $(id).value; stale(); run(); });
  $('tpFile').addEventListener('change', () => { const f = $('tpFile').files[0]; $('tpFile').value = ''; if (f) S.loadPatterns(f); });

  // ---------------------------------------------------------------- the storage and outlets
  const ST = [['sTop', 'top'], ['sArea', 'area'], ['sLen', 'len'], ['sRL', 'rl'], ['sCd', 'cd'], ['sDmin', 'dmin'], ['sWL', 'wl'], ['sCw', 'cw'], ['sTw', 'tw']];
  function drawStore() {
    for (const [id, f] of ST) $(id).value = P.st[f] == null ? '' : P.st[f];
    const chips = (el, key) => { $(el).innerHTML = H.AEPS.map(a => '<label class="chip"><input type="checkbox" data-a="' + a.id + '"' + (P.st[key].includes(a.id) ? ' checked' : '') + '>' + a.name + (a.ey ? ' (' + a.ey + ')' : '') + '</label>').join(''); };
    chips('ctrl', 'control'); chips('chk', 'checks'); areaHint(); drawOri(); twHint();
  }
  function areaHint() { $('sArea').placeholder = P.areaAuto ? 'auto: ' + fmt(P.areaAuto, 1) : 'auto'; }
  for (const [id, f] of ST) $(id).addEventListener('input', () => { P.st[f] = $(id).value; if (f === 'area' || f === 'top' || f === 'dmin' || f === 'cd' || f === 'tw') stale(); if (f === 'tw' || f === 'rl') twHint(); run(); });
  function twHint() { const t = num(P.st.tw); $('twHint').textContent = isFinite(t) && P.st.tw !== '' ? 'Tailwater ' + fmt(t, 2) + ' m above the floor' + (rl(0) ? ' (RL ' + rl(t) + ')' : '') + ': the outlets below it work against it; nothing flows back into the tank.' : 'Blank for a free outfall. A level here (from the floor) drowns the outlets below it; nothing flows back into the tank.'; }
  for (const [el, key] of [['ctrl', 'control'], ['chk', 'checks']]) $(el).addEventListener('change', e => { const id = e.target.dataset.a; if (!id) return; const L = new Set(P.st[key]); if (e.target.checked) L.add(id); else L.delete(id); P.st[key] = H.AEPS.map(a => a.id).filter(x => L.has(x)); if (key === 'control') stale(); run(); });
  const rl = d => P.st.rl !== '' && isFinite(num(P.st.rl)) ? fmt(num(P.st.rl) + d, 3) : '';
  function drawOri() {
    const h = ['<tr><th>#</th><th>Diameter (mm)</th><th>Invert above floor (m)</th><th>Invert RL</th><th class="l">Set by</th><th></th></tr>'];
    P.ori.forEach((o, i) => h.push('<tr data-o="' + i + '"><td>' + (i + 1) + '</td><td class="in-cell"><input class="in num" data-g="d" type="number" min="5" step="5" value="' + esc(o.d) + '"></td><td class="in-cell"><input class="in num" data-g="inv" type="number" min="0" step="0.01" value="' + esc(o.inv) + '"></td><td>' + rl(num(o.inv)) + '</td><td class="l">' + (o.aep ? H.aepLabel(H.aepById(o.aep)) : 'entered') + '</td><td><button class="x" type="button" data-rm="' + i + '" title="Remove">✕</button></td></tr>'));
    if (!P.ori.length) h.push('<tr><td colspan="6" class="l muted">No orifices yet: auto-size, or add them.</td></tr>');
    $('ori').innerHTML = h.join('');
  }
  $('ori').addEventListener('input', e => { const r = e.target.closest('[data-o]'); if (!r) return; const o = P.ori[+r.dataset.o]; o[e.target.dataset.g] = e.target.value; o.aep = ''; r.children[3].textContent = rl(num(o.inv)); r.children[4].textContent = 'entered'; run(); });
  $('ori').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { P.ori.splice(+b.dataset.rm, 1); drawOri(); run(); } });
  $('addOri').addEventListener('click', () => { const top = P.ori.length ? num(P.ori[P.ori.length - 1].inv) + 0.2 : 0; P.ori.push({ d: 100, inv: +(top || 0).toFixed(2), aep: '' }); drawOri(); run(); });
  // a change to the site or the targets: say the tank was sized for something else
  // (the tank already sized stays, and is checked against the new inputs)
  function stale() { if (P.areaAuto || P.ori.length) $('autoMsg').textContent = 'The inputs changed: the check below is for the tank as it is. Auto-size again to resize it.'; }

  // ---------------------------------------------------------------- the site for Hydro
  function siteOf() {
    const T = S.now().table, why = []; if (!T) return { why: [S.now().place ? 'the design rainfall (step 2)' : 'the site (step 1)'] };
    if (!H.i10(T)) return { why: ['an IFD table with the 1 hour 10% AEP'] };
    const A = num(P.area), Ao = num(P.osdArea), Ab = A - Ao;
    if (!(A > 0)) why.push('the site area'); if (!(Ao > 0)) why.push('the area to the storage'); else if (Ab < -1e-9) why.push('an area to the storage no bigger than the site');
    const c = r => ({ mode: r.c.mode, fi: num(r.c.fi), land: r.c.land, perm: r.c.perm, c10: num(r.c.c10) });
    const arr = arrOn();
    for (const [k, name] of ROWS) { if (k === 'by' && !(Ab > 0)) continue; const r = P[k]; if ((r.c.mode === 'fi' || arr) && !(num(r.c.fi) >= 0 && num(r.c.fi) <= 1)) why.push('fi for ' + name.toLowerCase()); if (!arr && r.c.mode === 'set' && !(num(r.c.c10) > 0)) why.push('C10 for ' + name.toLowerCase()); if (!(H.tcOf(r.tc) > 0)) why.push('tc for ' + name.toLowerCase()); }
    let X = null;
    if (arr) {
      const n = S.now(), L = hubLoss(), il = P.arr.pil !== '' ? num(P.arr.pil) : L ? L.il : NaN, cl = P.arr.pcl !== '' ? num(P.arr.pcl) : L ? L.cl : NaN;
      if (!n.pat) why.push(n.patMsg === 'busy' ? 'the temporal patterns (still coming)' : 'the temporal patterns (load the Data Hub\'s zip)');
      if (!(il >= 0) || !(cl >= 0)) why.push('the pervious losses (the Data Hub sent none: enter them)'); if (!(num(P.arr.iil) >= 0) || !(num(P.arr.icl) >= 0)) why.push('the impervious losses');
      if (n.pat) { X = { pats: H.parsePatterns(n.pat.text), pre: hubPre(), loss: { perv: { il, cl }, imp: { il: num(P.arr.iil), cl: num(P.arr.icl) } }, preburst: P.arr.pre !== '0', stat: P.arr.stat, maxDur: num(P.arr.maxDur) || 1440 }; if (!X.pats.length) why.push('temporal patterns the page can read'); }
    }
    if (why.length) return { why };
    const k = (r, area) => ({ area, c: c(r), tc: H.tcOf(r.tc), fi: num(r.c.fi) || 0 });
    return { site: { T, area: A, pre: k(P.pre, A), osd: k(P.osd, Ao), by: Ab > 0.0001 ? k(P.by, Ab) : null, psd: P.psd, method: arr ? 'arr' : 'rational', arr: X } };
  }
  const areaUsed = () => num(P.st.area) > 0 ? num(P.st.area) : P.areaAuto;
  function designOf() {
    const top = num(P.st.top), A = areaUsed(); if (!(top > 0) || !(A > 0)) return null;
    return { storage: { kind: 'tank', area: A }, top, outlets: { cd: num(P.st.cd) || 0.6, orifices: P.ori.filter(o => num(o.d) > 0).map(o => ({ d: num(o.d) / 1000, inv: num(o.inv) || 0 })), weir: { L: num(P.st.wl) || 0, cw: num(P.st.cw) || 1.7, crest: top }, tw: P.st.tw === '' ? null : num(P.st.tw) } };
  }

  // ---------------------------------------------------------------- auto-size
  $('auto').addEventListener('click', () => {
    const s = siteOf(); if (!s.site) { $('autoMsg').textContent = 'Fill in ' + s.why.join(', ') + ' first.'; return; }
    if (!(num(P.st.top) > 0)) { $('autoMsg').textContent = 'Fill in the depth to the overflow first.'; return; }
    if (!P.st.control.length) { $('autoMsg').textContent = 'Tick at least one AEP to set an orifice.'; return; }
    $('autoMsg').innerHTML = '<span class="spin"></span>Sizing…' + (arrOn() ? ' The ensemble takes a few seconds.' : ''); document.body.classList.add('busy-on');
    setTimeout(() => {
      try {
        const t0 = performance.now(), R = H.autosize(s.site, { top: num(P.st.top), area: num(P.st.area) > 0 ? num(P.st.area) : '', dMin: (num(P.st.dmin) || 50) / 1000, control: P.st.control, checks: P.st.checks, outlets: { cd: num(P.st.cd) || 0.6, weir: { L: num(P.st.wl) || 0, cw: num(P.st.cw) || 1.7 }, tw: P.st.tw === '' ? null : num(P.st.tw) } });
        if (!(num(P.st.area) > 0)) P.areaAuto = R.design.storage.area;
        P.ori = R.design.outlets.orifices.map(o => ({ d: Math.round(o.d * 1000), inv: +o.inv.toFixed(2), aep: o.aep }));
        $('autoMsg').textContent = (R.ok ? 'Sized in ' + fmt((performance.now() - t0) / 1000, 1) + ' s.' : 'Could not size it.') + (R.notes.length ? ' ' + R.notes.join(' ') : '');
        drawStore(); run();
      } catch (e) { console.error(e); $('autoMsg').textContent = 'Something went wrong: ' + e.message; }
      finally { document.body.classList.remove('busy-on'); }
    }, 60);
  });

  // ---------------------------------------------------------------- the check
  const LS = v => v == null || !isFinite(v) ? '–' : fmt(v * 1000, 1);
  let runT = null;
  function run() { clearTimeout(runT); if (arrOn()) { runT = setTimeout(runNow, 250); keep(); } else runNow(); }
  function runNow() {
    keep(); tpInfo();
    const s = siteOf(), T = S.now().table, I10 = T ? H.i10(T) : null;
    // the C10 shown in the catchment table, and the bypass area
    const ba = byArea(); if ($('byArea')) $('byArea').textContent = isFinite(ba) ? fmt(Math.max(ba, 0), 0) : '–';
    document.querySelectorAll('#cats [data-cv]').forEach(el => { const r = P[el.dataset.cv]; if (!I10) { el.textContent = '–'; return; } const c = H.c10({ mode: r.c.mode, fi: num(r.c.fi), land: r.c.land, perm: r.c.perm }, I10); el.textContent = r.c.mode === 'fi' && r.c.fi === '' ? '–' : fmt(c.c10, 2); el.title = c.how + (c.note ? '. ' + c.note : ''); });
    if (!s.site) { last = null; $('out').innerHTML = '<p class="hint">Still needed: ' + esc(s.why.join(', ')) + '.</p>'; document.querySelectorAll('[data-pre]').forEach(td => { td.textContent = ''; }); $('msg').textContent = ''; return; }
    const Fs = H.siteFlows(s.site); Fs.forEach(F => { const td = document.querySelector('[data-pre="' + F.a.id + '"]'); if (td) td.textContent = LS(F.Qpre); });
    const D = designOf();
    if (!D) { last = { s, D: null, Fs }; $('out').innerHTML = unmitTable(s.site, Fs) + '<p class="note">Auto-size the storage (step 4), or enter its plan area and orifices, to check it.</p>'; $('msg').textContent = ''; return; }
    const K = H.check(s.site, D), chk = new Set(P.st.checks); last = { s, D, K, Fs };
    const tank = tankDims(D), used = Math.max(...K.filter(E => chk.has(E.F.a.id) && E.h).map(E => E.h.peakV), 0), fails = K.filter(E => chk.has(E.F.a.id) && !E.ok), spills = K.filter(E => chk.has(E.F.a.id) && E.spills);
    let h = '<div class="sum"><div><small>Tank plan area</small><b>' + fmt(D.storage.area, 1) + ' m²</b><small>' + tank.dims + '</small></div><div><small>Volume to the overflow</small><b>' + fmt(tank.vol, 1) + ' m³</b><small>' + fmt(D.top, 2) + ' m deep</small></div>'
      + '<div><small>Most it holds in a design storm</small><b>' + fmt(used, 1) + ' m³</b><small>' + (tank.vol ? fmt(used / tank.vol * 100, 0) + '% of it' : '') + '</small></div>'
      + '<div class="' + (fails.length || spills.length ? 'bad' : 'good') + '"><small>Against the PSD</small><b>' + (fails.length ? fails.length + ' AEP' + (fails.length > 1 ? 's' : '') + ' over' : spills.length ? 'Spills' : 'All met') + '</b><small>' + (fails.length ? fails.map(E => E.F.a.name).join(', ') : spills.length ? 'over the weir in ' + spills.map(E => E.F.a.name).join(', ') : P.st.checks.length + ' AEPs checked') + '</small></div></div>';
    h += '<div class="scroll"><table class="t" id="res"><tr><th class="l">AEP</th><th>PSD<span class="sub">L/s</span></th><th>Developed, no OSD<span class="sub">L/s</span></th><th>Developed, with OSD<span class="sub">L/s</span></th><th>Tank outflow<span class="sub">L/s</span></th><th>Bypass<span class="sub">L/s</span></th><th>Critical storm<span class="sub">min</span></th><th>Peak level<span class="sub">m above floor' + (rl(0) ? ' (RL)' : '') + '</span></th><th>Storage used<span class="sub">m³</span></th><th>PSD met</th></tr>';
    for (const E of K) {
      const c = chk.has(E.F.a.id), q = E.q, hh = E.h, byPk = q ? q.peakX : 0;
      h += '<tr' + (c ? '' : ' class="muted"') + '><td class="l">' + H.aepLabel(E.F.a) + '</td><td>' + LS(E.F.psd) + (E.F.psdGiven ? '<span class="sub">entered</span>' : '') + '</td><td>' + LS(E.unmit) + '</td><td><b>' + LS(q && q.peakT) + '</b></td><td>' + LS(q && q.peakQ) + '</td><td>' + (s.site.by ? LS(byPk) : '–') + '</td><td>' + (q ? fmt(q.td, q.td % 1 ? 1 : 0) : '') + (q && q.repT && q.repT.pat ? '<span class="sub">TP ' + esc(q.repT.pat) + '</span>' : '') + (hh && hh.td !== q.td ? '<span class="sub">level ' + fmt(hh.td, 0) + '</span>' : '') + '</td>'
        + '<td>' + (hh ? fmt(hh.peakH, 3) + (rl(0) ? '<span class="sub">' + rl(hh.peakH) + '</span>' : '') : '') + '</td><td>' + (hh ? fmt(hh.peakV, 1) : '') + '</td><td class="' + (!c ? '' : E.ok && !E.spills ? 'ok' : 'bad') + '">' + (!c ? 'not checked' : E.ok ? (E.spills ? '✓ spills' : '✓') : '✕ ' + LS(q.peakT - E.F.psd) + ' over') + '</td></tr>';
    }
    const tw = D.outlets.tw, ens = s.site.method === 'arr', st2 = ens ? (s.site.arr.stat === 'median' ? 'median' : 'mean') : '';
    h += '</table></div><p class="hint">' + (ens ? 'ARR 2019 ensemble: each duration runs the 10 temporal patterns of the AEP\'s band; every figure is the ' + st2 + ' of the 10 peaks, and the critical storm is the duration with the largest ' + st2 + ' site discharge (TP: the pattern nearest that ' + st2 + ', drawn below). PSD: the pre-developed site\'s ' + st2 + ' peak the same way.' : 'The site\'s discharge is the tank\'s outflow plus the bypass, the largest over storms of 5 minutes to 24 hours; the critical storm is the one that gives it. Rational method inflows (QUDM), routed through the tank.') + ' ' + (tw != null ? 'Tailwater ' + fmt(tw, 2) + ' m above the floor.' : 'A free outfall.') + '</p>';
    h += '<h3 class="small" style="margin:12px 0 0;text-transform:uppercase;letter-spacing:.05em">Hydrograph in the critical storm</h3><div class="tabs" id="chartTabs">' + H.AEPS.map(a => '<button type="button" data-c="' + a.id + '"' + (a.id === P.chartId ? ' class="on"' : '') + '>' + a.name + '</button>').join('') + '</div><div id="chart"></div>';
    $('out').innerHTML = h;
    $('chartTabs').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; P.chartId = b.dataset.c; $('chartTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); drawChart(); keep(); });
    drawChart();
    const notes = []; if (K.some(E => E.h && E.h.td === E.lastStorm && E.h.td >= 60 && E.h.td < (ens ? 4320 : 1440))) notes.push('In some AEPs the tank fills highest in the longest storm run: try a longer one' + (ens ? ' (Longest storm, step 3)' : '') + '.'); else if (K.some(E => E.critLast)) notes.push('In some AEPs the tank fills highest in the 24 hour storm: the critical storm may be longer still, so check it in DRAINS.');
    if (tw != null && D.outlets.orifices.length && D.outlets.orifices.every(o => o.inv + o.d <= tw + 1e-9)) notes.push('Every orifice is under the tailwater.');
    if (spills.length) notes.push('The overflow weir runs in the ' + spills.map(E => E.F.a.name).join(', ') + ' AEP: make the tank bigger or deeper unless that is meant.');
    if (s.site.by && K.some(E => E.F.psd <= (E.q ? E.q.peakX : 0))) notes.push('The bypass alone is at or over the PSD in some AEPs: send more of the site to the tank.');
    if (num(P.st.area) > 0 && P.areaAuto == null && !P.ori.length) notes.push('Add the orifices, or auto-size.');
    $('msg').textContent = notes.join(' ');
  }
  function unmitTable(site, Fs) {
    return '<div class="scroll"><table class="t"><tr><th class="l">AEP</th><th>PSD (L/s)</th><th>Developed, no OSD (L/s)</th><th>Needs storage</th></tr>' + Fs.map(F => { const U = H.unmitigated(site, F); return '<tr><td class="l">' + H.aepLabel(F.a) + '</td><td>' + LS(F.psd) + '</td><td>' + LS(U.q) + '</td><td>' + (U.q > F.psd ? 'yes' : 'no') + '</td></tr>'; }).join('') + '</table></div>';
  }
  function tankDims(D) {
    const A = D.storage.area, Lg = num(P.st.len), vol = A * D.top;
    const dims = Lg > 0 ? fmt(Lg, 2) + ' m × ' + fmt(A / Lg, 2) + ' m' : 'about ' + fmt(Math.sqrt(A), 2) + ' m square';
    return { vol, dims, L: Lg > 0 ? Lg : Math.sqrt(A), W: Lg > 0 ? A / Lg : Math.sqrt(A) };
  }

  // ---------------------------------------------------------------- the chart (SVG): flows, the PSD and the level
  function chartSvg(id, w, hgt) {
    if (!last || !last.D) return ''; const C = H.chart(last.s.site, last.D, id, last.K); if (!C || !C.r || !C.r.series) return '<p class="hint">No storm for this AEP.</p>';
    const s = C.r.series, F = C.F, n = s.t.length, tMax = s.t[n - 1], tot = s.o.map((v, i) => v + s.x[i]);
    const qMax = Math.max(...s.i, ...tot, F.psd, 1e-6) * 1.08 * 1000, hMax = Math.max(last.D.top * 1.05, ...s.h) ;
    const W = w || 860, Hh = hgt || 300, m = { l: 52, r: 52, t: 14, b: 58 }, pw = W - m.l - m.r, ph = Hh - m.t - m.b;
    const X = t => m.l + t / tMax * pw, Y = q => m.t + ph - q * 1000 / qMax * ph, Y2 = hh => m.t + ph - hh / hMax * ph;
    const path = (arr, f) => arr.map((v, i) => (i ? 'L' : 'M') + X(s.t[i]).toFixed(1) + ' ' + f(v).toFixed(1)).join('');
    const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(v))), r = v / p; return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p; };
    const qs = nice(qMax / 5), ts = nice(tMax / 8), hs = nice(hMax / 4); let g = '';
    for (let q = 0; q <= qMax + 1e-9; q += qs) g += '<line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + Y(q / 1000) + '" y2="' + Y(q / 1000) + '" stroke="#e3e3e3"/><text x="' + (m.l - 6) + '" y="' + (Y(q / 1000) + 4) + '" text-anchor="end">' + fmt(q, q && q < 10 ? 1 : 0) + '</text>';
    for (let t = 0; t <= tMax + 1e-9; t += ts) g += '<text x="' + X(t) + '" y="' + (m.t + ph + 16) + '" text-anchor="middle">' + fmt(t, 0) + '</text>';
    for (let hh = 0; hh <= hMax + 1e-9; hh += hs) g += '<text x="' + (m.l + pw + 6) + '" y="' + (Y2(hh) + 4) + '">' + fmt(hh, 2) + '</text>';
    const psdY = Y(F.psd).toFixed(1), topY = Y2(last.D.top).toFixed(1);
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" xmlns="http://www.w3.org/2000/svg" font-family="Arial Narrow, Arial, sans-serif" font-size="12">' + g
      + '<rect x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#000"/>'
      + '<line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + psdY + '" y2="' + psdY + '" stroke="#b3261e" stroke-dasharray="6 4" stroke-width="1.5"/><text x="' + (m.l + 6) + '" y="' + (+psdY - m.t > 22 ? +psdY - 5 : +psdY + 14) + '" fill="#b3261e">PSD ' + LS(F.psd) + ' L/s</text>'
      + '<line x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + topY + '" y2="' + topY + '" stroke="#3b6ea5" stroke-dasharray="2 3"/><text x="' + (m.l + pw - 6) + '" y="' + (+topY - m.t > 22 ? +topY - 4 : +topY + 14) + '" fill="#3b6ea5" text-anchor="end">overflow ' + fmt(last.D.top, 2) + ' m</text>'
      + '<path d="' + path(s.h, Y2) + '" fill="none" stroke="#3b6ea5" stroke-width="1.5" opacity=".75"/>'
      + '<path d="' + path(s.i, Y) + '" fill="none" stroke="#999" stroke-width="1.6"/>'
      + (last.s.site.by ? '<path d="' + path(s.x, Y) + '" fill="none" stroke="#c9a227" stroke-width="1.6"/>' : '')
      + '<path d="' + path(s.o, Y) + '" fill="none" stroke="#a4532c" stroke-width="2"/>'
      + '<path d="' + path(tot, Y) + '" fill="none" stroke="#000" stroke-width="2.2"/>'
      + '<text x="' + (m.l - 40) + '" y="' + (m.t + ph / 2) + '" transform="rotate(-90 ' + (m.l - 40) + ' ' + (m.t + ph / 2) + ')" text-anchor="middle">Flow (L/s)</text><text x="' + (m.l + pw + 42) + '" y="' + (m.t + ph / 2) + '" transform="rotate(90 ' + (m.l + pw + 42) + ' ' + (m.t + ph / 2) + ')" text-anchor="middle" fill="#3b6ea5">Level (m)</text>'
      + '<text x="' + (m.l + pw / 2) + '" y="' + (m.t + ph + 32) + '" text-anchor="middle">Time (min), ' + H.aepLabel(F.a) + ', ' + fmt(C.td, 0) + ' minute storm' + (C.pat ? ', temporal pattern ' + esc(C.pat) : '') + '</text>'
      + legend(m.l, Hh - 12, [['#999', 'Inflow to the tank'], ['#a4532c', 'Tank outflow']].concat(last.s.site.by ? [['#c9a227', 'Bypass']] : []).concat([['#000', 'Site discharge'], ['#3b6ea5', 'Level']])) + '</svg>';
  }
  function legend(x, y, items) { return '<g transform="translate(' + x + ' ' + y + ')">' + items.map((it, i) => '<g transform="translate(' + i * 135 + ' 0)"><line x1="0" x2="18" y1="-4" y2="-4" stroke="' + it[0] + '" stroke-width="2.4"/><text x="23" y="0">' + it[1] + '</text></g>').join('') + '</g>'; }
  function drawChart() { const el = $('chart'); if (el) el.innerHTML = chartSvg(P.chartId); }

  // ---------------------------------------------------------------- copy, stage-storage CSV, print
  const q = v => { const s2 = String(v == null ? '' : v); return /[",\r\n]/.test(s2) ? '"' + s2.replace(/"/g, '""') + '"' : s2; };
  const tidy = s2 => String(s2 || '').replace(/[^A-Za-z0-9 .-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).replace(/ /g, '_') || 'site';
  function save(text, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000); }
  const flash = t => { $('msg').textContent = t; };
  function rowsOut() {
    const R = [['AEP', 'PSD (L/s)', 'Developed, no OSD (L/s)', 'Developed, with OSD (L/s)', 'Tank outflow (L/s)', 'Critical storm (min)', 'Peak level (m above floor)', 'Storage used (m3)', 'PSD met']];
    for (const E of last.K) R.push([H.aepLabel(E.F.a), +(E.F.psd * 1000).toFixed(1), +(E.unmit * 1000).toFixed(1), +(E.q.peakT * 1000).toFixed(1), +(E.q.peakQ * 1000).toFixed(1), E.q.td, +E.h.peakH.toFixed(3), +E.h.peakV.toFixed(1), P.st.checks.includes(E.F.a.id) ? (E.ok ? 'yes' : 'no') : 'not checked']);
    return R;
  }
  $('copy').addEventListener('click', async () => { if (!last || !last.K) return flash('Nothing to copy yet.'); const t = rowsOut().map(r => r.join('\t')).join('\n'); try { await navigator.clipboard.writeText(t); flash('Copied: paste it into a sheet.'); } catch (e) { flash('The browser would not copy.'); } });
  function stage() {
    const D = last.D, to = Math.ceil((D.top + 0.3) * 20) / 20, T = H.stageTable(D, 0.05, to), base = num(P.st.rl), hasRL = isFinite(base) && P.st.rl !== '';
    const head = ['Depth (m)'].concat(hasRL ? ['RL (m AHD)'] : [], ['Storage (m3)'], D.outlets.orifices.map((o, i) => 'Orifice ' + (i + 1) + ' ' + Math.round(o.d * 1000) + ' mm (m3/s)'), ['Weir (m3/s)', 'Outflow (m3/s)', 'Outflow (L/s)']);
    return [head].concat(T.map(r => [r.h.toFixed(2)].concat(hasRL ? [(base + r.h).toFixed(3)] : [], [r.v.toFixed(2)], r.parts.map(x => x.toFixed(5)), [r.w.toFixed(5), r.q.toFixed(5), (r.q * 1000).toFixed(1)])));
  }
  $('sst').addEventListener('click', () => { if (!last || !last.D) return flash('Size the tank first.'); const p = S.now().place || {}; save([['Holdback: stage, storage and discharge'], ['Site', p.label || ''], ['Tank plan area (m2)', last.D.storage.area], ['Overflow weir crest (m above floor)', last.D.top], ['Outflows for a free outfall (no tailwater)'], []].concat(stage()).map(r => r.map(q).join(',')).join('\r\n') + '\r\n', 'Holdback_stage-storage_' + tidy(P.name || p.label) + '.csv', 'text/csv'); });
  $('print').addEventListener('click', () => { if (!last || !last.K) return flash('Size the tank first.'); report(); window.print(); });
  function report() {
    const L = last, p = S.now().place || {}, T = S.now().table, HB = window.RaindownCore.parseHub(S.now().raw || ''), d = new Date(), D = L.D, tank = tankDims(D), site = L.s.site, I10 = H.i10(T);
    const kv = a => '<dl class="kv">' + a.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl>';
    const ens = site.method === 'arr', X = site.arr, stn = ens && X.stat === 'median' ? 'median' : 'mean';
    const cRow = (name, r, area) => { if (ens) return '<tr><td class="l">' + name + '</td><td>' + fmt(area, 0) + '</td><td>' + fmt(r.fi, 2) + '</td><td>' + fmt(Math.max(r.tc, 5), 1) + '</td></tr>'; const C = H.c10(r.c, I10); return '<tr><td class="l">' + name + '</td><td>' + fmt(area, 0) + '</td><td>' + (r.c.mode === 'fi' ? fmt(r.c.fi, 2) : '') + '</td><td>' + fmt(C.c10, 2) + '</td><td class="l" style="white-space:normal">' + esc(C.how) + '</td><td>' + fmt(Math.max(r.tc, 5), 1) + '</td></tr>'; };
    let h = '<div class="rhead"><h1>' + document.querySelector('h1').innerHTML + '</h1><div class="meta"><b>On-site detention: preliminary sizing</b><br>' + esc(P.name || p.label || '') + (P.job ? '<br>Job ' + esc(P.job) : '') + '<br>' + d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) + (P.author ? ' · ' + esc(P.author) : '') + '</div></div>';
    h += '<h2>Site and design rainfall</h2>' + kv([['Site', esc(p.label || '')], ['Latitude, longitude', p.lat != null ? p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) : ''], ['IFD', esc(T.name) + ' (ARR Data Hub' + (HB.version ? ' ' + esc(HB.version) : '') + ')'], ['<sup>1</sup>I<sub>10</sub>', fmt(I10, 1) + ' mm/h']]);
    if (ens) { const n = S.now(), np = X.pats.filter(q2 => q2.dur <= X.maxDur).length; h += '<h2>ARR 2019 design storms</h2>' + kv([['Temporal patterns', esc(n.pat ? n.pat.code : '') + ' point patterns (' + np + ' up to ' + fmt(X.maxDur / 60, 0) + ' hours, 10 a duration and AEP band)'], ['Pervious losses', 'storm IL ' + fmt(X.loss.perv.il, 1) + ' mm, CL ' + fmt(X.loss.perv.cl, 1) + ' mm/h' + (P.arr.pil === '' && P.arr.pcl === '' ? ' (ARR Data Hub storm losses)' : '')], ['Effective impervious losses', 'storm IL ' + fmt(X.loss.imp.il, 1) + ' mm, CL ' + fmt(X.loss.imp.cl, 1) + ' mm/h'], ['Pre-burst', X.preburst ? (X.pre ? 'median pre-burst (ARR Data Hub ratios) taken off the storm initial losses' : 'none from the Data Hub: none taken off') : 'not taken off'], ['Ensemble', 'the ' + stn + ' of the patterns\' peaks at each duration; the critical duration has the largest']]); }
    h += '<h2>Catchments</h2><table class="t"><tr><th class="l">Catchment</th><th>Area (m²)</th><th>fi</th>' + (ens ? '' : '<th>C10</th><th class="l">C10 from</th>') + '<th>tc (min)</th></tr>' + cRow('Whole site, before (PSD)', site.pre, site.area) + cRow('Developed: to the tank', site.osd, site.osd.area) + (site.by ? cRow('Developed: bypassing the tank', site.by, site.by.area) : '') + '</table>';
    h += '<h2>Tank</h2>' + kv([['Plan area', fmt(D.storage.area, 1) + ' m² (' + tank.dims + ')'], ['Depth to the overflow weir', fmt(D.top, 2) + ' m' + (rl(0) ? ' (floor RL ' + rl(0) + ', weir RL ' + rl(D.top) + ')' : '')], ['Volume to the overflow weir', fmt(tank.vol, 1) + ' m³']].concat(D.outlets.orifices.map((o, i) => ['Orifice ' + (i + 1), Math.round(o.d * 1000) + ' mm diameter, invert ' + fmt(o.inv, 2) + ' m above the floor' + (rl(0) ? ' (RL ' + rl(o.inv) + ')' : '') + (P.ori[i] && P.ori[i].aep ? ', set by the ' + H.aepLabel(H.aepById(P.ori[i].aep)) : '')]), [['Overflow weir', D.outlets.weir.L > 0 ? fmt(D.outlets.weir.L * 1000, 0) + ' mm long, crest ' + fmt(D.top, 2) + ' m above the floor' + (rl(0) ? ' (RL ' + rl(D.top) + ')' : '') + ', C<sub>w</sub> ' + fmt(D.outlets.weir.cw, 2) : 'none'], ['Orifice C<sub>d</sub>', fmt(D.outlets.cd, 2)], ['Tailwater', D.outlets.tw != null ? fmt(D.outlets.tw, 2) + ' m above the floor' + (rl(0) ? ' (RL ' + rl(D.outlets.tw) + ')' : '') : 'none (a free outfall)']]));
    h += '<h2>Peak flows</h2><table class="t"><tr><th class="l">AEP</th><th>PSD (L/s)</th><th>Developed, no OSD (L/s)</th><th>Developed, with OSD (L/s)</th><th>Critical storm (min)</th><th>Peak level (m)</th><th>Storage used (m³)</th><th>PSD met</th></tr>' + L.K.map(E => '<tr><td class="l">' + H.aepLabel(E.F.a) + '</td><td>' + LS(E.F.psd) + (E.F.psdGiven ? ' (entered)' : '') + '</td><td>' + LS(E.unmit) + '</td><td><b>' + LS(E.q.peakT) + '</b></td><td>' + fmt(E.q.td, 0) + (E.q.repT && E.q.repT.pat ? ' (TP ' + esc(E.q.repT.pat) + ')' : '') + '</td><td>' + fmt(E.h.peakH, 3) + '</td><td>' + fmt(E.h.peakV, 1) + '</td><td>' + (P.st.checks.includes(E.F.a.id) ? (E.ok && !E.spills ? 'yes' : E.ok ? 'yes, spills' : 'no') : 'not checked') + '</td></tr>').join('') + '</table>';
    h += '<h2>Critical storm, ' + H.aepLabel(H.aepById(P.chartId)) + '</h2>' + chartSvg(P.chartId, 760, 280);
    const twTxt = D.outlets.tw != null ? 'A fixed tailwater ' + fmt(D.outlets.tw, 2) + ' m above the floor: each orifice works on the head above its centre or the tailwater, whichever is higher (never more than freely), a drowned weir by Villemonte\'s reduction, and nothing flows back into the tank.' : 'A free outfall.';
    h += ens ? '<h2>Method</h2><p>ARR 2019 (Book 2 and Book 5): for each AEP and each duration from 10 minutes to ' + fmt(X.maxDur / 60, 0) + ' hours, the 10 point temporal patterns of the AEP\'s band (frequent, intermediate or rare) applied to the IFD depth. Losses: initial loss then continuing loss, on the effective impervious fraction (fi) and the pervious rest; the burst initial loss is the storm initial loss less the median pre-burst (never below zero). Each surface\'s rainfall excess becomes flow by the time-area method over the catchment\'s tc (a linear time-area diagram). PSD: the whole site before development, the same way, unless entered. The tank inflow is routed through the tank by the storage-indication (modified Puls) method; the orifices Q = C<sub>d</sub> A √(2gh) to the orifice centre (part full: the wet segment, head half its depth), the overflow weir Q = C<sub>w</sub> L h<sup>1.5</sup>. ' + twTxt + ' The site\'s discharge is the tank outflow plus the bypass. Every figure is the ' + stn + ' of the 10 patterns\' peaks at a duration; the critical duration has the largest.</p><p class="fine">A first pass to size the tank before a DRAINS model: one tc a catchment, no areal reduction (small catchments) and a fixed tailwater. Check every figure against what the council or the job asks for. ' + MADE + ', ' + d.toLocaleString('en-AU') + '. Design rainfall, losses, pre-burst and temporal patterns: ARR Data Hub (CC BY 4.0).</p>'
      : '<h2>Method</h2><p>PSD: the pre-developed peak flow of the whole site by the rational method to QUDM (Q = C<sub>y</sub> I A / 360, C<sub>y</sub> = F<sub>y</sub> × C10 at most 1.0, C10 from QUDM Table 4.5.3 or the 0% impervious land table, I at tc from the IFD, tc at least 5 minutes), unless entered. Developed inflows: the rational method\'s trapezoidal hydrograph for storms of 5 minutes to 24 hours (rising over tc, holding to the storm\'s end, falling over tc; a storm shorter than tc gives the part of the peak it can). The tank inflow is routed through the tank by the storage-indication (modified Puls) method; orifices Q = C<sub>d</sub> A √(2gh) to the orifice centre (part full: the wet segment, head half its depth), the overflow weir Q = C<sub>w</sub> L h<sup>1.5</sup>. ' + twTxt + ' The site\'s discharge is the tank outflow plus the bypass hydrograph; its peak over all storms is checked against the PSD.</p><p class="fine">A first pass to size the tank before a DRAINS model: it has no losses or temporal patterns, and the rational method hydrograph is a simplification. Check every figure against what the council or the job asks for. ' + MADE + ', ' + d.toLocaleString('en-AU') + '. Design rainfall: ARR Data Hub, Bureau of Meteorology (CC BY 4.0).</p>';
    const st = stage(), every = st.slice(1).filter((r, i) => i % 2 === 0);
    h += '<h2>Stage, storage and discharge</h2><table class="t"><tr>' + st[0].map(x => '<th>' + esc(x.replace('(m3/s)', '(L/s)').replace('(m3)', '(m³)')) + '</th>').join('') + '</tr>' + every.map(r => '<tr>' + r.map((v, i) => '<td>' + (/m3\/s/.test(st[0][i]) ? fmt(+v * 1000, 1) : v) + '</td>').join('') + '</tr>').join('') + '</table>';
    $('report').innerHTML = h;
  }

  // ---------------------------------------------------------------- save, open, and keep the work in this browser
  function keep() { try { localStorage.setItem(STORE, JSON.stringify({ P, site: S.save() })); } catch (e) { /* nothing kept */ } }
  function load(o) {
    if (!o || !o.P) return false; const f = fresh(), d0 = fresh(); P = Object.assign(f, o.P); P.st = Object.assign(d0.st, o.P.st || {}); P.arr = Object.assign(d0.arr, o.P.arr || {}); P.psd = o.P.psd || {}; P.ori = o.P.ori || []; P.method = o.P.method === 'arr' ? 'arr' : 'rational';
    $('pName').value = P.name || ''; $('pJob').value = P.job || ''; $('pBy').value = P.author || ''; restoring = true; try { if (o.site) S.restore(o.site); } finally { restoring = false; } drawCats(); drawStore(); run(); return true;
  }
  $('save').addEventListener('click', () => { const s = S.save(); save(JSON.stringify({ tool: 'Holdback', version: 1, made: MADE, saved: new Date().toISOString(), P, site: s }, null, 1), 'Holdback_' + tidy(P.name || (s.place && s.place.label)) + '.json', 'application/json'); flash('Saved: open it again with Open.'); });
  $('open').addEventListener('click', () => $('openFile').click());
  $('openFile').addEventListener('change', async () => { const f = $('openFile').files[0]; $('openFile').value = ''; if (!f) return; try { const o = JSON.parse(await f.text()); if (o.tool !== 'Holdback') throw new Error('not a Holdback file'); load(o); flash('Opened ' + f.name + '.'); } catch (e) { flash('That file could not be opened (' + e.message + ').'); } });

  // a new site or IFD table: the auto-sized plan area no longer holds (not when a saved project is opened)
  let ifdKey = null, restoring = false;
  S.on(n => { const k = (n.table ? n.table.name : '') + '|' + (n.raw || '').length + '|' + (n.place ? n.place.lat.toFixed(5) + ',' + n.place.lon.toFixed(5) : ''); if (ifdKey !== null && k !== ifdKey && !restoring) stale(); ifdKey = k; tpInfo(); run(); });
  let kept = null; try { kept = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { kept = null; }
  const u = new URLSearchParams(location.search);
  if (!(kept && !u.has('lat') && !u.has('q') && load(kept))) { drawCats(); drawStore(); }
  window.__holdback = { get P() { return P; }, run, load, last: () => last, report };
})();
