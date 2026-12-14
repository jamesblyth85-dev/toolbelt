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
  const g2 = PR.grades([{ ch: 0, rl: 10 }, { ch: 3, rl: 10 }, { ch: 3.5, rl: 10.04 }, { ch: 6, rl: 10.04 }], R, null); ok(g2.fails.some(f => f.kind === 'short'), 'a 0.5 m grade between changes: under the 1 m BCC asks for');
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
console.log('profile: ' + n + ' checks passed');
