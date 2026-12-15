// Scrape's sums against hand working. node scrape/tests/profile_test.js
const assert = require('assert'), PR = require('../src/profile.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, near = (a, b, t, m) => { assert.ok(Math.abs(a - b) <= t, m + ': ' + a + ' vs ' + b); n++; };
const R = Object.assign({}, PR.RULES.bcc), B99 = PR.VEHICLES.B99, AS = PR.RULES.asDom;

// ---- grades
{ const G = PR.grades([{ ch: 0, rl: 10 }, { ch: 2, rl: 10.4 }, { ch: 8, rl: 11.9 }], R, 3);   // 20% across the boundary at ch 3, then 25%
  ok(G.segs.length === 2 && near2(G.segs[0].g, 20) && G.segs[0].zone === 'out' && G.segs[0].ok === false && /outside/.test(G.segs[0].why), '20% outside the property: over 1:6');
  ok(G.segs[1].zone === 'both' && G.segs[1].lim === 16.667 && !G.segs[1].ok, 'a grade across the boundary takes the stricter limit');
  const G2 = PR.grades([{ ch: 0, rl: 10 }, { ch: 2, rl: 10.4 }, { ch: 8, rl: 11.9 }], R, 1); ok(G2.segs[1].ok && G2.segs[1].zone === 'in' && G2.segs[0].zone === 'both', 'with the boundary at ch 1 the 25% grade is all inside: within');
  const G3 = PR.grades([{ ch: 0, rl: 10 }, { ch: 4, rl: 11 }], R, 0); ok(G3.segs[0].ok && G3.segs[0].zone === 'in', '25% inside: within 1:4');
  const G4 = PR.grades([{ ch: 0, rl: 10 }, { ch: 4, rl: 11.01 }], R, 0); ok(!G4.segs[0].ok, '25.25% inside: over');
}
function near2(a, b) { return Math.abs(a - b) < 1e-9; }
{ const RR = PR.RULES.asRes, G = PR.grades([{ ch: 0, rl: 10 }, { ch: 2, rl: 10.1 }, { ch: 6, rl: 10.5 }, { ch: 30, rl: 15.5 }], RR, 0);
  ok(G.segs[1].lim === 5 && !G.segs[1].ok && /first 6 m/.test(G.segs[1].why), 'car park: 10% within the first 6 m inside the boundary is over 5%');
  ok(G.fails.some(f => f.kind === 'long' && Math.abs(f.at.len - 24) < 1e-9), 'car park: 24 m steeper than 20% is too long a run');
}
{ const G = PR.grades([{ ch: 0, rl: 10 }, { ch: 3, rl: 10 }, { ch: 6, rl: 10.6 }, { ch: 9, rl: 10.6 }], R, null);
  ok(G.verts[0].kind === 'sag' && near2(G.verts[0].dg, 20) && !G.verts[0].ok, 'a dip: +20% change, over 1:12');
  ok(G.verts[1].kind === 'summit' && near2(G.verts[1].dg, -20) && !G.verts[1].ok, 'a crest: -20%');
  const g2 = PR.grades([{ ch: 0, rl: 10 }, { ch: 3, rl: 10 }, { ch: 3.5, rl: 10.04 }, { ch: 6, rl: 10.04 }], Object.assign({}, R, { minSeg: 1 }), null); ok(g2.fails.some(f => f.kind === 'short'), 'a 0.5 m grade between changes: under a 1 m shortest grade');
  const g3 = PR.grades([{ ch: 0, rl: 10 }, { ch: 3, rl: 10 }, { ch: 3.5, rl: 10.04 }, { ch: 6, rl: 10.44 }], R, null); ok(g3.fails.some(f => /16\.0%.*within 0\.5 m.*1 m/.test(f.text)), 'BCC: two 8% changes 0.5 m apart are 16% within 1 m');
}
// ---- the car
{ const D = PR.drive([{ ch: 0, rl: 10 }, { ch: 10, rl: 10 }], B99, 1);
  near(D.parts.belly.margin, 0.12, 1e-9, 'flat: 120 mm under the body'); near(D.parts.front.margin, 10, 1e-6, 'flat: the full 10° at the front'); near(D.parts.rear.margin, 10, 1e-6, 'and the back'); ok(!D.scrapes, 'flat: no scrape');
}
{ // a crest of 12.5% (+6.25% then -6.25%): centred on it, the chord's middle sits below the crest by about (wb/2)(6.25%)
  const D = PR.drive([{ ch: 0, rl: 10 }, { ch: 5, rl: 10.3125 }, { ch: 10, rl: 10 }], B99, 1, 0.005);
  const th = Math.atan(0.0625), half = 3.05 / 2, drop = half * Math.sin(th) / Math.cos(th) * Math.cos(th);   // chord one wheelbase long, symmetric
  near(D.parts.belly.margin, 0.12 - half * Math.tan(th) * Math.cos(th), 0.002, 'crest: 120 mm less the crest above the chord'); near(D.parts.belly.ch, 5, 0.03, 'at the crest'); void drop;
}
{ const D = PR.drive([{ ch: 0, rl: 10 }, { ch: 5, rl: 10 }, { ch: 10, rl: 11.25 }], B99, 1, 0.005);
  near(D.parts.front.margin, 10 - Math.atan(0.25) * 180 / Math.PI, 0.15, 'a bare 25% dip: the front overhang is short by the angle of the grade less 10°'); ok(D.scrapes, 'it scrapes');
  const O = PR.drive([{ ch: 0, rl: 10 }, { ch: 5, rl: 10 }, { ch: 10, rl: 11.25 }], B99, -1, 0.005); ok(O.scrapes && O.parts.rear.margin < 0, 'nose out: the back overhang drags instead');
}
{ const p = [{ ch: 0, rl: 10 }, { ch: 4, rl: 10.2 }, { ch: 8, rl: 10 }], A = PR.drive(p, B99, 1), Bd = PR.drive(p, B99, -1);
  near(A.parts.belly.margin, Bd.parts.belly.margin, 1e-3, 'a symmetric crest: the same both ways'); ok(Math.abs(A.parts.belly.ch - 4) < 0.05 && Math.abs(Bd.parts.belly.ch - 4) < 0.05, 'at the crest both ways');
  const ps = PR.pose(p, B99, 1, 2); const z = PR.levelFn(PR.clean(p)); ok(ps.wheels.every(w => Math.abs(w[1] - z(w[0])) < 1e-6) && Math.abs(Math.hypot(ps.wheels[1][0] - ps.wheels[0][0], ps.wheels[1][1] - ps.wheels[0][1]) - 3.05) < 1e-6, 'the drawn car: both wheels on the profile, one wheelbase apart');
}
// ---- transitions
{ const p = [{ ch: 0, rl: 10 }, { ch: 5, rl: 10 }, { ch: 11, rl: 11.5 }, { ch: 16, rl: 11.5 }], T = PR.transitions(p, R), G = PR.grades(T.pts, R, null);
  ok(T.fixed.length === 2 && !T.noRoom.length && G.verts.every(v => v.ok), 'a 25% ramp: transitions so no change is over 1:12');
  ok(T.pts.filter(q => q.ch > 0 && q.ch < 5).length === 2 && Math.abs(T.pts[1].ch - 3.5) < 1e-9 && Math.abs(T.pts[4].ch - 6.5) < 1e-9, 'three 1 m transitions centred on each change');
  const z0 = PR.levelFn(PR.clean(p)); ok(Math.abs(T.pts[1].rl - z0(3.5)) < 0.001 && Math.abs(T.pts[4].rl - z0(6.5)) < 0.001, 'they leave and rejoin the old grades');
  ok(PR.check(T.pts, R, B99, 4).ok, 'and the B99 car clears it');
  const Tn = PR.transitions([{ ch: 0, rl: 10 }, { ch: 1, rl: 10 }, { ch: 3, rl: 10.5 }], R); ok(Tn.noRoom.length === 1, 'no room for transitions: said so');
}

// ---- trucks: a tandem (equalising bogie) and a semi-trailer, by hand
const V = PR.VEHICLES, ramp = [{ ch: -30, rl: -3 }, { ch: 0, rl: 0 }, { ch: 30, rl: 0 }];
{ const A = PR.at(ramp, V.HRV, 1, -3);   // the tandem on the 10% ramp, the front axle on the flat: the crest between them
  const xf = -3 + Math.sqrt(6.6 * 6.6 - 0.09), tx = (xf + 3) / 6.6, tz = 0.3 / 6.6;
  near(A.axles[2], xf, 1e-6, 'HRV: the front axle one wheelbase from the tandem\'s centre (on its mean level)');
  near(A.belly.margin, -0.3 + 3 * tz / tx + 0.25 / tx, 5e-4, 'HRV: under the body at the crest, by hand'); near(A.belly.ch, 0, 1e-9, 'at the crest');
}
{ const up = [{ ch: -40, rl: 0 }, { ch: 0, rl: 0 }, { ch: 40, rl: 4 }], A = PR.at(up, V.AV, 1, 1.0);   // the prime mover on a 10% rise, the trailer on the flat
  const K = [1 + 0.5 / Math.sqrt(1.01), 0.1 + 0.05 / Math.sqrt(1.01)], xt = K[0] - Math.sqrt(9.5 * 9.5 - K[1] * K[1]);
  near(A.units[1].K[0], K[0], 1e-6, 'AV: the kingpin on the prime mover\'s chord'); near(A.units[1].O[0], xt, 1e-6, 'AV: the trailer\'s axle group 9.5 m from the kingpin');
  near(A.pitch, (Math.atan2(K[1], K[0] - xt) - Math.atan(0.1)) * 180 / Math.PI, 1e-4, 'AV: fifth wheel pitch at the dip, by hand (' + A.pitch.toFixed(2) + '°)');
  const D = PR.drive(up, V.AV, 1); ok(D.pitch && D.pitch.min < -4.9 && D.pitch.min > -5.71 && D.pitch.max < 0.01, 'AV: the trailer pitches nose down on the prime mover through the dip, most of the 5.7° (' + D.pitch.min.toFixed(2) + '°)');
}
{ const flat = [{ ch: 0, rl: 10 }, { ch: 40, rl: 10 }], slope = [{ ch: 0, rl: 10 }, { ch: 40, rl: 14 }];
  for (const k of ['RCV', 'AV']) for (const pr of [flat, slope]) { const D = PR.drive(pr, V[k], 1);
    near(D.parts.belly.margin, V[k].c / Math.cos(Math.atan((pr[1].rl - pr[0].rl) / 40)), 1e-6, k + ': on a plane the full clearance (vertically)');
    near(D.parts.rear.margin, V[k].ar, 1e-6, k + ': and the full departure angle'); if (k === 'AV') { near(D.parts.tbelly.margin, V.AV.tc / Math.cos(Math.atan((pr[1].rl - pr[0].rl) / 40)), 1e-6, 'AV: under the trailer too'); near(D.pitch.max, 0, 1e-6, 'AV: no pitch on a plane'); } }
}
{ // the vertex-only search: the same answers with the ground cut into 5 cm pieces
  const pr = [{ ch: 0, rl: 10 }, { ch: 4, rl: 10.1 }, { ch: 9, rl: 11.3 }, { ch: 13, rl: 11.5 }, { ch: 17, rl: 11.2 }, { ch: 28, rl: 11.3 }], f = PR.levelFn(pr), fine = [];
  for (let x = 0; x <= 28 + 1e-9; x += 0.05) fine.push({ ch: +x.toFixed(2), rl: f(x) });
  for (const k of ['B99', 'HRV', 'RCV', 'AV']) for (const nose of [1, -1]) { const A = PR.drive(pr, V[k], nose, 0.01), B = PR.drive(fine, V[k], nose, 0.01);
    for (const part of Object.keys(A.parts)) { const a = A.parts[part], b = B.parts[part], lbl = k + (nose > 0 ? ' in' : ' out') + ': ' + part + ' the same on a finely cut ground';
      if (a.margin < (part.includes('belly') ? -0.05 : -2) && b.margin < (part.includes('belly') ? -0.05 : -2)) ok(a.scrapes && b.scrapes, lbl + ' (both well into a scrape)');   // deep in a scrape the number means little
      else near(a.margin, b.margin, part.includes('belly') ? 2e-4 : 0.02, lbl); } }
}
{ // a tandem straddling a dip: its overhang's line starts at the trailing axle's own contact, not under the ground
  const deZ = c => c <= 5 ? 10 + 0.025 * c : c <= 15 ? 10.125 + 0.15 * (c - 5) : 11.625 + 0.02 * (c - 15), pr = [0, 5, 15, 20].map(c => ({ ch: c, rl: deZ(c) }));
  const D = PR.drive(pr, V.RCV, 1), rel = (Math.atan(0.15) - Math.atan(0.025)) * 180 / Math.PI;
  ok(!D.parts.rear.scrapes && D.parts.rear.margin > 15 - rel - 0.5 && D.parts.rear.margin < 15 - rel + 1.5, 'RCV over a 12.5% dip: about 15° less the dip\'s ' + rel.toFixed(1) + '° to spare under the back (' + D.parts.rear.margin.toFixed(2) + '°)');
}
{ const crest = [{ ch: 0, rl: 10 }, { ch: 15, rl: 11.5 }, { ch: 30, rl: 10 }];   // a 20% crest
  ok(PR.drive(crest, V.AV, 1).parts.tbelly.scrapes && PR.drive(crest, V.HRV, 1).parts.belly.scrapes, 'a 20% crest: the trailer and the HRV ground out');
}
// ---- changes of grade over a length of travel
{ const R = PR.RULES.as2Rigid, g = (pts) => PR.grades(pts, R, null);
  const seven = [{ ch: 0, rl: 0 }, { ch: 10, rl: 0 }, { ch: 17, rl: 0.4375 }, { ch: 30, rl: 2.0625 }];   // 0, 6.25% for 7 m, 12.5%
  ok(!g(seven).fails.length, 'AS 2890.2 rigid: 0 to 12.5% through a 7 m transition at 6.25% passes');
  const six = [{ ch: 0, rl: 0 }, { ch: 10, rl: 0 }, { ch: 16, rl: 0.375 }, { ch: 30, rl: 2.125 }];
  const F = g(six).fails; ok(F.length === 1 && /within 6 m/.test(F[0].text) && /12\.5%/.test(F[0].text), 'a 6 m transition: 12.5% within 7 m fails (' + (F[0] || {}).text + ')');
  const S = PR.RULES.bccSvc, svc = [{ ch: 0, rl: 0 }, { ch: 6, rl: 0 }, { ch: 16.3, rl: 0.515 }, { ch: 30, rl: 1.885 }];   // 0, 5% for 10.3 m, 10%
  ok(!PR.grades(svc, S, 0).fails.length, 'BCC service vehicles: 0 to 10% through a 10.3 m transition at 5% passes');
  const T = PR.transitions([{ ch: 0, rl: 0 }, { ch: 12, rl: 0 }, { ch: 40, rl: 2.8 }], S); ok(T.fixed.length === 1 && !PR.grades(T.pts, S, 0).fails.length, 'and its transitions fix a bare 0 to 10% change');
  const B = PR.RULES.bcc, curve = []; for (let x = 0; x <= 7 + 1e-9; x += 0.25) curve.push({ ch: x, rl: x < 3 ? 0 : 0.25 * (x - 3) * (x - 3) / 8 }); curve.push({ ch: 10, rl: 0.5 + 3 * 0.25 });
  ok(!PR.grades(curve, B, null).fails.length, 'BCC residential: 0 to 25% over a 4 m vertical curve cut into 0.25 m facets passes');
  const sharp = curve.map(q => ({ ch: q.ch, rl: q.ch < 3 ? 0 : q.ch <= 5 ? 0.25 * (q.ch - 3) * (q.ch - 3) / 4 : 0.25 + 0.25 * (q.ch - 5) })); ok(PR.grades(sharp, B, null).fails.some(f => /within 0\.75 m/.test(f.text)), 'over 2 m it is 9.4% within 0.75 m: fails');
}
console.log('profile: ' + n + ' checks passed');
