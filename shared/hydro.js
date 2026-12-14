// Hydro: the rational method (QUDM) and on-site detention routing, with no page. Used by Rationale and Holdback (window.Hydro)
// and by the tests in Node (module.exports).
(function (root) {
  'use strict';
  const G = 9.81;

  // ---- the design AEPs QUDM uses, with its frequency factors Fy (QUDM Table 4.5.2): Cy = Fy x C10, at most 1.0
  const AEPS = [
    { id: '63', aep: 63.2, fy: 0.80, name: '63%', ey: '1 EY' },
    { id: '39', aep: 39.35, fy: 0.85, name: '39%', ey: '0.5 EY' },
    { id: '18', aep: 18.13, fy: 0.95, name: '18%', ey: '0.2 EY' },
    { id: '10', aep: 10, fy: 1.00, name: '10%', ey: '' },
    { id: '5', aep: 5, fy: 1.05, name: '5%', ey: '' },
    { id: '2', aep: 2, fy: 1.15, name: '2%', ey: '' },
    { id: '1', aep: 1, fy: 1.20, name: '1%', ey: '' }
  ];
  const aepById = id => AEPS.find(a => a.id === String(id)) || null;
  const aepLabel = a => a.name + ' AEP' + (a.ey ? ' (' + a.ey + ')' : '');

  // ---- C10 (QUDM Table 4.5.3): by the 1 hour 10% AEP intensity (1I10, mm/h, in bands) and the fraction impervious (fi), read straight
  // between the fi columns. The 0.9 column sits halfway between 0.8 and 1.0 in every band. Band 70-90 at fi = 0: from the 0% impervious
  // table (0.70 unless a land cover is chosen).
  const C10_FI = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
  const C10_BANDS = [
    { lo: 39, hi: 44, c: [0.44, 0.55, 0.67, 0.78, 0.84, 0.90] },
    { lo: 45, hi: 49, c: [0.49, 0.60, 0.70, 0.80, 0.85, 0.90] },
    { lo: 50, hi: 54, c: [0.55, 0.64, 0.72, 0.81, 0.86, 0.90] },
    { lo: 55, hi: 59, c: [0.60, 0.68, 0.75, 0.83, 0.86, 0.90] },
    { lo: 60, hi: 64, c: [0.65, 0.72, 0.78, 0.84, 0.87, 0.90] },
    { lo: 65, hi: 69, c: [0.71, 0.76, 0.80, 0.85, 0.88, 0.90] },
    { lo: 70, hi: 90, c: [0.70, 0.74, 0.78, 0.82, 0.86, 0.90] }
  ];
  // C10 for 0% impervious land, by land cover and soil permeability (high, medium, low), the same 1I10 bands
  const LAND = {
    dense: { name: 'Dense bushland', c: [[0.08, 0.24, 0.32], [0.10, 0.29, 0.39], [0.12, 0.35, 0.46], [0.13, 0.40, 0.53], [0.15, 0.44, 0.59], [0.17, 0.50, 0.66], [0.18, 0.53, 0.70]] },
    medium: { name: 'Medium density bush, good grass cover, high density pasture or zero tillage cropping', short: 'Medium bush or good grass', c: [[0.16, 0.32, 0.40], [0.20, 0.39, 0.49], [0.23, 0.46, 0.58], [0.27, 0.53, 0.66], [0.30, 0.59, 0.70], [0.33, 0.66, 0.70], [0.35, 0.70, 0.70]] },
    light: { name: 'Light cover bushland, poor grass cover, low density pasture or low cover bare fallow', short: 'Light bush or poor grass', c: [[0.24, 0.40, 0.48], [0.29, 0.49, 0.59], [0.35, 0.58, 0.69], [0.40, 0.66, 0.70], [0.44, 0.70, 0.70], [0.50, 0.70, 0.70], [0.53, 0.70, 0.70]] }
  };
  const PERM = { high: 0, med: 1, low: 2 }, PERM_NAME = { high: 'high', med: 'medium', low: 'low' };
  function band(i10) {
    const v = Math.floor(+i10 + 1e-9); let k = 0; while (k < C10_BANDS.length - 1 && v >= C10_BANDS[k + 1].lo) k++;
    const b = C10_BANDS[k], note = v < 39 ? '1I10 is below 39 mm/h: the 39-44 band is used' : v > 90 ? '1I10 is above 90 mm/h: the 70-90 band is used' : '';
    return { k, b, note, label: b.lo + '-' + b.hi };
  }
  const r2 = v => Math.round(v * 100 + 1e-9) / 100;
  // c: { mode: 'fi' | 'land' | 'set', fi, land, perm, c10 }. Returns { c10 (2 dp), how, note }
  function c10(c, i10) {
    if (c.mode === 'set') { const v = +c.c10; return { c10: isFinite(v) ? r2(Math.min(Math.max(v, 0), 1)) : NaN, how: 'entered', note: '' }; }
    const B = band(i10);
    if (c.mode === 'land') { const L = LAND[c.land] || LAND.medium, p = PERM[c.perm] != null ? PERM[c.perm] : 1; return { c10: L.c[B.k][p], how: '0% impervious, ' + (L.short || L.name).toLowerCase() + ', ' + PERM_NAME[c.perm || 'med'] + ' permeability, 1I10 band ' + B.label, note: B.note }; }
    const fi = Math.min(Math.max(+c.fi || 0, 0), 1), row = B.b.c.slice();
    let j = 0; while (j < C10_FI.length - 2 && fi > C10_FI[j + 1]) j++;
    const f = (fi - C10_FI[j]) / (C10_FI[j + 1] - C10_FI[j]);
    return { c10: r2(row[j] + f * (row[j + 1] - row[j])), how: 'fi ' + (+fi.toFixed(3)) + ', 1I10 band ' + B.label, note: B.note };
  }
  const cy = (c10v, a) => r2(Math.min(1, a.fy * c10v));

  // ---- design rainfall from an IFD table (the Data Hub's: { aeps, durs (min), depth[duration][aep] (mm) }): log-log between durations
  function depth(T, min, aep) {
    const ai = T.aeps.findIndex(a => Math.abs(a - aep) < 1e-6); if (ai < 0) return null;
    const D = T.durs; if (!(min >= D[0] - 1e-9) || min > D[D.length - 1] + 1e-9) return null;
    const i = D.findIndex(d => Math.abs(d - min) < 1e-9); if (i >= 0) return T.depth[i][ai];
    let k = 0; while (k < D.length - 2 && D[k + 1] < min) k++;
    const d0 = T.depth[k][ai], d1 = T.depth[k + 1][ai], f = Math.log(min / D[k]) / Math.log(D[k + 1] / D[k]);
    return Math.exp(Math.log(d0) + f * (Math.log(d1) - Math.log(d0)));
  }
  // intensity (mm/h) for a duration; durations under the table's shortest (5 minutes) take the shortest
  function intensity(T, min, aep) { const m = Math.max(min, T.durs[0]), d = depth(T, m, aep); return d == null ? null : d / (m / 60); }
  const i10 = T => intensity(T, 60, 10);
  const hasAeps = T => AEPS.filter(a => !T.aeps.some(x => Math.abs(x - a.aep) < 1e-6)).map(a => a.name);   // the design AEPs a table lacks

  // ---- time of concentration (minutes)
  const friend = (n, L, S) => 107 * n * Math.cbrt(L) / Math.pow(S, 0.2);              // overland sheet flow: Friend's equation (L m, S %)
  const bransby = (L, A, S) => 58.5 * L / (Math.pow(A, 0.1) * Math.pow(S, 0.2));      // rural: Bransby-Williams (L km, A km2, S m/km)
  const travel = (L, V) => L / V / 60;                                                // pipes and channels (L m, V m/s)
  const HORTON = [{ id: 'paved', name: 'Paved surface', n: 0.015 }, { id: 'bare', name: 'Bare soil', n: 0.0275 }, { id: 'poor', name: 'Poorly grassed', n: 0.035 }, { id: 'avg', name: 'Average grass', n: 0.045 }, { id: 'dense', name: 'Densely grassed', n: 0.060 }];
  const INLET = [{ id: 'roof', name: 'Roofs, roads and paved areas', t: 5 }, { id: 'r15', name: 'Urban residential, slope over 15%', t: 5 }, { id: 'r10', name: 'Urban residential, slope 10-15%', t: 8 }, { id: 'r6', name: 'Urban residential, slope 6-10%', t: 10 }, { id: 'r3', name: 'Urban residential, slope 3-6%', t: 13 }, { id: 'r0', name: 'Urban residential, slope up to 3%', t: 15 }];
  // a tc build-up: { kind: 'set' | 'inlet' | 'parts' | 'bw', t, inlet, sheet: { L, S, n } | null, legs: [{ what, L, V }], bw: { L, A, S } }
  function tcOf(t) {
    if (!t) return NaN;
    if (t.kind === 'inlet') { const s = INLET.find(x => x.id === t.inlet); return s ? s.t : NaN; }
    if (t.kind === 'bw') { const b = t.bw || {}; return bransby(+b.L, +b.A, +b.S); }
    if (t.kind === 'parts') {
      let s = 0; if (t.inlet && t.inlet !== 'none') { const x = INLET.find(q => q.id === t.inlet); if (x) s += x.t; }
      if (t.sheet && +t.sheet.L > 0) s += friend(+t.sheet.n, +t.sheet.L, Math.max(+t.sheet.S, 0.1));
      for (const l of t.legs || []) if (+l.L > 0 && +l.V > 0) s += travel(+l.L, +l.V);
      return s;
    }
    return +t.t;
  }

  // ---- the rational method: Q (m3/s) = Cy I A / 360 (I mm/h, A ha). Cy and I are rounded (2 dp, 0.1 mm/h) before use, as a calculation sheet shows them
  const r1 = v => Math.round(v * 10 + 1e-9) / 10;
  const q = (C, I, Aha) => C * I * Aha / 360;
  // one catchment for every design AEP: k = { area (m2), c: { mode, fi, ... }, tc (min) }
  function rational(T, k) {
    const I10 = i10(T), C = c10(k.c, I10), tc = Math.max(+k.tc, 5), Aha = (+k.area) / 1e4;
    return { i10: I10, c10: C.c10, how: C.how, note: C.note, tc, tcUsed: tc, Aha, rows: AEPS.map(a => { const c = cy(C.c10, a), I = intensity(T, tc, a.aep), Ir = I == null ? null : r1(I); return { a, cy: c, I: Ir, Q: Ir == null ? null : q(c, Ir, Aha) }; }) };
  }
  // catchments joined at one point: the sum of C x A, at the longest tc (and each catchment's own peak, summed, for comparison)
  function combined(T, ks) {
    const R = ks.map(k => rational(T, k)), tc = Math.max(5, ...R.map(r => r.tc)), Aha = R.reduce((s, r) => s + r.Aha, 0);
    return { tc, Aha, rows: AEPS.map((a, j) => { const CA = R.reduce((s, r) => s + r.rows[j].cy * r.Aha, 0), I = intensity(T, tc, a.aep), Ir = I == null ? null : r1(I);
      return { a, CA, cy: Aha ? CA / Aha : 0, I: Ir, Q: Ir == null ? null : CA * Ir / 360, sum: R.reduce((s, r) => s + (r.rows[j].Q || 0), 0) }; }) };
  }

  // ---- on-site detention
  // the inflow of a storm of duration td (min) on a catchment (tc min, peak Qp m3/s at td >= tc): the rational method's trapezoid
  // (rises over tc, holds to td, falls over tc); a storm shorter than tc gives part of the area: peak Qp x td / tc, held from td to tc
  function trap(Qp, td, tc) {
    if (!(Qp > 0)) return () => 0;
    if (td >= tc) return t => t <= 0 ? 0 : t < tc ? Qp * t / tc : t <= td ? Qp : t < td + tc ? Qp * (td + tc - t) / tc : 0;
    const p = Qp * td / tc; return t => t <= 0 ? 0 : t < td ? p * t / td : t <= tc ? p : t < tc + td ? p * (tc + td - t) / td : 0;
  }
  const STORMS = [5, 10, 15, 20, 25, 30, 45, 60, 90, 120, 180, 270, 360, 540, 720, 1080, 1440];
  // a circular orifice: full (head to its centre) or part full (the wet segment, head half its depth): the two meet when just full
  function orificeQ(d, y, cd) {
    if (!(y > 0) || !(d > 0)) return 0;
    if (y >= d) return cd * Math.PI * d * d / 4 * Math.sqrt(2 * G * (y - d / 2));
    const th = 2 * Math.acos(1 - 2 * y / d), a = d * d / 8 * (th - Math.sin(th)); return cd * a * Math.sqrt(G * y);
  }
  const weirQ = (L, y, cw) => y > 0 && L > 0 ? cw * L * Math.pow(y, 1.5) : 0;
  // the outlets: { cd, orifices: [{ d (m), inv (m above the floor) }], weir: { L (m), crest (m above the floor), cw } }. Depth h above the floor
  function outflow(o) {
    return h => { let s = 0; for (const r of o.orifices || []) s += orificeQ(+r.d, h - (+r.inv || 0), o.cd || 0.6); if (o.weir && +o.weir.L > 0) s += weirQ(+o.weir.L, h - (+o.weir.crest), o.weir.cw || 1.7); return s; };
  }
  // the storage: a tank (plan area, m2, vertical walls) or a stage-storage table ({ h: [m above the floor], v: [m3] }, rising)
  function storage(s) {
    if (s.kind === 'table') {
      const H = s.h, V = s.v, n = H.length, slope = n > 1 ? (V[n - 1] - V[n - 2]) / (H[n - 1] - H[n - 2]) : 0;
      return h => { if (h <= H[0]) return 0; if (h >= H[n - 1]) return V[n - 1] + (h - H[n - 1]) * slope; let k = 0; while (H[k + 1] < h) k++; return V[k] + (h - H[k]) * (V[k + 1] - V[k]) / (H[k + 1] - H[k]); };
    }
    const A = +s.area; return h => h > 0 ? A * h : 0;
  }
  // level-pool routing by the storage-indication (modified Puls) method on a fine table of levels: stable at any time step.
  // inflow(t min) m3/s; returns { peakQ, peakH, peakV, tPeakQ, tPeakH, series? } ; 'extra(t)' is added to the outflow for peakTotal (a bypass)
  function makeRouter(S, O, hTop) {
    const N = 900, hMax = Math.max(hTop * 3, hTop + 4), h = new Float64Array(N + 1), v = new Float64Array(N + 1), o = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) { h[i] = hMax * Math.pow(i / N, 1.6); v[i] = S(h[i]); o[i] = O(h[i]); }
    return function route(inflow, tEnd, dtS, extra, keep) {
      const n = Math.ceil(tEnd * 60 / dtS), f = new Float64Array(N + 1); for (let i = 0; i <= N; i++) f[i] = 2 * v[i] / dtS + o[i];
      let I1 = inflow(0), S1 = 0, O1 = 0, H1 = 0, pk = { peakQ: 0, peakH: 0, peakV: 0, peakT: 0, tPeakQ: 0, tPeakH: 0, tPeakT: 0, over: false, vin: 0, vout: 0 }, k = 0;
      const ser = keep ? { t: [0], i: [I1], o: [0], h: [0], x: [extra ? extra(0) : 0] } : null;
      for (let s = 1; s <= n; s++) {
        const t = s * dtS / 60, I2 = inflow(t), rhs = I1 + I2 + 2 * S1 / dtS - O1;
        let H2, S2, O2;
        if (rhs >= f[N]) { pk.over = true; const g = (f[N] - f[N - 1]) / (h[N] - h[N - 1]); H2 = h[N] + (rhs - f[N]) / g; S2 = v[N] + (H2 - h[N]) * (v[N] - v[N - 1]) / (h[N] - h[N - 1]); O2 = rhs - 2 * S2 / dtS; }
        else {
          if (f[k] > rhs) k = 0; while (k < N - 1 && f[k + 1] < rhs) k++;
          const a = f[k + 1] > f[k] ? (rhs - f[k]) / (f[k + 1] - f[k]) : 0; H2 = h[k] + a * (h[k + 1] - h[k]); S2 = v[k] + a * (v[k + 1] - v[k]); O2 = Math.max(0, rhs - 2 * S2 / dtS);
        }
        pk.vin += (I1 + I2) / 2 * dtS; pk.vout += (O1 + O2) / 2 * dtS;
        if (O2 > pk.peakQ) { pk.peakQ = O2; pk.tPeakQ = t; } if (H2 > pk.peakH) { pk.peakH = H2; pk.peakV = S2; pk.tPeakH = t; }
        const tot = O2 + (extra ? extra(t) : 0); if (tot > pk.peakT) { pk.peakT = tot; pk.tPeakT = t; }
        if (ser) { ser.t.push(t); ser.i.push(I2); ser.o.push(O2); ser.h.push(H2); ser.x.push(extra ? extra(t) : 0); }
        I1 = I2; S1 = S2; O1 = O2; H1 = H2;
      }
      pk.endV = S1; if (ser) pk.series = ser; return pk;
    };
  }

  // ---- a site: the PSD (pre-development peak), the catchment to the storage and the one that bypasses it.
  // site = { T (IFD table), area (m2, the whole site), pre: { c, tc }, osd: { area, c, tc }, by: { area, c, tc } | null, psd: { id: L/s } (entered values win) }
  function siteFlows(site) {
    const I10 = i10(site.T), A = +site.area, pre = c10(site.pre.c, I10), osd = c10(site.osd.c, I10), by = site.by && +site.by.area > 0 ? c10(site.by.c, I10) : null;
    const tcPre = Math.max(+site.pre.tc, 5), tcO = Math.max(+site.osd.tc, 5), tcB = by ? Math.max(+site.by.tc, 5) : 0;
    return AEPS.map(a => {
      const Ip = intensity(site.T, tcPre, a.aep), cp = cy(pre.c10, a), Qpre = Ip == null ? null : q(cp, r1(Ip), A / 1e4), given = site.psd && site.psd[a.id];
      const psd = given != null && given !== '' && isFinite(+given) ? +given / 1000 : Qpre;
      return { a, cPre: cp, iPre: Ip == null ? null : r1(Ip), Qpre, psd, psdGiven: psd !== Qpre, cOsd: cy(osd.c10, a), cBy: by ? cy(by.c10, a) : 0 };
    }).map(r => Object.assign(r, { tcPre, tcO, tcB }));
  }
  // the inflow and bypass of one AEP and duration
  function storm(site, F, td) {
    const a = F.a, Ad = +site.osd.area / 1e4, Ab = site.by ? +site.by.area / 1e4 : 0;
    const Io = intensity(site.T, Math.max(td, 5), a.aep), Qo = Io == null ? 0 : q(F.cOsd, Io, Ad), Qb = Io == null ? 0 : q(F.cBy, Io, Ab);
    return { inflow: trap(Qo, td, F.tcO), bypass: Ab > 0 ? trap(Qb, td, F.tcB) : null, Qo, Qb, end: td + Math.max(F.tcO, F.tcB || 0) };
  }
  const stormList = (F) => [...new Set(STORMS.concat([F.tcO, F.tcB].filter(x => x > 5).map(x => Math.round(x * 10) / 10)))].sort((x, y) => x - y);
  // the time step: a tenth of the catchment's tc, between 5 s and 60 s
  const stepOf = F => Math.min(60, Math.max(5, F.tcO * 6));
  // the unmitigated peak of one AEP: the inflow and the bypass added together, the largest over the storms
  function unmitigated(site, F) {
    let un = 0, unTd = 0;
    for (const td of stormList(F)) { const s = storm(site, F, td), step = Math.max(0.1, s.end / 600); for (let t = 0; t <= s.end + 1e-9; t += step) { const v = s.inflow(t) + (s.bypass ? s.bypass(t) : 0); if (v > un) { un = v; unTd = td; } } }
    return { q: un, td: unTd };
  }
  // every storm of one AEP through the storage: the critical storm for the site's discharge (outflow + bypass) and for the level.
  // The level peaks while the inflow falls (by td + tc), so each storm is routed to just past its end.
  function evaluate(site, F, router, opts) {
    const dt = stepOf(F), best = { peakT: -1, peakH: -1 }, list = (opts && opts.storms) || stormList(F), all = [];
    for (const td of list) {
      const s = storm(site, F, td); if (!(s.Qo > 0) && !(s.Qb > 0)) continue;
      const keep = opts && opts.keep === td, r = router(s.inflow, s.end + (keep ? Math.max(30, td * 0.6) : 2), dt, s.bypass, keep);
      r.td = td; r.Qin = s.Qo; r.Qby = s.Qb; all.push(r);
      if (r.peakT > best.peakT) { best.peakT = r.peakT; best.q = r; } if (r.peakH > best.peakH) { best.peakH = r.peakH; best.h = r; }
    }
    return { F, q: best.q, h: best.h, all, lastStorm: list[list.length - 1] };
  }
  // a design checked against every design AEP
  function check(site, design) {
    const Fs = siteFlows(site), S = storage(design.storage), O = outflow(design.outlets), top = +design.top, router = makeRouter(S, O, top || 1), w = design.outlets.weir;
    return Fs.map(F => { const E = evaluate(site, F, router), U = unmitigated(site, F);
      return Object.assign(E, { unmit: U.q, unmitTd: U.td, ok: E.q ? E.q.peakT <= F.psd * 1.0001 + 1e-9 : true, spills: E.h ? E.h.peakH > top + 1e-6 : false, weirOn: !!(w && +w.L > 0 && E.h && E.h.peakH > +w.crest + 1e-6), critLast: !!(E.h && E.h.td === E.lastStorm && E.h.td >= 1440) }); });
  }
  // one AEP's chart: the critical storm (for the level) with its whole recession
  function chart(site, design, id) {
    const F = siteFlows(site).find(x => x.a.id === id), E = check(site, design).find(x => x.F.a.id === id); if (!F || !E || !E.h) return null;
    const router = makeRouter(storage(design.storage), outflow(design.outlets), +design.top || 1), R = evaluate(site, F, router, { storms: [E.q.td], keep: E.q.td });
    return { F, E, r: R.all[0] };
  }

  // ---- auto-size. Control AEPs set the orifices (most frequent first): each orifice the largest that keeps the site's discharge (outflow + bypass)
  // within the PSD for its control AEP and for the checked AEPs between it and the control AEP below (the most frequent ones go with the first,
  // the rarest with the last); each orifice starts just above the level the one before reached in its control AEP. The tank's plan area
  // (unless fixed) is the least for which that works with the rarest level at or below the overflow weir. Sized with the weir shut: it only spills.
  // D: { top (m, the weir crest above the floor), area ('' for auto, or m2), dMin (m), control: [AEP ids], checks: [AEP ids], outlets: { cd, weir: { L, cw } } }
  function autosize(site, D) {
    const Fs = siteFlows(site), top = +D.top, cd = +D.outlets.cd || 0.6, dMin = Math.max(0.01, +D.dMin || 0.05), weir = { L: +(D.outlets.weir || {}).L || 0, cw: +(D.outlets.weir || {}).cw || 1.7, crest: top }, notes = [];
    const ctrlIds = AEPS.filter(a => (D.control || []).includes(a.id)).map(a => a.id), chkIds = AEPS.filter(a => (D.checks || D.control || []).includes(a.id) || ctrlIds.includes(a.id)).map(a => a.id);
    const U = {}; for (const F of Fs) U[F.a.id] = unmitigated(site, F);
    const needs = id => { const F = Fs.find(x => x.a.id === id); return U[id].q > F.psd; };
    const ctrl = ctrlIds.filter(id => { if (needs(id)) return true; notes.push('The ' + aepLabel(aepById(id)) + ' needs no storage: the developed site is within the PSD without it.'); return false; });
    const done = (ok, area, orifices, why) => ({ ok, notes: why ? notes.concat([why]) : notes, design: { storage: { kind: 'tank', area }, top, outlets: { cd, orifices, weir } } });
    if (!ctrl.length) return done(true, +D.area > 0 ? +D.area : 1, []);
    for (const id of chkIds) { const F = Fs.find(x => x.a.id === id); if (F.tcB) { const s = storm(site, F, F.tcB); if (s.Qb >= F.psd) return done(false, +D.area > 0 ? +D.area : 1, [], 'The area that bypasses the storage gives more than the PSD on its own in the ' + aepLabel(F.a) + ': no storage can make up for it. Send more of the site to the storage.'); } }
    // the checked AEPs each orifice answers for
    const order = AEPS.map(a => a.id), pos = id => order.indexOf(id), groups = ctrl.map((id, j) => chkIds.filter(c => needs(c) && (j === 0 || pos(c) > pos(ctrl[j - 1])) && (j === ctrl.length - 1 || pos(c) <= pos(id))).map(c => Fs.find(x => x.a.id === c)));
    const shut = { L: 0, cw: weir.cw, crest: top };
    function size(area, beta) {
      const S = storage({ kind: 'tank', area }), orifices = []; let inv = 0;
      for (let j = 0; j < ctrl.length; j++) {
        const G = groups[j], last = j === ctrl.length - 1, f = last ? 1 : beta, Fc = Fs.find(x => x.a.id === ctrl[j]);
        const run = d => { const router = makeRouter(S, outflow({ cd, orifices: orifices.concat([{ d, inv }]), weir: shut }), top); let worst = -Infinity, hc = 0, hmax = 0;
          for (const F of G) { const E = evaluate(site, F, router); worst = Math.max(worst, E.q.peakT - F.psd * f * 0.999); hmax = Math.max(hmax, E.h.peakH); if (F === Fc) hc = E.h.peakH; }
          return { worst, hc, hmax }; };
        let lo = dMin, E = run(lo);
        if (E.worst > 0) return { ok: false, stage: j, orifices: orifices.concat([{ d: lo, inv, aep: Fc.a.id }]), why: 'even a ' + Math.round(dMin * 1000) + ' mm orifice' + (j ? ' (with the ones below it)' : '') + ' lets the ' + aepLabel(Fc.a) + ' out above the PSD' };
        let hi = 1.5; const Eh = run(hi);
        if (Eh.worst <= 0) { lo = hi; E = Eh; }
        else for (let it = 0; it < 22 && hi - lo > 0.0005; it++) { const m = (lo + hi) / 2, Em = run(m); if (Em.worst <= 0) { lo = m; E = Em; } else hi = m; }
        const d = Math.max(dMin, Math.floor(lo * 200 + 1e-6) / 200); if (d !== lo) E = run(d);   // down to the 5 mm below
        orifices.push({ d, inv, aep: Fc.a.id });
        if (E.hmax > top + 1e-6) return { ok: false, overTop: true, orifices, why: 'the ' + aepLabel(Fc.a) + ' rises over the overflow weir' };
        inv = Math.min(top, Math.ceil((E.hc + 0.005) * 100) / 100);   // the next orifice just above this level
      }
      return { ok: true, orifices };
    }
    function sizeAny(area) { let R = null; for (const beta of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) { R = size(area, beta); if (R.ok || R.overTop || R.stage === 0) return R; } return R; }
    if (+D.area > 0) { const R = sizeAny(+D.area); return done(R.ok, +D.area, R.orifices, R.ok ? '' : 'With the plan area fixed at ' + (+D.area) + ' m², ' + R.why + '.'); }
    let lo = 0, hi = 1, R = sizeAny(hi), n = 0;
    while (!R.ok && R.overTop && n++ < 26) { lo = hi; hi *= 2; R = sizeAny(hi); }
    if (!R.ok) return done(false, hi, R.orifices, 'No tank works: ' + R.why + (R.overTop ? '. Make it deeper.' : '. Check the PSD, the bypass and the smallest orifice.'));
    let best = R; for (let it = 0; it < 20 && hi - lo > Math.max(0.05, hi * 0.002); it++) { const m = (lo + hi) / 2, Rm = sizeAny(m); if (Rm.ok) { hi = m; best = Rm; } else lo = m; }
    let area = Math.ceil(hi * 10) / 10, Rf = sizeAny(area); if (!Rf.ok) { area = hi; Rf = best; }
    return done(true, area, Rf.orifices);
  }
  // the stage, storage and discharge table (every 'step' m to 'to' m above the floor)
  function stageTable(design, step, to) {
    const S = storage(design.storage), o = design.outlets, rows = [];
    for (let h = 0; h <= to + 1e-9; h += step) { const hh = Math.round(h * 1000) / 1000, parts = (o.orifices || []).map(r => orificeQ(+r.d, hh - (+r.inv || 0), o.cd || 0.6)), w = o.weir && +o.weir.L > 0 ? weirQ(+o.weir.L, hh - +o.weir.crest, o.weir.cw || 1.7) : 0;
      rows.push({ h: hh, v: S(hh), parts, w, q: parts.reduce((s, x) => s + x, 0) + w }); }
    return rows;
  }

  const api = { G, AEPS, aepById, aepLabel, C10_FI, C10_BANDS, LAND, PERM, band, c10, cy, depth, intensity, i10, hasAeps, friend, bransby, travel, HORTON, INLET, tcOf, q, r1, r2, rational, combined, trap, STORMS, orificeQ, weirQ, outflow, storage, makeRouter, siteFlows, storm, stormList, unmitigated, evaluate, check, chart, autosize, stageTable };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Hydro = api;
})(typeof window !== 'undefined' ? window : globalThis);
