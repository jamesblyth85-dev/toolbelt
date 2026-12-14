// Scrape's sums: a driveway or ramp long section (chainage from the road, reduced levels) checked for grades, changes of grade and the
// design car's ground clearance. No page. Used by the page (window.Profile) and by the tests in Node (module.exports).
(function (root) {
  'use strict';

  // ---- the design cars: AS/NZS 2890.1 Appendix C ground clearance templates (wheelbase, overhangs, 120 mm under the body, 10 degrees at each end)
  const VEHICLES = {
    B99: { name: 'B99 car (AS/NZS 2890.1)', wb: 3.05, fo: 0.95, ro: 1.20, c: 0.12, af: 10, ar: 10 },
    B85: { name: 'B85 car (AS/NZS 2890.1)', wb: 2.80, fo: 0.92, ro: 1.19, c: 0.12, af: 10, ar: 10 }
  };
  // ---- the rules. Grades and changes of grade in %; null for no check. maxIn / maxOut: steepest grade inside / outside the property boundary;
  // longLen, maxLong: a run steeper than maxLong may be at most longLen m long; first6: steepest grade for the first 6 m inside the boundary;
  // summit / sag: the largest change of grade at a crest / a dip; minSeg: the shortest grade between changes; trans: the transition length used to fix a change
  const RULES = {
    bcc: { name: 'Brisbane City Council: residential driveway', maxIn: 25, maxOut: 16.667, longLen: null, maxLong: null, first6: null, summit: 8.333, sag: 8.333, minSeg: 1, trans: 1, veh: 'B99',
      src: 'Brisbane City Council driveway technical standards: at most 1:4 inside the property boundary and 1:6 outside it; rate of change at most 1:12 over at least 1 m (BSD-2024 and BSD-2025 show the recommended grades).' },
    asDom: { name: 'AS/NZS 2890.1: domestic driveway', maxIn: 25, maxOut: null, longLen: null, maxLong: null, first6: null, summit: 12.5, sag: 15, minSeg: null, trans: 2, veh: 'B85',
      src: 'AS/NZS 2890.1:2004: 1:4 at most; changes of grade at most 1:8 at a crest and 1:6.7 at a dip, with 2 m transitions for larger changes, checked with the ground clearance template. Outside the property, the council\'s rule.' },
    asRes: { name: 'AS/NZS 2890.1: private or residential car park ramp', maxIn: 25, maxOut: null, longLen: 20, maxLong: 20, first6: 5, summit: 12.5, sag: 15, minSeg: null, trans: 2, veh: 'B99',
      src: 'AS/NZS 2890.1:2004 (check against your copy): ramps 1:4 up to 20 m long, 1:5 longer; 1:20 for the first 6 m inside the boundary (relaxed for small car parks); changes of grade 1:8 at a crest, 1:6.7 at a dip.' },
    asPub: { name: 'AS/NZS 2890.1: public car park ramp', maxIn: 20, maxOut: null, longLen: 20, maxLong: 16.667, first6: 5, summit: 12.5, sag: 15, minSeg: null, trans: 2, veh: 'B99',
      src: 'AS/NZS 2890.1:2004 (check against your copy): ramps 1:5 up to 20 m long, 1:6 longer; 1:20 for the first 6 m inside the boundary; changes of grade 1:8 at a crest, 1:6.7 at a dip.' }
  };
  const ratio = g => !g ? 'flat' : '1:' + (Math.abs(100 / g) >= 100 ? Math.round(Math.abs(100 / g)) : +(Math.abs(100 / g)).toFixed(1));
  const near = (a, b) => Math.abs(a - b) < 1e-9;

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
      if (b != null && R.first6 != null && Math.min(c.ch, b + 6) - Math.max(a.ch, b) > 1e-9) lims.push(['the first 6 m inside the boundary', +R.first6]);
      let lim = null, why = ''; for (const [w, v] of lims) if (lim == null || v < lim) { lim = v; why = w; }
      const s = { i, ch0: a.ch, ch1: c.ch, rl0: a.rl, rl1: c.rl, len, g, zone: inside && outside ? 'both' : inside ? 'in' : 'out', lim, why, ok: lim == null || Math.abs(g) <= lim + 1e-6 };
      segs.push(s); if (!s.ok) fails.push({ kind: 'grade', at: s, text: 'Ch ' + a.ch.toFixed(2) + ' to ' + c.ch.toFixed(2) + ': ' + Math.abs(g).toFixed(1) + '% (' + ratio(g) + ') is steeper than ' + lim + '% for ' + why });
    }
    for (let i = 1; i < p.length - 1; i++) {
      const g1 = segs[i - 1].g, g2 = segs[i].g, dg = g2 - g1, kind = dg > 0 ? 'sag' : 'summit', lim = kind === 'sag' ? R.sag : R.summit;
      const v = { i, ch: p[i].ch, rl: p[i].rl, g1, g2, dg, kind, lim: lim == null ? null : +lim, ok: lim == null || Math.abs(dg) <= +lim + 1e-6 };
      verts.push(v); if (!v.ok) fails.push({ kind: 'change', at: v, text: 'Ch ' + v.ch.toFixed(2) + ': a ' + Math.abs(dg).toFixed(1) + '% change of grade at a ' + (kind === 'sag' ? 'dip' : 'crest') + ' (at most ' + (+lim) + '%)' });
    }
    // the shortest grade between two changes of grade (the ends of the profile excepted)
    if (R.minSeg != null) for (let i = 1; i < segs.length - 1; i++) { const s = segs[i]; if (Math.abs(verts[i - 1].dg) > 0.05 && Math.abs(verts[i].dg) > 0.05 && s.len < +R.minSeg - 1e-6) { s.short = true; fails.push({ kind: 'short', at: s, text: 'Ch ' + s.ch0.toFixed(2) + ' to ' + s.ch1.toFixed(2) + ': only ' + s.len.toFixed(2) + ' m between changes of grade (at least ' + (+R.minSeg) + ' m)' }); } }
    // a long run steeper than the long-ramp grade, inside the property
    if (R.longLen != null && R.maxLong != null) { let run = null; const close = () => { if (run && run.len > +R.longLen + 1e-6) fails.push({ kind: 'long', at: run, text: 'Ch ' + run.ch0.toFixed(2) + ' to ' + run.ch1.toFixed(2) + ': ' + run.len.toFixed(1) + ' m steeper than ' + (+R.maxLong) + '% (longer than ' + (+R.longLen) + ' m)' }); run = null; };
      for (const s of segs) { if (s.zone !== 'out' && Math.abs(s.g) > +R.maxLong + 1e-6) { if (!run) run = { ch0: s.ch0, ch1: s.ch1, len: 0 }; run.ch1 = s.ch1; run.len += s.len; s.longRun = true; } else close(); } close(); }
    return { p, segs, verts, fails, boundary: b };
  }

  // ---- the ground clearance check. The car drives the profile with its wheels on it (knife edges, as the template has them): the rear wheel at x, the
  // front wheel where the chord to it is one wheelbase long. Under the body: the clearance c above that chord between the wheels; under the overhangs:
  // lines rising from each wheel's contact at the end angles (approach and departure) to the ends of the car. Measured vertically to the ground.
  // Under the body the margin is the gap (m); under an overhang it is the angle to spare (degrees): the end angle less the steepest line from the
  // wheel's contact to the ground under that overhang. Below zero it scrapes.
  // nose: +1 nose towards higher chainage (driving in forwards from the road), -1 nose towards the road (reversing in, or driving out forwards)
  function drive(pts, veh, nose, step) {
    const p0 = clean(pts); if (p0.length < 2) return null;
    const p = nose < 0 ? p0.map(q => ({ ch: -q.ch, rl: q.rl })).reverse() : p0, z = levelFn(p), d = step || 0.02;
    const wb = +veh.wb, fo = +veh.fo, ro = +veh.ro, c = +veh.c, af = +veh.af, ar = +veh.ar, tf = Math.tan(af * Math.PI / 180), tr = Math.tan(ar * Math.PI / 180);
    const x0 = p[0].ch - fo - wb, x1 = p[p.length - 1].ch + ro, du = 0.02, ex = 0.03, best = { belly: null, front: null, rear: null }, trace = [], DEG = 180 / Math.PI;
    const sample = [];   // the template: [u from the rear wheel, height above the chord, part, distance from its wheel]
    for (let u = -ro; u <= wb + fo + 1e-9; u += du) { if (Math.abs(u) < ex || Math.abs(u - wb) < ex) continue; const part = u < 0 ? 'rear' : u > wb ? 'front' : 'belly'; sample.push([u, part === 'rear' ? -u * tr : part === 'front' ? (u - wb) * tf : c, part, part === 'rear' ? -u : part === 'front' ? u - wb : 0]); }
    for (let xr = x0; xr <= x1 + 1e-9; xr += d) {
      const zr = z(xr); let lo = xr, hi = xr + wb; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (Math.hypot(m - xr, z(m) - zr) < wb) lo = m; else hi = m; }
      const xf = (lo + hi) / 2, zf = z(xf), tx = (xf - xr) / wb, tz = (zf - zr) / wb, nx = -tz, nz = tx;
      const t = { xr, xf, belly: Infinity, front: Infinity, rear: Infinity };
      for (const [u, v, part, dist] of sample) {
        const X = xr + u * tx + v * nx, Z = zr + u * tz + v * nz, clr = Z - z(X);
        const m = part === 'belly' ? clr : (part === 'front' ? af : ar) - Math.atan2(v - clr, dist) * DEG;
        if (m < t[part]) t[part] = m;
        const B = best[part]; if (!B || m < B.m) best[part] = { m, clr, x: X, xr, xf };
      }
      trace.push(t);
    }
    const back = x => nose < 0 ? -x : x;   // chainages back to the profile's own
    const out = {};
    for (const k of ['belly', 'front', 'rear']) { const B = best[k]; out[k] = B ? { margin: B.m, clr: B.clr, ch: back(B.x), rear: back(B.xr), front: back(B.xf), scrapes: B.m < -1e-4 } : null; }
    // the tightest part: any that scrapes, else the least margin for its kind (as a share of the car's own: c, or the end angle)
    const share = k => out[k] ? out[k].margin / (k === 'belly' ? c : k === 'front' ? af : ar) : Infinity;
    const worst = ['belly', 'front', 'rear'].filter(k => out[k]).sort((a, b) => share(a) - share(b))[0];
    return { nose, parts: out, worst, scrapes: ['belly', 'front', 'rear'].some(k => out[k] && out[k].scrapes), trace: trace.map(t => ({ rear: back(t.xr), front: back(t.xf), belly: t.belly, frontM: t.front, rearM: t.rear })) };
  }
  // the car's outline at one position (for drawing): rear wheel at chainage xr on the profile as driven; returns world points [ch, rl]
  function pose(pts, veh, nose, xr) {
    const p0 = clean(pts), p = nose < 0 ? p0.map(q => ({ ch: -q.ch, rl: q.rl })).reverse() : p0, z = levelFn(p), x = nose < 0 ? -xr : xr, zr = z(x), wb = +veh.wb;
    let lo = x, hi = x + wb; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (Math.hypot(m - x, z(m) - zr) < wb) lo = m; else hi = m; }
    const xf = (lo + hi) / 2, zf = z(xf), tx = (xf - x) / wb, tz = (zf - zr) / wb, nx = -tz, nz = tx, tf = Math.tan(+veh.af * Math.PI / 180), tr = Math.tan(+veh.ar * Math.PI / 180);
    const at = (u, v) => { const X = x + u * tx + v * nx, Z = zr + u * tz + v * nz; return [nose < 0 ? -X : X, Z]; };
    const fo = +veh.fo, ro = +veh.ro, c = +veh.c, top = 1.45;
    return { under: [at(-ro, ro * tr), at(0, 0), at(0, c), at(wb, c), at(wb, 0), at(wb + fo, fo * tf)], body: [at(-ro, ro * tr), at(-ro, 0.75), at(-ro * 0.6, top * 0.62), at(0.3, top), at(wb - 0.2, top), at(wb + fo * 0.55, 0.8), at(wb + fo, 0.62), at(wb + fo, fo * tf)], wheels: [at(0, 0), at(wb, 0)], rear: nose < 0 ? -x : x, front: nose < 0 ? -xf : xf };
  }

  // ---- fix the changes of grade that are too big: each becomes a run of transitions (each change at most the limit), centred on the point,
  // each transition 'trans' m long. Returns { pts, fixed: [chainages], noRoom: [chainages] }
  function transitions(pts, R) {
    const p = clean(pts), out = [p[0]], fixed = [], noRoom = []; if (p.length < 3) return { pts: p, fixed, noRoom };
    const g = i => (p[i + 1].rl - p[i].rl) / (p[i + 1].ch - p[i].ch);
    let lastCh = p[0].ch;
    for (let i = 1; i < p.length - 1; i++) {
      const g1 = g(i - 1), g2 = g(i), dg = (g2 - g1) * 100, lim = dg > 0 ? R.sag : R.summit, L = +R.trans || 2;
      if (lim == null || Math.abs(dg) <= +lim + 1e-6) { out.push(p[i]); lastCh = p[i].ch; continue; }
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

  const api = { VEHICLES, RULES, ratio, clean, levelFn, grades, drive, pose, transitions, check };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Profile = api;
})(typeof window !== 'undefined' ? window : globalThis);
