// Tc: the time of concentration dialog (enter it, a standard inlet time, a build-up of inlet + sheet flow + legs, or Bransby-Williams). window.Tc
(function () {
  'use strict';
  const H = window.Hydro, $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (v, d) => v == null || !isFinite(v) ? '' : (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const text = t => { const v = H.tcOf(t); return isFinite(v) ? Math.round(v * 10) / 10 : ''; };
  function how(t) {
    if (!t || t.kind === 'set') return 'entered';
    if (t.kind === 'inlet') { const s = H.INLET.find(x => x.id === t.inlet); return 'standard inlet time: ' + (s ? s.name.toLowerCase() : ''); }
    if (t.kind === 'bw') return 'Bransby-Williams: L ' + t.bw.L + ' km, A ' + t.bw.A + ' km², S ' + t.bw.S + ' m/km';
    const bits = [], s = H.INLET.find(x => x.id === t.inlet); if (s) bits.push(s.name.toLowerCase() + ' ' + s.t + ' min');
    if (t.sheet && +t.sheet.L > 0) bits.push('sheet flow ' + t.sheet.L + ' m at ' + t.sheet.S + '% (n ' + t.sheet.n + ') ' + fmt(H.friend(+t.sheet.n, +t.sheet.L, Math.max(+t.sheet.S, 0.1)), 1) + ' min');
    for (const l of t.legs || []) if (+l.L > 0 && +l.V > 0) bits.push((l.what || 'flow') + ' ' + l.L + ' m at ' + l.V + ' m/s ' + fmt(H.travel(+l.L, +l.V), 1) + ' min');
    return bits.join(' + ');
  }
  let K = 'set', legs = [], done = null;
  const inl = H.INLET.map(s => '<option value="' + s.id + '">' + esc(s.name) + ' – ' + s.t + ' min</option>').join('');
  $('tcInlet').innerHTML = inl; $('tcPInlet').innerHTML = '<option value="none">None</option>' + inl;
  $('tcSN').innerHTML = H.HORTON.map(s => '<option value="' + s.n + '">' + esc(s.name) + ' (' + s.n + ')</option>').join('');
  function tab(k) { K = k; document.querySelectorAll('#tcTabs button').forEach(b => b.classList.toggle('on', b.dataset.k === k)); document.querySelectorAll('#tcDlg .pane').forEach(p => { p.hidden = p.dataset.k !== k; }); show(); }
  document.querySelectorAll('#tcTabs button').forEach(b => b.addEventListener('click', () => tab(b.dataset.k)));
  function drawLegs() {
    $('tcLegs').innerHTML = legs.map((l, i) => '<div class="row" data-l="' + i + '"><label class="field" style="flex:2"><span>Leg</span><select class="in" data-g="what">' + ['kerb and channel', 'pipe', 'swale or channel', 'roof gutter and downpipe'].map(w => '<option' + (w === l.what ? ' selected' : '') + '>' + w + '</option>').join('') + '</select></label><label class="field" style="flex:1"><span>Length (m)</span><input class="in num" data-g="L" type="number" min="0" value="' + esc(l.L) + '"></label><label class="field" style="flex:1"><span>Velocity (m/s)</span><input class="in num" data-g="V" type="number" min="0" step="0.1" value="' + esc(l.V) + '"></label><button class="x" type="button" data-rm="' + i + '" title="Remove">✕</button></div>').join('');
  }
  $('tcLegs').addEventListener('input', e => { const r = e.target.closest('[data-l]'); if (!r) return; legs[+r.dataset.l][e.target.dataset.g] = e.target.value; show(); });
  $('tcLegs').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { legs.splice(+b.dataset.rm, 1); drawLegs(); show(); } });
  $('tcLegAdd').addEventListener('click', () => { legs.push({ what: 'kerb and channel', L: '', V: '' }); drawLegs(); });
  function spec() {
    if (K === 'set') return { kind: 'set', t: $('tcSet').value };
    if (K === 'inlet') return { kind: 'inlet', inlet: $('tcInlet').value };
    if (K === 'bw') return { kind: 'bw', bw: { L: $('tcBL').value, A: $('tcBA').value, S: $('tcBS').value } };
    return { kind: 'parts', inlet: $('tcPInlet').value, sheet: { L: $('tcSL').value, S: $('tcSS').value, n: $('tcSN').value }, legs: legs.map(l => Object.assign({}, l)) };
  }
  function show() { const t = spec(), v = H.tcOf(t); $('tcOut').textContent = isFinite(v) && v > 0 ? 'tc = ' + fmt(v, 1) + ' min' + (v < 5 ? ' (5 min is used: the shortest QUDM allows)' : '') : 'tc: fill in the boxes'; $('tcWhy').textContent = t.kind === 'parts' || t.kind === 'bw' ? how(t) : ''; }
  ['tcSet', 'tcInlet', 'tcPInlet', 'tcSL', 'tcSS', 'tcSN', 'tcBL', 'tcBA', 'tcBS'].forEach(id => $(id).addEventListener('input', show));
  function open(t0, name, cb) {
    const t = t0 || { kind: 'set', t: 5 }; done = cb; $('tcName').textContent = name || '';
    $('tcSet').value = t.kind === 'set' ? t.t : text(t); if (t.kind === 'inlet' && t.inlet) $('tcInlet').value = t.inlet; $('tcPInlet').value = t.kind === 'parts' ? (t.inlet || 'none') : 'roof';
    const sh = (t.kind === 'parts' && t.sheet) || {}; $('tcSL').value = sh.L || ''; $('tcSS').value = sh.S || ''; $('tcSN').value = sh.n || '0.045';
    const bw = t.bw || {}; $('tcBL').value = bw.L || ''; $('tcBA').value = bw.A || ''; $('tcBS').value = bw.S || '';
    legs = t.kind === 'parts' ? (t.legs || []).map(l => Object.assign({}, l)) : []; drawLegs(); tab(t.kind || 'set'); $('tcDlg').showModal();
  }
  $('tcOk').addEventListener('click', () => { const t = spec(), v = H.tcOf(t); if (!(isFinite(v) && v > 0)) { $('tcOut').textContent = 'Fill in the boxes first.'; return; } $('tcDlg').close(); if (done) done(t); });
  $('tcCancel').addEventListener('click', () => $('tcDlg').close());
  window.Tc = { open, how, text };
})();
