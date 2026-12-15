// Scrape's sums: a driveway or ramp long section (chainage from the road, reduced levels) checked for grades, changes of grade and the
// design car's ground clearance. No page. Used by the page (window.Profile) and by the tests in Node (module.exports).
(function (root) {
  'use strict';

  // ---- the design vehicles. Lengths in m, clearances in m, angles in degrees. A rigid vehicle: the front axle, wheelbase wb to the centre of the
  // rear axle group (n axles s apart), overhangs fo and ro (measured from the front axle and the rear group's centre), c under the body between
  // the axles, the approach and departure angles af and ar. An articulated vehicle (a prime mover and semi-trailer): the prime mover as a rigid
  // vehicle (its drive group n axles s apart), the kingpin kp ahead of the drive group's centre, pro the prime mover's rear overhang behind it;
  // the trailer tw from the kingpin to the centre of its axle group (tn axles ts apart), tro its rear overhang behind that centre, tfo its front
  // overhang ahead of the kingpin, tc under it, ar its departure angle. ht and wr only draw it (body height, wheel radius).
  const VEHICLES = {
    B99: { name: 'B99 car (AS/NZS 2890.1)', short: 'B99 car', kind: 'rigid', wb: 3.05, fo: 0.95, ro: 1.20, n: 1, s: 0, c: 0.12, af: 10, ar: 10, ht: 1.45, wr: 0.33, look: 'car',
      src: 'AS/NZS 2890.1 Appendix C ground clearance template.' },
    B85: { name: 'B85 car (AS/NZS 2890.1)', short: 'B85 car', kind: 'rigid', wb: 2.80, fo: 0.92, ro: 1.19, n: 1, s: 0, c: 0.12, af: 10, ar: 10, ht: 1.45, wr: 0.32, look: 'car',
      src: 'AS/NZS 2890.1 Appendix C ground clearance template.' },
    SRV: { name: 'SRV small rigid vehicle, 6.4 m (AS 2890.2)', short: 'SRV', kind: 'rigid', wb: 3.8, fo: 1.05, ro: 1.55, n: 1, s: 0, c: 0.20, af: 15, ar: 12, ht: 3.3, wr: 0.40, look: 'truck',
      src: 'Wheelbase and overhangs as AS 2890.2 Table 2.1 gives them; the clearance and angles are typical values: set them from AS 2890.2 Appendix A or the vehicle.' },
    MRV: { name: 'MRV medium rigid vehicle, 8.8 m (AS 2890.2)', short: 'MRV', kind: 'rigid', wb: 5.0, fo: 1.5, ro: 2.3, n: 1, s: 0, c: 0.25, af: 15, ar: 12, ht: 3.6, wr: 0.50, look: 'truck',
      src: 'Wheelbase and overhangs as AS 2890.2 Table 2.1 gives them; the clearance and angles are typical values: set them from AS 2890.2 Appendix A or the vehicle.' },
    HRV: { name: 'HRV heavy rigid vehicle, 12.5 m (AS 2890.2)', short: 'HRV', kind: 'rigid', wb: 6.6, fo: 2.4, ro: 3.5, n: 2, s: 1.4, c: 0.25, af: 15, ar: 12, ht: 4.0, wr: 0.50, look: 'truck',
      src: 'Wheelbase (to the centre of the tandem), overhangs and tandem as AS 2890.2 Table 2.1 gives them; the clearance and angles are typical values: set them from AS 2890.2 Appendix A or the vehicle.' },
    RCV: { name: 'Refuse collection vehicle, 10.2 m (BCC rear loader)', short: 'refuse vehicle', kind: 'rigid', wb: 5.5, fo: 1.513, ro: 3.222, n: 2, s: 1.37, c: 0.25, af: 15.5, ar: 15, ht: 3.75, wr: 0.50, look: 'rcv',
      src: 'Brisbane City Council\'s rear loading refuse vehicle (Acco 2350) as its turning template BSD-3008 sheet 2 draws it: 1.513 m front overhang, 5.5 m wheelbase, 3.222 m rear overhang. The tandem spacing, 250 mm under the body and the 15.5° and 15° end angles are typical rear-loader values: set them from the vehicle.' },
    AV: { name: 'AV 19 m semi-trailer (prime mover and semi-trailer)', short: '19 m semi-trailer', kind: 'artic', fo: 1.4, wb: 5.8, n: 2, s: 1.3, kp: 0.5, pro: 1.0, c: 0.25, af: 15,
      tw: 9.5, tn: 3, ts: 1.37, tro: 2.8, tfo: 1.4, tc: 0.30, ar: 10, pl: null, ht: 4.3, wr: 0.50, look: 'artic',
      src: 'A 19 m semi-trailer at the legal limits for its length: kingpin to rear 12.3 m and kingpin to the centre of the tri-axle group 9.5 m (ADR 43/04), the prime mover typical. The clearances (250 mm under the prime mover, 300 mm under the trailer) and the angles are typical values: set them from AS 2890.2 Appendix A or the vehicle.' }
  };
  const lenOf = v => v.kind === 'artic' ? +v.fo + +v.wb - +v.kp + +v.tw + +v.tro : +v.fo + +v.wb + +v.ro;
  // a vehicle with every number it needs (older saves have a car's six only)
  function norm(v) {
    const o = Object.assign({ kind: 'rigid', n: 1, s: 0, ht: 1.45, wr: 0.33 }, v || {});
    for (const k of ['wb', 'fo', 'ro', 'n', 's', 'c', 'af', 'ar', 'kp', 'pro', 'tw', 'tn', 'ts', 'tro', 'tfo', 'tc', 'ht', 'wr']) if (o[k] != null && o[k] !== '') o[k] = +o[k];
    o.n = Math.max(1, Math.round(o.n || 1)); if (o.kind === 'artic') { o.tn = Math.max(1, Math.round(o.tn || 1)); o.ts = o.ts || 0; o.kp = o.kp || 0; o.pro = o.pro || 0; o.tfo = o.tfo || 0; }
    return o;
  }
  // ---- the rules. Grades and changes of grade in %; null for no check. maxIn / maxOut: steepest grade inside / outside the property boundary;
  // first6 (with firstLen, 6 m unless set): the steepest grade for the first part inside the boundary; longLen, maxLong: a run steeper than maxLong
  // may be at most longLen m long; summit / sag: the largest change of grade at a crest / a dip, at a point or (win, m) over any shorter length of
  // travel; minSeg: the shortest grade between changes of grade; trans: the length of each transition used to fix a change
  const RULES = {
    bcc: { name: 'Brisbane City Council: residential driveway', maxIn: 25, maxOut: 16.667, longLen: null, maxLong: null, first6: null, firstLen: null, summit: 8.333, sag: 8.333, win: 1, minSeg: null, trans: 1, veh: 'B99',
      src: 'Brisbane City Council driveway technical standards: at most 1:4 inside the property boundary and 1:6 outside it; rate of change at most 1:12 over at least 1 m (BSD-2024 and BSD-2025 show the recommended grades).' },
    asDom: { name: 'AS/NZS 2890.1: domestic driveway', maxIn: 25, maxOut: null, longLen: null, maxLong: null, first6: null, firstLen: null, summit: 12.5, sag: 15, win: null, minSeg: null, trans: 2, veh: 'B85',
      src: 'AS/NZS 2890.1:2004: 1:4 at most; changes of grade at most 1:8 at a crest and 1:6.7 at a dip, with 2 m transitions for larger changes, checked with the ground clearance template. Outside the property, the council\'s rule.' },
    asRes: { name: 'AS/NZS 2890.1: private or residential car park ramp', maxIn: 25, maxOut: null, longLen: 20, maxLong: 20, first6: 5, firstLen: 6, summit: 12.5, sag: 15, win: null, minSeg: null, trans: 2, veh: 'B99',
      src: 'AS/NZS 2890.1:2004 (check against your copy): ramps 1:4 up to 20 m long, 1:5 longer; 1:20 for the first 6 m inside the boundary (relaxed for small car parks); changes of grade 1:8 at a crest, 1:6.7 at a dip.' },
    asPub: { name: 'AS/NZS 2890.1: public car park ramp', maxIn: 20, maxOut: null, longLen: 20, maxLong: 16.667, first6: 5, firstLen: 6, summit: 12.5, sag: 15, win: null, minSeg: null, trans: 2, veh: 'B99',
      src: 'AS/NZS 2890.1:2004 (check against your copy): ramps 1:5 up to 20 m long, 1:6 longer; 1:20 for the first 6 m inside the boundary; changes of grade 1:8 at a crest, 1:6.7 at a dip.' },
    bccSvc: { name: 'Brisbane City Council: service and refuse vehicle access', maxIn: 10, maxOut: null, longLen: null, maxLong: null, first6: 5, firstLen: 6, summit: 5, sag: 5, win: 10.3, minSeg: null, trans: 10.3, veh: 'RCV',
      src: 'Brisbane City Council\'s Transport, access, parking and servicing PSP for service vehicles, as traffic reports quote it for the Council\'s refuse vehicle (check against the current PSP): ramps at most 1:10, 1:20 for the first 6 m inside the boundary, changes of grade at most 5% (1:20) over a length equal to the longest vehicle (10.3 m for the Council\'s rear loader). Outside the property, BSD-2021\'s crossover.' },
    as2Srv: { name: 'AS 2890.2: small rigid vehicle (up to 6.4 m)', maxIn: 15.385, maxOut: null, longLen: null, maxLong: null, first6: 5, firstLen: 6.6, summit: 8.333, sag: 8.333, win: 4, minSeg: null, trans: 4, veh: 'SRV',
      src: 'AS 2890.2:2018 as compliance summaries give it (check against your copy): grades at most 1:6.5 (1:8 where vehicles reverse on the ramp), 1:20 for the first 6.6 m inside the boundary, changes of grade at most 1:12 in any 4 m of travel.' },
    as2Rigid: { name: 'AS 2890.2: rigid vehicle up to 12.5 m (MRV, HRV, refuse)', maxIn: 15.385, maxOut: null, longLen: null, maxLong: null, first6: 5, firstLen: 6.6, summit: 6.25, sag: 6.25, win: 7, minSeg: null, trans: 7, veh: 'HRV',
      src: 'AS 2890.2:2018 as compliance summaries give it (check against your copy): grades at most 1:6.5 (1:8 where vehicles reverse on the ramp), 1:20 for the first 6.6 m inside the boundary, changes of grade at most 1:16 in any 7 m of travel.' },
    as2Av: { name: 'AS 2890.2: articulated vehicle up to 19 m', maxIn: 15.385, maxOut: null, longLen: null, maxLong: null, first6: 5, firstLen: 9.1, summit: 6.25, sag: 6.25, win: 10, minSeg: null, trans: 10, veh: 'AV',
      src: 'AS 2890.2:2018 as compliance summaries give it (check against your copy): grades at most 1:6.5 (1:8 where vehicles reverse on the ramp), 1:20 for the first 9.1 m inside the boundary, changes of grade at most 1:16 in any 10 m of travel.' }
  };
  const ratio = g => !g ? 'flat' : '1:' + (Math.abs(100 / g) >= 100 ? Math.round(Math.abs(100 / g)) : +(Math.abs(100 / g)).toFixed(1));
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const SLACK = 5e-4;   // % : limits are typed rounded (8.333 for 1:12), so a grade at the limit passes

  // ---- the profile: points [{ ch, rl }] sorted by chainage, duplicates dropped
  function clean(pts) { const p = pts.filter(q => isFinite(+q.ch) && isFinite(+q.rl)).map(q => Object.assign({}, q, { ch: +q.ch, rl: +q.rl })).sort((a, b) => a.ch - b.ch); return p.filter((q, i) => !i || q.ch - p[i - 1].ch > 1e-6); }
  // the level at chainage x, the end grades carried on past the ends
  function levelFn(p) {
    const n = p.length, g0 = n > 1 ? (p[1].rl - p[0].rl) / (p[1].ch - p[0].ch) : 0, g1 = n > 1 ? (p[n - 1].rl - p[n - 2].rl) / (p[n - 1].ch - p[n - 2].ch) : 0;
    const X = Float64Array.from(p.map(q => q.ch)), Z = Float64Array.from(p.map(q => q.rl));
    return x => {
      if (x <= X[0]) return Z[0] + (x - X[0]) * g0; if (x >= X[n - 1]) return Z[n - 1] + (x - X[n - 1]) * g1;
      let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= x) lo = m; else hi = m; }
      return Z[lo] + (x - X[lo]) * (Z[hi] - Z[lo]) / (X[hi] - X[lo]);
    };
  }

  // ---- the grade checks. boundary: the property boundary's chainage (null: all inside). Grades in %, positive rising with chainage
  function grades(pts, R, boundary) {
    const p = clean(pts), b = boundary == null || boundary === '' || !isFinite(+boundary) ? null : +boundary, segs = [], verts = [], fails = [];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], c = p[i + 1], len = c.ch - a.ch, g = (c.rl - a.rl) / len * 100;
      const inside = b == null ? 1 : Math.max(0, Math.min(c.ch, Infinity) - Math.max(a.ch, b)) > 1e-9 ? 1 : 0, outside = b != null && Math.min(c.ch, b) - a.ch > 1e-9 ? 1 : 0;
      const lims = []; if (inside && R.maxIn != null) lims.push(['inside the property', +R.maxIn]); if (outside && R.maxOut != null) lims.push(['outside the property', +R.maxOut]);
      const fl = R.firstLen != null && +R.firstLen > 0 ? +R.firstLen : 6;
      if (b != null && R.first6 != null && Math.min(c.ch, b + fl) - Math.max(a.ch, b) > 1e-9) lims.push(['the first ' + (+fl.toFixed(2)) + ' m inside the boundary', +R.first6]);
      let lim = null, why = ''; for (const [w, v] of lims) if (lim == null || v < lim) { lim = v; why = w; }
      const s = { i, ch0: a.ch, ch1: c.ch, rl0: a.rl, rl1: c.rl, len, g, zone: inside && outside ? 'both' : inside ? 'in' : 'out', lim, why, ok: lim == null || Math.abs(g) <= lim + SLACK };
      segs.push(s); if (!s.ok) fails.push({ kind: 'grade', at: s, text: 'Ch ' + a.ch.toFixed(2) + ' to ' + c.ch.toFixed(2) + ': ' + Math.abs(g).toFixed(1) + '% (' + ratio(g) + ') is steeper than ' + lim + '% for ' + why });
    }
    for (let i = 1; i < p.length - 1; i++) {
      const g1 = segs[i - 1].g, g2 = segs[i].g, dg = g2 - g1, kind = dg > 0 ? 'sag' : 'summit', lim = kind === 'sag' ? R.sag : R.summit;
      verts.push({ i, ch: p[i].ch, rl: p[i].rl, g1, g2, dg, kind, lim: lim == null ? null : +lim, ok: true });
    }
    // the changes of grade: each one, and (win) every run of them closer together than win, against the limit for its sign (a dip rising, a crest
    // falling). Changes exactly win apart are not added together: a transition win long, with a change at each end, passes.
    const W = R.win != null && +R.win > 0 ? +R.win : 0, bad = [];
    for (let i = 0; i < verts.length; i++) {
      let sum = 0, worst = null;
      for (let j = i; j < verts.length && (j === i || verts[j].ch - verts[i].ch < W - 1e-6); j++) {
        sum += verts[j].dg; const lim = sum > 0 ? R.sag : R.summit;
        if (lim != null && Math.abs(sum) > +lim + SLACK && (!worst || Math.abs(sum) - +lim > Math.abs(worst.sum) - worst.lim)) worst = { i, j, sum, lim: +lim };
      }
      if (worst) bad.push(worst);
    }
    // overlapping runs are one problem: report each group once, by its worst run
    bad.sort((a, b) => a.i - b.i);
    for (let k = 0; k < bad.length;) {
      let g = bad[k], hi = g.j, worst = g; k++;
      while (k < bad.length && bad[k].i <= hi) { hi = Math.max(hi, bad[k].j); if (Math.abs(bad[k].sum) - bad[k].lim > Math.abs(worst.sum) - worst.lim) worst = bad[k]; k++; }
      for (let m = g.i; m <= hi; m++) verts[m].ok = false;
      const v0 = verts[worst.i], v1 = verts[worst.j], kind = worst.sum > 0 ? 'dip' : 'crest';
      fails.push(worst.i === worst.j
        ? { kind: 'change', at: v0, text: 'Ch ' + v0.ch.toFixed(2) + ': a ' + Math.abs(worst.sum).toFixed(1) + '% change of grade at a ' + kind + ' (at most ' + worst.lim + '%' + (W ? ' in any ' + W + ' m' : '') + ')' }
        : { kind: 'change', at: v0, to: v1, text: 'Ch ' + v0.ch.toFixed(2) + ' to ' + v1.ch.toFixed(2) + ': the grade changes ' + Math.abs(worst.sum).toFixed(1) + '% (a ' + kind + ') within ' + (+(v1.ch - v0.ch).toFixed(2)) + ' m (at most ' + worst.lim + '% in any ' + W + ' m)' });
    }
    // the shortest grade between two changes of grade of 1% or more (the ends of the profile excepted)
    if (R.minSeg != null) for (let i = 1; i < segs.length - 1; i++) { const s = segs[i]; if (Math.abs(verts[i - 1].dg) >= 1 && Math.abs(verts[i].dg) >= 1 && s.len < +R.minSeg - 1e-6) { s.short = true; fails.push({ kind: 'short', at: s, text: 'Ch ' + s.ch0.toFixed(2) + ' to ' + s.ch1.toFixed(2) + ': only ' + s.len.toFixed(2) + ' m between changes of grade (at least ' + (+R.minSeg) + ' m)' }); } }
    // a long run steeper than the long-ramp grade, inside the property
    if (R.longLen != null && R.maxLong != null) { let run = null; const close = () => { if (run && run.len > +R.longLen + 1e-6) fails.push({ kind: 'long', at: run, text: 'Ch ' + run.ch0.toFixed(2) + ' to ' + run.ch1.toFixed(2) + ': ' + run.len.toFixed(1) + ' m steeper than ' + (+R.maxLong) + '% (longer than ' + (+R.longLen) + ' m)' }); run = null; };
      for (const s of segs) { if (s.zone !== 'out' && Math.abs(s.g) > +R.maxLong + 1e-6) { if (!run) run = { ch0: s.ch0, ch1: s.ch1, len: 0 }; run.ch1 = s.ch1; run.len += s.len; s.longRun = true; } else close(); } close(); }
    return { p, segs, verts, fails, boundary: b };
  }

  // ---- the ground clearance check. The vehicle drives the profile with its wheels on it (knife edges, as the templates have them). Each body
  // rests on two supports: a single axle on the profile, or an axle group's centre at the mean of its axles' levels (an equalising bogie); its
  // front support where the chord to it is the wheelbase long. A semi-trailer rests on the kingpin, on the prime mover's chord, and its own axle
  // group. Under a body: the clearance c above its chord between the supports, measured vertically. Under an overhang: a line rising from the
  // last axle at the end angle; the margin there is the angle to spare (degrees), the end angle less the steepest line from that axle to the
  // ground under the overhang. Below zero it scrapes. The ground is straight between the points, so the tightest spot is always at a point or at
  // an end: only those are looked at.
  // nose: +1 nose towards higher chainage (driving in forwards from the road), -1 nose towards the road (reversing in, or driving out forwards)
  const DEG = 180 / Math.PI, EX = 0.03;
  function geometry(pts, veh, nose) {
    const p0 = clean(pts); if (p0.length < 2) return null;
    const p = nose < 0 ? p0.map(q => ({ ch: -q.ch, rl: q.rl })).reverse() : p0, z = levelFn(p), X = Float64Array.from(p.map(q => q.ch)), V = norm(veh);
    const zg = (x, n, s) => { if (n <= 1) return z(x); let t = 0; for (let i = 0; i < n; i++) t += z(x + (i - (n - 1) / 2) * s); return t / n; };
    const fwd = (x0, z0, L, f) => { let lo = x0, hi = x0 + L; for (let k = 0; k < 44; k++) { const m = (lo + hi) / 2; if (Math.hypot(m - x0, f(m) - z0) < L) lo = m; else hi = m; } const x = (lo + hi) / 2; return [x, f(x)]; };
    const back = (x0, z0, L, f) => { let lo = x0 - L, hi = x0; for (let k = 0; k < 44; k++) { const m = (lo + hi) / 2; if (Math.hypot(x0 - m, z0 - f(m)) < L) hi = m; else lo = m; } const x = (lo + hi) / 2; return [x, f(x)]; };
    const axlesOf = (x, n, s) => { const a = []; for (let i = 0; i < n; i++) a.push(x + (i - (n - 1) / 2) * s); return a; };
    // the bodies at one position: at is the rear (rigid) or drive (articulated) axle group's centre
    function place(at) {
      const h = (V.n - 1) * V.s / 2, z0 = zg(at, V.n, V.s), [xf, zf] = fwd(at, z0, V.wb, z), t = [(xf - at) / V.wb, (zf - z0) / V.wb];
      // an overhang's line starts at its last axle's own contact with the ground (in a dip the trailing axle of a group sits below the chord)
      const u1 = { O: [at, z0], t, parts: [['belly', h, V.wb, V.c], ['front', xf, 1, V.fo, V.af], V.kind === 'artic' ? null : ['rear', at - h, -1, V.ro - h, V.ar]].filter(Boolean) };
      const axles = axlesOf(at, V.n, V.s).concat([xf]);
      if (V.kind !== 'artic') return { units: [u1], axles, pitch: 0 };
      const K = [at + V.kp * t[0], z0 + V.kp * t[1]], ht = (V.tn - 1) * V.ts / 2, [xt, zt] = back(K[0], K[1], V.tw, x => zg(x, V.tn, V.ts)), t2 = [(K[0] - xt) / V.tw, (K[1] - zt) / V.tw];
      const upto = V.tw - V.kp - V.pro;   // the trailer's underside clear of the prime mover: from its axle group up to the prime mover's rear
      const u2 = { O: [xt, zt], t: t2, K, parts: [upto > ht + 0.1 ? ['tbelly', ht, upto, V.tc] : null, ['rear', xt - ht, -1, V.tro - ht, V.ar]].filter(Boolean) };
      return { units: [u1, u2], axles: axles.concat(axlesOf(xt, V.tn, V.ts)), pitch: (Math.atan2(t2[1], t2[0]) - Math.atan2(t[1], t[0])) * DEG };
    }
    const idx = x => { let lo = 0, hi = X.length; while (lo < hi) { const m = (lo + hi) >> 1; if (X[m] < x) lo = m + 1; else hi = m; } return lo; };
    // the margin of one part: [kind, u0, u1 or dir, c or length, angle]
    function margin(U, part) {
      const [ox, oz] = U.O, [tx, tz] = U.t, k = part[0];
      if (k === 'belly' || k === 'tbelly') {
        const c = part[3], xa = ox + part[1] * tx - c * tz, xb = ox + part[2] * tx - c * tz, cand = [xa, xb];
        for (let i = idx(xa); i < X.length && X[i] < xb; i++) cand.push(X[i]);
        let best = null; for (const x of cand) { const g = oz + (x - ox) * tz / tx + c / tx - z(x); if (!best || g < best.m) best = { m: g, clr: g, x }; }
        return best;
      }
      const ax = part[1], az = z(ax), dir = part[2], L = part[3], ang = part[4], ta = Math.tan(ang / DEG), px = ax, xe = ax + dir * L * tx;
      if (!(L > EX)) return null;
      // the ground under the overhang's end: where the ground's distance along the chord from the axle is L (a ground above the chord lies a
      // little further along than the chord's own point there)
      const al = x => dir * ((x - ax) * tx + (z(x) - az) * tz);
      let xEnd = xe; for (let k = 0; k < 6; k++) { const f = al(xEnd) - L, df = (al(xEnd + 1e-4) - al(xEnd - 1e-4)) / 2e-4; if (!(Math.abs(df) > 1e-6)) break; xEnd -= f / df; if (Math.abs(f) < 1e-9) break; }
      const lo = Math.min(px, xEnd), hi = Math.max(px, xEnd), cand = [xEnd]; for (let i = idx(lo); i < X.length && X[i] <= hi; i++) cand.push(X[i]);
      let best = null;
      for (const x of cand) {
        const zz = z(x), along = al(x), w = -(x - ax) * tz + (zz - az) * tx;
        if (along <= EX || along > L + 1e-6) continue;   // (the end itself is at L, to the rounding)
        const m = ang - Math.atan2(w, along) * DEG; if (!best || m < best.m) best = { m, clr: (along * ta - w) / tx, x };
      }
      return best;
    }
    const front = V.kind === 'artic' ? V.wb + V.fo : V.wb + V.fo, rearLen = V.kind === 'artic' ? V.tw + V.tro - V.kp : V.ro;
    return { p, z, V, place, margin, x0: p[0].ch - front, x1: p[p.length - 1].ch + rearLen, flip: x => nose < 0 ? -x : x };
  }
  function drive(pts, veh, nose, step) {
    const G = geometry(pts, veh, nose); if (!G) return null;
    const { V, place, margin, flip } = G, kinds = V.kind === 'artic' ? ['belly', 'front', 'tbelly', 'rear'] : ['belly', 'front', 'rear'];
    const d = Math.max(step || 0.02, (G.x1 - G.x0) / 4000), best = {}, trace = []; let pMax = null, pMin = null;
    for (let at = G.x0; at <= G.x1 + 1e-9; at += d) {
      const P = place(at), t = { at, a: Math.min(...P.axles), b: Math.max(...P.axles), pitch: P.pitch };
      for (const U of P.units) for (const part of U.parts) {
        const r = margin(U, part); if (!r) continue; const k = part[0];
        if (t[k] == null || r.m < t[k]) t[k] = r.m;
        if (!best[k] || r.m < best[k].m) best[k] = Object.assign(r, { at, a: t.a, b: t.b });
      }
      if (V.kind === 'artic') { if (!pMax || P.pitch > pMax.v) pMax = { v: P.pitch, at }; if (!pMin || P.pitch < pMin.v) pMin = { v: P.pitch, at }; }
      trace.push(t);
    }
    const out = {};
    for (const k of kinds) { const B = best[k]; out[k] = B ? { margin: B.m, clr: B.clr, ch: flip(B.x), at: flip(B.at), a: Math.min(flip(B.a), flip(B.b)), b: Math.max(flip(B.a), flip(B.b)), scrapes: B.m < -1e-4 } : null; }
    // the tightest part: any that scrapes, else the least margin as a share of the vehicle's own (its clearance, or its end angle)
    const ref = { belly: V.c, tbelly: V.tc, front: V.af, rear: V.ar }, share = k => out[k] ? out[k].margin / ref[k] : Infinity;
    const worst = kinds.filter(k => out[k]).sort((a, b) => share(a) - share(b))[0];
    // the fifth wheel: the trailer's pitch on the prime mover (positive: the trailer's nose up relative to the prime mover), against a limit if set
    const pitch = V.kind === 'artic' ? { max: pMax.v, maxAt: flip(pMax.at), min: pMin.v, minAt: flip(pMin.at), lim: V.pl != null && V.pl !== '' && +V.pl > 0 ? +V.pl : null } : null;
    if (pitch) pitch.over = pitch.lim != null && Math.max(Math.abs(pitch.max), Math.abs(pitch.min)) > pitch.lim + 1e-6;
    return { nose, kind: V.kind, parts: out, worst, scrapes: kinds.some(k => out[k] && out[k].scrapes), pitch,
      trace: trace.map(t => Object.assign({}, t, { at: flip(t.at), a: Math.min(flip(t.a), flip(t.b)), b: Math.max(flip(t.a), flip(t.b)) })) };
  }
  // the margins at one position (at: the rear or drive group's centre, in the profile's own chainage)
  function at(pts, veh, nose, x) {
    const G = geometry(pts, veh, nose); if (!G) return null; const P = G.place(G.flip(x)), o = { pitch: P.pitch, axles: P.axles.map(G.flip), units: P.units.map(U => ({ O: [G.flip(U.O[0]), U.O[1]], t: U.t, K: U.K ? [G.flip(U.K[0]), U.K[1]] : null })) };
    for (const U of P.units) for (const part of U.parts) { const r = G.margin(U, part); if (r) o[part[0]] = { margin: r.m, clr: r.clr, ch: G.flip(r.x) }; }
    return o;
  }
  // the vehicle at one position, for drawing: { bodies: [outline], under: [polylines], wheels: [[ch, rl]], wr }, in the profile's own chainages
  function pose(pts, veh, nose, at) {
    const G = geometry(pts, veh, nose); if (!G) return null;
    const { V, place, z, flip } = G, P = place(flip(at)), bodies = [], under = [];
    const pt = (U, u, v) => { const [ox, oz] = U.O, [tx, tz] = U.t; return [flip(ox + u * tx - v * tz), oz + u * tz + v * tx]; };
    const U1 = P.units[0], h = (V.n - 1) * V.s / 2, tf = Math.tan(V.af / DEG), tr = Math.tan(V.ar / DEG);
    const ohl = (U, ax, dir, L, ta) => { const [tx, tz] = U.t, az = z(ax); return [[flip(ax), az], [flip(ax + dir * L * tx - L * ta * tz), az + dir * L * tz + L * ta * tx]]; };   // an overhang's line from its axle's contact
    under.push(ohl(U1, P.axles[V.n], 1, V.fo, tf), [pt(U1, h, V.c), pt(U1, V.wb, V.c)]);
    if (V.look === 'car') {
      const fo = V.fo, ro = V.ro, top = V.ht, wb = V.wb;
      bodies.push([pt(U1, -ro, ro * tr), pt(U1, -ro, 0.75), pt(U1, -ro * 0.6, top * 0.62), pt(U1, 0.3, top), pt(U1, wb - 0.2, top), pt(U1, wb + fo * 0.55, 0.8), pt(U1, wb + fo, 0.62), pt(U1, wb + fo, fo * tf)]);
    } else if (V.kind !== 'artic') {
      const fo = V.fo, ro = V.ro, wb = V.wb, cab = Math.min(2.2, fo + 1.2), r0 = Math.max((ro - h) * tr, 0.45), cabH = Math.min(V.ht, 3.0);
      bodies.push([pt(U1, -ro, r0), pt(U1, -ro, V.ht), pt(U1, wb + fo - cab - 0.15, V.ht), pt(U1, wb + fo - cab - 0.15, cabH - 0.2), pt(U1, wb + fo - cab, cabH), pt(U1, wb + fo - 0.35, cabH), pt(U1, wb + fo, cabH - 0.6), pt(U1, wb + fo, Math.max(fo * tf, 0.45))]);
    } else {
      const U2 = P.units[1], ht = (V.tn - 1) * V.ts / 2, deck = 1.3;
      bodies.push([pt(U1, -V.pro, 0.9), pt(U1, -V.pro, 1.15), pt(U1, V.wb - 1.6, 1.15), pt(U1, V.wb - 1.6, 3.1), pt(U1, V.wb + V.fo - 0.35, 3.1), pt(U1, V.wb + V.fo, 2.5), pt(U1, V.wb + V.fo, Math.max(V.fo * tf, 0.5)), pt(U1, V.wb - 1.6, 0.6)]);
      const kpU = V.tw;   // the kingpin, in the trailer's own frame
      bodies.push([pt(U2, -V.tro, Math.max((V.tro - ht) * tr, deck - 0.2)), pt(U2, -V.tro, V.ht), pt(U2, kpU + V.tfo, V.ht), pt(U2, kpU + V.tfo, deck), pt(U2, -V.tro, deck)]);
      under.push(ohl(U2, U2.O[0] - ht, -1, V.tro - ht, tr));
      const upto = V.tw - V.kp - V.pro; if (upto > ht + 0.1) under.push([pt(U2, ht, V.tc), pt(U2, upto, V.tc)]);
    }
    if (V.kind !== 'artic') under.push(ohl(U1, U1.O[0] - h, -1, V.ro - h, tr));
    return { bodies, under, wheels: P.axles.map(x => [flip(x), z(x)]), wr: V.wr, a: Math.min(...P.axles.map(flip)), b: Math.max(...P.axles.map(flip)), pitch: P.pitch };
  }

  // ---- fix the changes of grade that are too big: each becomes a run of transitions (each change at most the limit), centred on the point,
  // each transition 'trans' m long. Returns { pts, fixed: [chainages], noRoom: [chainages] }
  function transitions(pts, R) {
    const p = clean(pts), out = [p[0]], fixed = [], noRoom = []; if (p.length < 3) return { pts: p, fixed, noRoom };
    const g = i => (p[i + 1].rl - p[i].rl) / (p[i + 1].ch - p[i].ch);
    let lastCh = p[0].ch;
    for (let i = 1; i < p.length - 1; i++) {
      const g1 = g(i - 1), g2 = g(i), dg = (g2 - g1) * 100, lim = dg > 0 ? R.sag : R.summit, L = +R.trans || 2;
      if (lim == null || Math.abs(dg) <= +lim + SLACK) { out.push(p[i]); lastCh = p[i].ch; continue; }
      const k = Math.ceil(Math.abs(dg) / +lim - 1e-9) - 1, T = k * L, a = p[i].ch - T / 2, b = p[i].ch + T / 2;
      if (a < lastCh + 0.05 - 1e-9 || b > p[i + 1].ch - 0.05 + 1e-9) { noRoom.push(p[i].ch); out.push(p[i]); lastCh = p[i].ch; continue; }
      let zc = p[i].rl - g1 * T / 2; out.push({ ch: +a.toFixed(3), rl: +zc.toFixed(3), note: 'transition' + (p[i].note && !/^transition/.test(p[i].note) ? ' (around ' + p[i].note + ')' : '') });
      for (let j = 1; j <= k; j++) { zc += (g1 + (g2 - g1) * j / (k + 1)) * L; out.push({ ch: +(a + j * L).toFixed(3), rl: +zc.toFixed(3), note: j === k ? 'transition' : 'transition' }); }
      fixed.push(p[i].ch); lastCh = b;
    }
    out.push(p[p.length - 1]);
    return { pts: out, fixed, noRoom };
  }

  // ---- everything at once
  function check(pts, R, veh, boundary, step) {
    const G = grades(pts, R, boundary), A = drive(pts, veh, 1, step), B = drive(pts, veh, -1, step);
    const scrapes = [A, B].filter(Boolean).filter(d => d.scrapes);
    return Object.assign(G, { drive: { in: A, out: B }, scrapes, ok: !G.fails.length && !scrapes.length });
  }

  const api = { VEHICLES, RULES, lenOf, norm, ratio, clean, levelFn, grades, drive, at, pose, transitions, check };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Profile = api;
})(typeof window !== 'undefined' ? window : globalThis);
