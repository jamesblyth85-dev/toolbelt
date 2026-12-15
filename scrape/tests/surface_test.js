// Scrape's surfaces against known answers: a sloping plane and a crowned road as LandXML, DXF (3D faces, polyface and polygon meshes), points
// and DWG (LibreDWG's own test drawing), cut along a line. node scrape/tests/surface_test.js
const assert = require('assert'), fs = require('fs'), path = require('path'), S = require('../src/surface.js');
process.on('exit', c => { if (!c) console.log('surface: ' + n + ' checks passed'); });
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, near = (a, b, t, m) => { assert.ok(Math.abs(a - b) <= t, m + ': ' + a + ' vs ' + b); n++; };
const E0 = 502000, N0 = 6960000, f = (e, nn) => 10 + 0.05 * (e - E0) + 0.02 * (nn - N0) + 0.3 * Math.max(0, 1 - Math.abs(nn - N0 - 15) / 4);   // a plane with a 0.3 m hump along N = 15
const grid = (step, w, h) => { const P = []; for (let j = 0; j <= h / step; j++) for (let i = 0; i <= w / step; i++) P.push([E0 + i * step, N0 + j * step]); return P; };
const G = grid(1, 30, 30), cols = 31, quads = []; for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i++) quads.push([j * cols + i, j * cols + i + 1, (j + 1) * cols + i + 1, (j + 1) * cols + i]);
const A = [E0 + 2.5, N0 + 2.2], B = [E0 + 27.3, N0 + 28.9], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
const along = ch => [A[0] + (B[0] - A[0]) * ch / L, A[1] + (B[1] - A[1]) * ch / L];
// the grid's own triangles carry the hump's ridge on grid lines (N = 11, 15, 19), so a cut matches f exactly
const checkCut = (Sf, label, tol) => {
  const C = S.cut(Sf, A, B); ok(C.pts.length > 20 && !C.gaps.length && Math.abs(C.on[0][0]) < 1e-6 && Math.abs(C.on[0][1] - L) < 1e-6, label + ': the cut covers the whole line (' + C.pts.length + ' points)');
  let worst = 0; for (const q of C.pts) { const [e, nn] = along(q.ch); worst = Math.max(worst, Math.abs(q.rl - f(e, nn))); }
  near(worst, 0, tol, label + ': the levels on the surface'); return C;
};
{ // LandXML: P is northing easting elevation
  const P = G.map(([e, nn], k) => '<P id="' + (k + 1) + '">' + nn.toFixed(3) + ' ' + e.toFixed(3) + ' ' + f(e, nn).toFixed(4) + '</P>').join('\n');
  const F = quads.map(q => '<F>' + (q[0] + 1) + ' ' + (q[1] + 1) + ' ' + (q[2] + 1) + '</F>\n<F>' + (q[0] + 1) + ' ' + (q[2] + 1) + ' ' + (q[3] + 1) + '</F>').join('\n');
  const xml = '<?xml version="1.0"?><LandXML><Surfaces><Surface name="EX GROUND"><Definition surfType="TIN"><Pnts>' + P + '</Pnts><Faces>' + F + '<F i="1">1 2 3</F></Faces></Definition></Surface></Surfaces></LandXML>';
  S.read('ex.xml', xml).then(r => {
    const Sf = r.surfaces[0]; ok(Sf.name === 'EX GROUND' && Sf.n === 1800 && Sf.voids === 1 && S.looksMGA(Sf), 'LandXML: the surface, its 1800 faces (the void left out), on MGA');
    near(Sf.ext[0], E0, 1e-6, 'LandXML: P read as northing then easting'); checkCut(Sf, 'LandXML', 1e-4);
    const simp = S.simplify(S.cut(Sf, A, B).pts, 0.005); ok(simp.length < 12 && simp.length >= 5, 'simplified to the breaks in grade (' + simp.length + ' points)');
  }).catch(e => { console.error(e); process.exit(1); });
}
{ // DXF: 3D faces (quads), a polyface mesh and a polygon mesh of the same surface
  const pr = (c, v) => c + '\n' + v + '\n', ent = s => pr(0, 'SECTION') + pr(2, 'ENTITIES') + s + pr(0, 'ENDSEC') + pr(0, 'EOF');
  const faces = quads.map(q => { let s = pr(0, '3DFACE') + pr(8, 'SURF'); q.forEach((k, m) => { const [e, nn] = G[k]; s += pr(10 + m, e) + pr(20 + m, nn) + pr(30 + m, f(e, nn)); }); return s; }).join('');
  let pf = pr(0, 'POLYLINE') + pr(8, 'SURF') + pr(66, 1) + pr(70, 64) + pr(71, G.length) + pr(72, quads.length);
  for (const [e, nn] of G) pf += pr(0, 'VERTEX') + pr(8, 'SURF') + pr(10, e) + pr(20, nn) + pr(30, f(e, nn)) + pr(70, 192);
  for (const q of quads) pf += pr(0, 'VERTEX') + pr(8, 'SURF') + pr(10, 0) + pr(20, 0) + pr(30, 0) + pr(70, 128) + pr(71, q[0] + 1) + pr(72, q[1] + 1) + pr(73, -(q[2] + 1)) + pr(74, q[3] + 1);
  pf += pr(0, 'SEQEND');
  let pm = pr(0, 'POLYLINE') + pr(8, 'SURF') + pr(66, 1) + pr(70, 16) + pr(71, 31) + pr(72, 31); for (const [e, nn] of G) pm += pr(0, 'VERTEX') + pr(10, e) + pr(20, nn) + pr(30, f(e, nn)) + pr(70, 64); pm += pr(0, 'SEQEND');
  Promise.all([S.read('faces.dxf', ent(faces)), S.read('pface.dxf', ent(pf)), S.read('mesh.dxf', ent(pm))]).then(([a, b, c]) => {
    ok(/900 3D faces/.test(a.note) && a.surfaces[0].n === 1800, '3D faces: 900 quads as 1800 triangles'); checkCut(a.surfaces[0], 'DXF 3D faces', 1e-6);
    ok(/1 polyface mesh\b/.test(b.note) && b.surfaces[0].n === 1800, 'polyface mesh: 900 faces as 1800 triangles (a hidden edge\'s minus sign ignored)'); checkCut(b.surfaces[0], 'DXF polyface mesh', 1e-6);
    ok(/1 polygon mesh/.test(c.note), 'polygon mesh read'); checkCut(c.surfaces[0], 'DXF polygon mesh', 1e-6);
    return S.read('empty.dxf', ent(pr(0, 'LINE') + pr(10, 0) + pr(20, 0) + pr(30, 0) + pr(11, 1) + pr(21, 1) + pr(31, 0))).then(() => ok(false, 'no faces: should fail'), e => ok(/no 3D faces/.test(e.message), 'no faces: said so'));
  }).catch(e => { console.error(e); process.exit(1); });
}
{ // points: P,E,N,Z,code and N E Z, triangulated
  const pts = G.map(([e, nn], k) => (k + 1) + ',' + e.toFixed(3) + ',' + nn.toFixed(3) + ',' + f(e, nn).toFixed(4) + ',NS').join('\n'), nez = G.map(([e, nn]) => nn + ' ' + e + ' ' + f(e, nn)).join('\n');
  Promise.all([S.read('pts.csv', 'P,E,N,Z,D\n' + pts), S.read('nez.txt', nez)]).then(([a, b]) => {
    ok(/961 points \(point, x y z\)/.test(a.note) && /northing easting/.test(b.note), 'points: the point numbers and N E Z order found (' + a.note + ' | ' + b.note + ')');
    for (const [r, lab] of [[a, 'points P E N Z'], [b, 'points N E Z']]) { const C = S.cut(r.surfaces[0], A, B); ok(!C.gaps.length && C.pts.length > 20, lab + ': cut whole'); let worst = 0; for (const q of C.pts) { const [e, nn] = along(q.ch); worst = Math.max(worst, Math.abs(q.rl - f(e, nn))); } ok(worst < 0.16, lab + ': on the plane, the hump to within the triangulation (' + worst.toFixed(3) + ' m)'); }
  }).catch(e => { console.error(e); process.exit(1); });
}
{ // a hole: the line crosses a gap in the surface
  const keep = quads.filter((q, k) => { const [e, nn] = G[q[0]]; return !(e - E0 >= 12 && e - E0 < 16 && nn - N0 >= 12 && nn - N0 < 16); }), tri = []; keep.forEach(q => tri.push(q[0], q[1], q[2], q[0], q[2], q[3]));
  const Sf = S.make('holey', G.map(p => p[0]), G.map(p => p[1]), G.map(([e, nn]) => f(e, nn)), tri, 'test'), C = S.cut(Sf, A, B);
  ok(C.gaps.length === 1 && C.gaps[0][1] - C.gaps[0][0] > 3, 'a hole in the surface: one gap (' + C.gaps.map(g => g.map(v => v.toFixed(2)).join('-')).join(', ') + ')');
}
{ // DWG: LibreDWG's entities-3d.dwg has one 3D face, (0,7,1) (4,8,2) (3,9,3) (2,8,4)
  (async () => {
    const mod = (await import(path.join(__dirname, '..', '..', 'shared', 'vendor', 'libredwg', 'libredwg-web.js'))).default;
    const wasm = require('zlib').gunzipSync(fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'vendor', 'libredwg', 'libredwg-web.wasm.gz')));
    const M = await mod({ wasmBinary: wasm, print: () => {}, printErr: () => {} }), r = await S.read('entities-3d.dwg', new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'libredwg-entities-3d.dwg'))), { dwg: M });
    const Sf = r.surfaces[0]; ok(/1 3D face\b/.test(r.note) && Sf.n === 2, 'DWG: read through LibreDWG, its one 3D face as two triangles');
    ok([0, 4, 3, 2].every(v => Array.from(Sf.x).includes(v)) && Array.from(Sf.z).includes(4), 'DWG: the face\'s corners');
    const C = S.cut(Sf, [0, 7.5], [4, 8.5]); ok(C.pts.length >= 2, 'DWG: cut through');
  })().catch(e => { console.error(e); process.exit(1); });
}
{ // a Civil 3D surface chosen from a DWG (opt.c3d): its own points and triangles; none in the drawing: on to its 3D faces; nothing chosen: said so.
  // And the engine itself (shared/vendor/dwgkit): LibreDWG's entities-3d.dwg has no Civil 3D surface, and one 3D face
  (async () => {
    const V = [], T = []; G.forEach(([e, nn]) => V.push(e, nn, f(e, nn))); quads.forEach(q => T.push(q[0], q[1], q[2], q[0], q[2], q[3]));
    const mesh = { vertices: Float64Array.from(V), triangles: Uint32Array.from(T) }, dwg = new Uint8Array([65, 67, 49, 48, 51, 50]);
    const r = await S.read('site.dwg', dwg, { c3d: async b => (ok(b === dwg, 'Civil 3D: the drawing\'s bytes are handed to the chooser'), [{ name: 'tin Design', mesh }]) });
    ok(r.surfaces.length === 1 && r.surfaces[0].name === 'tin Design' && r.surfaces[0].n === 1800 && r.surfaces[0].from === 'Civil 3D surface' && /Civil 3D/.test(r.note), 'Civil 3D: the surface chosen, under its own name, with its 1800 triangles');
    checkCut(r.surfaces[0], 'Civil 3D surface', 1e-6);
    await S.read('site.dwg', dwg, { c3d: async () => 'cancel' }).then(() => ok(false, 'nothing chosen: should fail'), e => ok(/no surface was chosen/.test(e.message), 'Civil 3D: nothing chosen, said so'));
    const mod = (await import(path.join(__dirname, '..', '..', 'shared', 'vendor', 'libredwg', 'libredwg-web.js'))).default, vend = path.join(__dirname, '..', '..', 'shared', 'vendor');
    const M = await mod({ wasmBinary: require('zlib').gunzipSync(fs.readFileSync(path.join(vend, 'libredwg', 'libredwg-web.wasm.gz'))), print: () => {}, printErr: () => {} });
    const fx = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'libredwg-entities-3d.dwg')));
    const r2 = await S.read('entities-3d.dwg', fx, { dwg: M, c3d: async () => null }); ok(r2.surfaces[0].n === 2 && r2.surfaces[0].from === 'DWG', 'no Civil 3D surface in the drawing: its 3D faces are read');
    const g = {}; new Function('window', 'globalThis', fs.readFileSync(path.join(vend, 'dwgkit', 'dwgkit.js'), 'utf8') + '\n;window.DwgKit = typeof DwgKit !== "undefined" ? DwgKit : window.DwgKit;')(g, g);
    const kit = await g.DwgKit.load(fs.readFileSync(path.join(vend, 'dwgkit', 'cadwasm.wasm.gz'))), found = kit.surfaces(fx);
    ok(found.surfaces.length === 0 && found.faces3d === 1, 'the Civil 3D reader in shared/vendor/dwgkit: no Civil 3D surface in LibreDWG\'s test drawing, and its one 3D face counted');
  })().catch(e => { console.error(e); process.exit(1); });
}
