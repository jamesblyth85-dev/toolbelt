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
ok(ck.every(E => Math.abs(E.h.repH.vin - E.h.repH.vout - E.h.repH.endV) < 1e-6), 'mass balance in every storm');
const noByp = H.autosize(Object.assign({}, site, { osd: Object.assign({}, site.osd, { area: 2000 }), by: null }), D0); ok(noByp.ok && noByp.design.storage.area < A.design.storage.area * 1.3, 'the whole site to the tank works too');
const over = H.autosize(Object.assign({}, site, { psd: { 1: 20 } }), D0); ok(!over.ok && /bypass/.test(over.notes.join(' ')), 'a bypass over the PSD on its own: said so');
const easy = H.autosize(Object.assign({}, site, { psd: { 63: 999, 39: 999, 18: 999, 10: 999, 5: 999, 2: 999, 1: 999 } }), D0); ok(easy.ok && easy.design.outlets.orifices.length === 0 && /needs no storage/.test(easy.notes.join(' ')), 'nothing to hold back: no orifices');
const st = H.stageTable(A.design, 0.1, 1.5); ok(st[0].q === 0 && st.every((r, i) => !i || r.q >= st[i - 1].q) && st.find(r => r.h === 1.3).w > 0, 'stage-storage-discharge rises, the weir from its crest');

// ---- tailwater
{ const d = 0.2, cd = 0.6, A = Math.PI * d * d / 4;
  near(H.orificeTW(d, 0, 1, null, cd), H.orificeQ(d, 1, cd), 1e-12, 'no tailwater: free');
  near(H.orificeTW(d, 0.5, 1, 0.3, cd), H.orificeQ(d, 0.5, cd), 1e-12, 'a tailwater below the orifice: free');
  near(H.orificeTW(d, 0, 1, 0.6, cd), cd * A * Math.sqrt(2 * 9.81 * 0.4), 1e-12, 'drowned: the head is upstream less tailwater');
  near(H.orificeTW(d, 0, 1, 0.05, cd), H.orificeQ(d, 1, cd), 1e-12, 'a tailwater below the centre: the centre still sets the head');
  ok(H.orificeTW(d, 0, 0.5, 0.6, cd) === 0, 'nothing flows back into the tank');
  near(H.orificeTW(d, 0, 0.6 + 1e-7, 0.6, cd), 0, 1e-4, 'and flow starts from nothing as the tank rises past the tailwater');
  near(H.weirTW(1, 1, 1.3, 1.15, 1.7), 1.7 * Math.pow(0.3, 1.5) * Math.pow(1 - Math.pow(0.5, 1.5), 0.385), 1e-12, "a drowned weir: Villemonte's reduction");
  near(H.weirTW(1, 1, 1.3, 0.9, 1.7), H.weirQ(1, 0.3, 1.7), 1e-12, 'a weir with the tailwater below its crest: free');
  const D1 = A_design(), K0 = H.check(site, D1), D2 = JSON.parse(JSON.stringify(D1)); D2.outlets.tw = 0.4; const K2 = H.check(site, D2);
  ok(K2.every((E, i) => E.h.peakH >= K0[i].h.peakH - 1e-9) && K2[6].h.peakH > K0[6].h.peakH + 0.01, 'a tailwater holds the water higher');
}
function A_design() { return A.design; }

