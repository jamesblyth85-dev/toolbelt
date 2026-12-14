// The sums in hydro.js against hand working. node shared/tests/hydro_test.js
const assert = require('assert'), fs = require('fs'), path = require('path');
const C = require('../ifd-core.js'), H = require('../hydro.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, m + ': ' + a + ' vs ' + b); n++; };
const T = C.ifdTables(C.parseHub(fs.readFileSync(path.join(__dirname, 'brisbane_ifd.txt'), 'utf8')))[0];

// ---- C10 (QUDM Table 4.5.3) and the frequency factors
near(H.c10({ mode: 'fi', fi: 0.75 }, 70).c10, 0.85, 1e-9, 'fi 0.75, 70 mm/h: 0.85 (as the USQ OSD study reads it)');
near(H.c10({ mode: 'fi', fi: 0.9 }, 41).c10, 0.87, 1e-9, 'fi 0.9 sits halfway between 0.8 and 1.0');
near(H.c10({ mode: 'fi', fi: 1 }, 50).c10, 0.90, 1e-9, 'fully impervious 0.90');
near(H.c10({ mode: 'fi', fi: 0 }, 71.4).c10, 0.70, 1e-9, 'fi 0 at 70-90: 0.70');
near(H.c10({ mode: 'fi', fi: 0.2 }, 44.9).c10, 0.55, 1e-9, '44.9 mm/h is in the 39-44 band'); near(H.c10({ mode: 'fi', fi: 0.2 }, 45).c10, 0.60, 1e-9, '45 starts the 45-49 band');
ok(/below 39/.test(H.c10({ mode: 'fi', fi: 0.5 }, 30).note) && /above 90/.test(H.c10({ mode: 'fi', fi: 0.5 }, 120).note), 'out of the table: said so');
near(H.c10({ mode: 'land', land: 'dense', perm: 'high' }, 60).c10, 0.15, 1e-9, '0% impervious land table'); near(H.c10({ mode: 'set', c10: 0.777 }, 60).c10, 0.78, 1e-9, 'entered, to 2 places');
near(H.cy(0.88, H.aepById('1')), 1.0, 1e-9, 'Cy at most 1.0'); near(H.cy(0.61, H.aepById('39')), 0.52, 1e-9, '0.85 x 0.61 = 0.52'); near(H.cy(0.61, H.aepById('2')), 0.70, 1e-9, '1.15 x 0.61 = 0.70');

// ---- design rainfall
near(H.i10(T), 78.0, 1e-9, '1I10 = the 60 minute 10% depth'); near(H.intensity(T, 5, 1), 336, 1e-9, '5 min 1%: 28.0 mm in 5 min');
near(H.intensity(T, 3, 1), 336, 1e-9, 'under 5 min: the 5 minute intensity');
const d12 = Math.exp(Math.log(45.2) + Math.log(12 / 10) / Math.log(15 / 10) * (Math.log(57.6) - Math.log(45.2))); near(H.depth(T, 12, 1), d12, 1e-9, 'log-log between 10 and 15 minutes');
ok(H.intensity(T, 20000, 1) == null, 'past the table: nothing'); ok(H.hasAeps(T).length === 0, 'the default table has every design AEP');

// ---- tc
near(H.friend(0.045, 30, 2), 107 * 0.045 * Math.cbrt(30) / Math.pow(2, 0.2), 1e-12, "Friend's equation"); near(H.friend(0.045, 30, 2), 13.02, 0.01, "Friend's: 30 m of average grass at 2% is about 13 minutes");
near(H.bransby(2, 3, 10), 58.5 * 2 / (Math.pow(3, 0.1) * Math.pow(10, 0.2)), 1e-12, 'Bransby-Williams'); near(H.travel(60, 1.2), 60 / 1.2 / 60, 1e-12, 'travel time');
near(H.tcOf({ kind: 'parts', inlet: 'roof', sheet: { L: 30, S: 2, n: 0.045 }, legs: [{ L: 60, V: 1.2 }] }), 5 + H.friend(0.045, 30, 2) + 60 / 1.2 / 60, 1e-12, 'a build-up adds its parts');
near(H.tcOf({ kind: 'inlet', inlet: 'r0' }), 15, 0, 'standard inlet time');

// ---- the rational method, by hand
const R = H.rational(T, { area: 2000, c: { mode: 'fi', fi: 0.9 }, tc: 5 });
near(R.rows[6].Q, 1.0 * 336 * 0.2 / 360, 1e-12, '1%: 1.0 x 336 x 0.2 / 360'); near(R.rows[0].Q, 0.70 * 135.6 * 0.2 / 360, 1e-12, '63%: 0.70 x 135.6 x 0.2 / 360');
const R2 = H.rational(T, { area: 1500, c: { mode: 'land', land: 'medium', perm: 'med' }, tc: 12 });
near(R2.rows[6].Q, 0.84 * Math.round(d12 / 0.2 * 10) / 10 * 0.15 / 360, 1e-12, '12 minute tc, rounded intensity');
const K = H.combined(T, [{ area: 2000, c: { mode: 'fi', fi: 0.9 }, tc: 5 }, { area: 1500, c: { mode: 'land', land: 'medium', perm: 'med' }, tc: 12 }]);
near(K.rows[6].Q, (1.0 * 0.2 + 0.84 * 0.15) * Math.round(d12 / 0.2 * 10) / 10 / 360, 1e-12, 'joined: the sum of C x A at the longest tc'); ok(K.rows[6].Q < K.rows[6].sum, 'and less than the peaks added');

// ---- hydrographs, outlets, routing
const tr = H.trap(0.1, 30, 10); let vol = 0; for (let t = 0; t < 40; t += 0.001) vol += tr(t + 0.0005) * 0.001 * 60; near(vol, 0.1 * 30 * 60, 0.01, 'the trapezoid holds Q x td');
const ts = H.trap(0.1, 5, 10); near(Math.max(...[0, 2, 5, 7, 10].map(ts)), 0.05, 1e-12, 'a storm shorter than tc: Q x td / tc');
const d = 0.2, full = H.orificeQ(d, d, 0.6), part = H.orificeQ(d, d - 1e-9, 0.6); near(full, part, 1e-6, 'the orifice is continuous when just full'); near(full, 0.6 * Math.PI * 0.01 * Math.sqrt(2 * 9.81 * 0.1), 1e-12, 'Q = Cd A sqrt(2 g h) to the centre');
near(H.weirQ(1, 0.2, 1.7), 1.7 * Math.pow(0.2, 1.5), 1e-12, 'weir');
{ // constant inflow into a tank with one orifice: the level settles where the orifice passes the inflow
  const O = H.outflow({ cd: 0.6, orifices: [{ d: 0.15, inv: 0 }] }), r = H.makeRouter(H.storage({ kind: 'tank', area: 20 }), O, 1.5)(() => 0.03, 600, 20);
  const hEq = 0.075 + Math.pow(0.03 / (0.6 * Math.PI * 0.15 * 0.15 / 4), 2) / (2 * 9.81); near(r.peakH, hEq, 0.002, 'steady level'); near(r.peakQ, 0.03, 0.0002, 'steady outflow = inflow');
  near(r.vin - r.vout - r.endV, 0, 1e-6, 'the water is all accounted for');
}
{ // a falling-head drain of a tank: compared with a fine explicit integration
  const A = 10, O = H.outflow({ cd: 0.6, orifices: [{ d: 0.1, inv: 0 }] }), r = H.makeRouter(H.storage({ kind: 'tank', area: A }), O, 1)(t => t <= 10 + 1e-9 ? 0.05 : 0, 60, 10);
  let h = 0, hp = 0; for (let t = 0; t < 60 * 60; t += 0.05) { const q = (t / 60 < 10 ? 0.05 : 0) - O(h); h = Math.max(0, h + q * 0.05 / A); hp = Math.max(hp, h); }
  near(r.peakH, hp, 0.004, 'the routed peak level matches a fine step-by-step integration');
}

// ---- on-site detention: the PSD, auto-size, and the check
const site = { T, area: 2000, pre: { c: { mode: 'land', land: 'medium', perm: 'med' }, tc: 10 }, osd: { area: 1600, c: { mode: 'fi', fi: 0.9 }, tc: 5 }, by: { area: 400, c: { mode: 'fi', fi: 0.3 }, tc: 5 }, psd: {} };
const F = H.siteFlows(site); near(F[6].psd, 0.84 * 271.2 * 0.2 / 360, 1e-12, 'PSD: the pre-developed 1% peak, by hand'); near(H.siteFlows(Object.assign({}, site, { psd: { 1: 100 } }))[6].psd, 0.1, 1e-12, 'an entered PSD wins');
const all = ['63', '39', '18', '10', '5', '2', '1'], D0 = { top: 1.2, area: '', dMin: 0.05, control: ['39', '10', '1'], checks: all, outlets: { cd: 0.6, weir: { L: 1, cw: 1.7 } } };
const A = H.autosize(site, D0); ok(A.ok, 'auto-size works: ' + A.notes.join(' '));
const ck = H.check(site, A.design); ok(ck.every(E => E.ok && !E.spills), 'every checked AEP within the PSD, none over the weir: ' + ck.map(E => (E.q.peakT * 1000).toFixed(1) + '/' + (E.F.psd * 1000).toFixed(1)).join(' '));
ok(A.design.outlets.orifices.length === 3 && A.design.outlets.orifices.every((o, i, L) => !i || o.inv > L[i - 1].inv), 'three orifices, stacked');
ok(Math.max(...ck.map(E => E.h.peakH)) <= 1.2 && Math.max(...ck.map(E => E.h.peakH)) > 1.1, 'the rarest storm nearly fills it');
const smaller = H.autosize(site, Object.assign({}, D0, { area: A.design.storage.area * 0.95 })); ok(!smaller.ok, '5% smaller does not work');
ok(ck.every(E => Math.abs(E.h.vin - E.h.vout - E.h.endV) < 1e-6), 'mass balance in every storm');
const noByp = H.autosize(Object.assign({}, site, { osd: Object.assign({}, site.osd, { area: 2000 }), by: null }), D0); ok(noByp.ok && noByp.design.storage.area < A.design.storage.area * 1.3, 'the whole site to the tank works too');
const over = H.autosize(Object.assign({}, site, { psd: { 1: 20 } }), D0); ok(!over.ok && /bypass/.test(over.notes.join(' ')), 'a bypass over the PSD on its own: said so');
const easy = H.autosize(Object.assign({}, site, { psd: { 63: 999, 39: 999, 18: 999, 10: 999, 5: 999, 2: 999, 1: 999 } }), D0); ok(easy.ok && easy.design.outlets.orifices.length === 0 && /needs no storage/.test(easy.notes.join(' ')), 'nothing to hold back: no orifices');
const st = H.stageTable(A.design, 0.1, 1.5); ok(st[0].q === 0 && st.every((r, i) => !i || r.q >= st[i - 1].q) && st.find(r => r.h === 1.3).w > 0, 'stage-storage-discharge rises, the weir from its crest');
console.log('hydro: ' + n + ' checks passed');