// ---- ARR 2019: temporal patterns, losses, pre-burst, time-area, the ensemble
(async () => {
  const HB = C.parseHub(fs.readFileSync(path.join(__dirname, 'brisbane_ifd.txt'), 'utf8')), Z = await H.patternsFromZip(fs.readFileSync(path.join(__dirname, 'Point_ECnorth_synthetic.zip')));
  const pats = H.parsePatterns(Z.text); ok(Z.name === 'ECnorth_Increments.csv' && pats.length === 570, 'the pattern zip read: 570 patterns');
  ok(pats.every(p => Math.abs(p.inc.reduce((a, b) => a + b, 0) - 100) < 0.05 && Math.abs(p.inc.length * p.step - p.dur) < 1e-9), 'each pattern adds to 100% over its duration');
  ok(H.parsePatterns('EventID,Duration,TimeStep,Region,AEP,Increments\r\n4001,10,5,ECnorth,frequent,60,40,\r\n').length === 1, 'the header skipped, the trailing comma too');
  ok(H.binOf(63.2) === 'frequent' && H.binOf(18.13) === 'frequent' && H.binOf(10) === 'intermediate' && H.binOf(5) === 'intermediate' && H.binOf(2) === 'rare' && H.binOf(1) === 'rare', "ARR's AEP bands");
  const Pre = C.preTable(C.find(HB, 'PREBURST'));
  near(H.preburst(Pre, T, 1, 60), 0.109 * 117, 1e-9, 'pre-burst: the ratio times the burst depth (1 hour 1%)');
  near(H.preburst(Pre, T, 1, 10), 0.109 * 45.2, 1e-9, 'under an hour: the hour\'s ratio');
  near(H.preburst(Pre, T, 1, 90), 0.086 * 134, 1e-9, '90 minutes');
  near(H.preburst(Pre, T, 39.35, 60), (0.066 + Math.log(50 / 39.35) / Math.log(50 / 20) * 0.039) * 53.5, 1e-9, 'between AEPs: read on a log scale');
  near(H.preburst(Pre, T, 63.2, 60), 0.066 * 42.9, 1e-9, 'more frequent than 50%: the 50% ratio');
  const p0 = { dur: 10, step: 5, inc: [60, 40] }, e1 = H.excess(20, p0, 5, 6);   // 12 mm then 8 mm; IL 5 mm; CL 6 mm/h = 0.5 mm a step
  near(e1[1], 12 - 5 - 0.5, 1e-12, 'excess: the initial loss first, then the continuing loss'); near(e1[2], 6.5 + 8 - 0.5, 1e-12, 'and on');
  const R0 = { step: 5, imp: H.excess(20, { dur: 10, step: 5, inc: [50, 50] }, 0, 0), perv: H.excess(20, { dur: 10, step: 5, inc: [50, 50] }, 0, 0) }, fA = H.areaFlow({ area: 1000, fi: 1, tc: 5 }, R0);
  near(fA(7), 1000 * 0.002 / 60, 1e-12, 'time-area: a steady 2 mm a minute on 1000 m² gives 1000 × 0.002 / 60 m³/s once tc has passed'); near(fA(2.5), 1000 * 0.002 / 60 / 2, 1e-12, 'half of it half way through tc');
  let vol = 0; for (let t = 0; t < 20; t += 0.001) vol += fA(t + 0.0005) * 0.06; near(vol, 1000 * 0.020, 0.001, 'and every drop of excess comes out');
  const arr = { pats, pre: Pre, loss: { imp: { il: 1.5, cl: 0 }, perv: { il: 14, cl: 1.7 } }, preburst: true, stat: 'mean', maxDur: 1440 };
  const siteA = Object.assign({}, site, { method: 'arr', arr, pre: Object.assign({}, site.pre, { fi: 0 }), osd: Object.assign({}, site.osd, { fi: 0.9 }), by: Object.assign({}, site.by, { fi: 0.3 }) });
  const FA = H.siteFlows(siteA), F1 = FA[6]; ok(H.durations(siteA, F1)[0] === 10 && H.durations(siteA, F1).slice(-1)[0] === 1440, 'durations 10 minutes to 24 hours');
  const ev = H.events(siteA, F1, 30); ok(ev.length === 10 && ev.every(e => pats.find(p => p.id === e.pat).bin === 'rare'), 'ten rare patterns for the 1%');
  // the PSD by hand for one duration: the mean of the ten pre-developed peaks
  const pk = ev.map(e => { let m = 0; for (let t = 0; t <= 40; t += 0.01) m = Math.max(m, e.pre(t)); return m; }), mean = pk.reduce((a, b) => a + b, 0) / 10;
  ok(F1.Qpre >= mean - 1e-4, 'the PSD is the largest mean over the durations: ' + (F1.Qpre * 1000).toFixed(1) + ' L/s'); near(H.stat([1, 2, 3, 10], 'median'), 2.5, 1e-12, 'median'); near(H.stat([1, 2, 3, 10], 'mean'), 4, 1e-12, 'mean');
  const noPre = H.siteFlows(Object.assign({}, siteA, { arr: Object.assign({}, arr, { preburst: false }) }))[6]; ok(noPre.Qpre < F1.Qpre, 'leaving the pre-burst on (more initial loss) gives less flow');
  const t0 = Date.now(), AA = H.autosize(siteA, { top: 1.2, area: '', dMin: 0.05, control: ['39', '10', '1'], checks: all, outlets: { cd: 0.6, weir: { L: 1, cw: 1.7 } } }), ms = Date.now() - t0;
  ok(AA.ok, 'the ensemble auto-sizes: ' + AA.notes.join(' ')); const KA = H.check(siteA, AA.design);
  ok(KA.every(E => E.ok && !E.spills), 'and every AEP meets the PSD with every duration run, the weir open: ' + KA.map(E => (E.q.peakT * 1000).toFixed(1) + '/' + (E.F.psd * 1000).toFixed(1)).join(' '));
  ok(KA.every(E => E.q.n === 10 && E.q.repT.pat), 'every figure from ten patterns, with the pattern nearest the mean'); ok(ms < 15000, 'in ' + ms + ' ms');
  const twA = H.autosize(siteA, { top: 1.2, area: '', dMin: 0.05, control: ['39', '10', '1'], checks: all, outlets: { cd: 0.6, weir: { L: 1, cw: 1.7 }, tw: 0.3 } });
  ok(twA.ok && twA.design.storage.area > AA.design.storage.area && H.check(siteA, twA.design).every(E => E.ok && !E.spills), 'with a 0.3 m tailwater: a bigger tank, still within the PSD (' + AA.design.storage.area + ' → ' + twA.design.storage.area + ' m²)');
  ok(!H.autosize(siteA, { top: 1.2, area: '', dMin: 0.05, control: ['1'], checks: ['1'], outlets: { cd: 0.6, weir: { L: 1, cw: 1.7 }, tw: 1.3 } }).ok, 'a tailwater over the weir: said so');
  console.log('hydro: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
