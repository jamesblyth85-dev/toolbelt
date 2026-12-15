// Scrape's surfaces: an existing and a design surface (TIN) read from LandXML, DXF or DWG (3D faces and polyface meshes, or a Civil 3D
// surface in a DWG) or a points file
// (triangulated), and cut along the driveway line into a long section. No page. Used by the page (window.Surface) and by the tests in Node.
(function (root) {
  'use strict';
  const Delaunator = root.Delaunator || (typeof require === 'function' ? (() => { try { return require('../../shared/vendor/delaunator.min.js'); } catch (e) { return null; } })() : null);

  // ---- a surface: vertices x (easting), y (northing), z and triangles (three vertex indices each), with each triangle's plan box for the cut
  function make(name, x, y, z, tri, from) {
    const X = Float64Array.from(x), Y = Float64Array.from(y), Z = Float64Array.from(z), T = Uint32Array.from(tri), n = T.length / 3, box = new Float64Array(n * 4);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, flat = 0;
    for (let i = 0; i < n; i++) {
      const a = T[3 * i], b = T[3 * i + 1], c = T[3 * i + 2];
      box[4 * i] = Math.min(X[a], X[b], X[c]); box[4 * i + 1] = Math.min(Y[a], Y[b], Y[c]); box[4 * i + 2] = Math.max(X[a], X[b], X[c]); box[4 * i + 3] = Math.max(Y[a], Y[b], Y[c]);
      if (Math.abs((X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a])) < 1e-10) flat++;
    }
    for (let i = 0; i < X.length; i++) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; if (Z[i] < z0) z0 = Z[i]; if (Z[i] > z1) z1 = Z[i]; }
    return { name, from, x: X, y: Y, z: Z, tri: T, box, n, ext: [x0, y0, x1, y1], zr: [z0, z1], vertical: flat };
  }
  // easting / northing in the ranges of an MGA (or other Australian UTM) grid: the line on the map can be cut through it
  const looksMGA = S => S.ext[0] > 1e5 && S.ext[2] < 9e5 && S.ext[1] > 5.5e6 && S.ext[3] < 9.5e6;

  // ---- LandXML (Civil 3D, 12d, …): every <Surface> with its <Pnts> (P: northing easting elevation) and <Faces> (F: three point ids; i="1" a void)
  function parseLandXML(text) {
    const out = [], reS = /<Surface\b([^>]*)>([\s\S]*?)<\/Surface>/g; let m;
    while ((m = reS.exec(text))) {
      const name = (/\bname="([^"]*)"/.exec(m[1]) || [])[1] || 'Surface ' + (out.length + 1), body = m[2], id = new Map(), x = [], y = [], z = [], tri = [];
      const reP = /<P\b([^>]*)>([^<]*)<\/P>/g; let p;
      while ((p = reP.exec(body))) { const k = (/\bid="([^"]*)"/.exec(p[1]) || [])[1], v = p[2].trim().split(/[\s,]+/).map(Number); if (k == null || v.length < 3 || !v.every(isFinite)) continue; id.set(k, x.length); y.push(v[0]); x.push(v[1]); z.push(v[2]); }
      const reF = /<F\b([^>]*)>([^<]*)<\/F>/g; let f, voids = 0;
      while ((f = reF.exec(body))) { if (/\bi="1"/.test(f[1])) { voids++; continue; } const v = f[2].trim().split(/\s+/), a = id.get(v[0]), b = id.get(v[1]), c = id.get(v[2]); if (a != null && b != null && c != null) tri.push(a, b, c); }
      if (tri.length) { const S = make(name, x, y, z, tri, 'LandXML'); S.voids = voids; out.push(S); }
    }
    if (!out.length) throw new Error(/<LandXML/i.test(text) ? 'the LandXML file has no surface with faces in it (export the surface\'s TIN, with its faces)' : 'that is not a LandXML file');
    return out;
  }

  // ---- DXF (ASCII): 3DFACE, polyface meshes (POLYLINE 70 & 64) and polygon meshes (POLYLINE 70 & 16), in model space and in the blocks they
  // are inserted from is not read: explode the surface to 3D faces in model space first
  function parseDXF(text) {
    const L = text.split(/\r?\n/), x = [], y = [], z = [], tri = [], seen = { face: 0, pface: 0, mesh: 0, skipped: 0 }; let i = 0, sec = '';
    const pair = () => { if (i + 1 >= L.length) return null; const c = L[i].trim(), v = L[i + 1]; i += 2; return [c, v]; };
    const add = (P) => { const k = x.length; x.push(P[0]); y.push(P[1]); z.push(P[2]); return k; };
    let pend = null;   // [code, value] read ahead
    const next = () => { if (pend) { const p = pend; pend = null; return p; } return pair(); };
    // read an entity's group codes up to the next 0
    const ent = () => { const g = {}; for (let p; (p = next());) { if (p[0] === '0') { pend = p; break; } (g[p[0]] = g[p[0]] || []).push(p[1]); } return g; };
    const num = (g, c, k) => g[c] && g[c][k || 0] != null ? +g[c][k || 0] : 0;
    for (let p; (p = next());) {
      if (p[0] !== '0') continue; const t = p[1].trim();
      if (t === 'SECTION') { const q = next(); sec = q && q[0] === '2' ? q[1].trim() : ''; continue; }
      if (t === 'ENDSEC') { sec = ''; continue; }
      if (sec !== 'ENTITIES') continue;
      if (t === '3DFACE') {
        const g = ent(), P = [0, 1, 2, 3].map(k => [num(g, '1' + k), num(g, '2' + k), num(g, '3' + k)]); if (!P.every(q => q.every(isFinite))) continue;
        const a = add(P[0]), b = add(P[1]), c = add(P[2]); tri.push(a, b, c); seen.face++;
        if (Math.hypot(P[3][0] - P[2][0], P[3][1] - P[2][1], P[3][2] - P[2][2]) > 1e-9) { const d = add(P[3]); tri.push(a, c, d); }
      } else if (t === 'POLYLINE') {
        const g = ent(), fl = num(g, '70'), M = num(g, '71'), N = num(g, '72'), V = [], F = [];
        for (let q; (q = next());) {
          if (q[0] !== '0') continue; const tt = q[1].trim();
          if (tt === 'VERTEX') { const h = ent(), vf = num(h, '70'); if ((fl & 64) && (vf & 128) && !(vf & 64)) F.push([num(h, '71'), num(h, '72'), num(h, '73'), num(h, '74')]); else V.push([num(h, '10'), num(h, '20'), num(h, '30')]); continue; }
          if (tt === 'SEQEND') { ent(); break; }
          pend = q; break;
        }
        if (fl & 64) { const base = x.length; V.forEach(add); for (const f of F) { const k = f.map(v => Math.abs(v)).filter(v => v > 0).map(v => base + v - 1); if (k.length >= 3) tri.push(k[0], k[1], k[2]); if (k.length === 4) tri.push(k[0], k[2], k[3]); } seen.pface++; }
        else if ((fl & 16) && M > 1 && N > 1 && V.length >= M * N) { const base = x.length; V.forEach(add); for (let r = 0; r < M - 1; r++) for (let c = 0; c < N - 1; c++) { const a = base + r * N + c; tri.push(a, a + N, a + N + 1, a, a + N + 1, a + 1); } seen.mesh++; }
      } else if (['INSERT', 'MESH', '3DSOLID', 'BODY'].includes(t)) seen.skipped++;
    }
    if (!tri.length) throw new Error('no 3D faces or polyface meshes in the drawing\'s model space' + (seen.skipped ? ' (it has blocks or solids: explode the surface to 3D faces first)' : '') + '. A Civil 3D surface is read from its DWG (not from a DXF): open the DWG, or export the surface to LandXML');
    return { x, y, z, tri, seen };
  }

  // ---- points (x y z, with a point number or code if they come with one): triangulated, the long thin triangles around the outside dropped
  function parsePoints(text) {
    const rows = []; for (const line of String(text).split(/\r?\n/)) { const c = line.trim().split(/[\s,;\t]+/); if (c.length < 3) continue; const v = c.map(Number); const nums = v.filter((q, k) => isFinite(q) && c[k] !== ''); if (nums.length < 3) continue; rows.push(v); }
    if (rows.length < 3) throw new Error('fewer than three points with x, y and z');
    // P E N Z (a point number first, if the first column counts up in whole numbers and there are four or more columns)
    let k0 = 0; const first = rows.map(r => r[0]); if (rows[0].filter(isFinite).length >= 4 && first.every(v => Number.isInteger(v)) && new Set(first).size === first.length) k0 = 1;
    let xs = rows.map(r => r[k0]), ys = rows.map(r => r[k0 + 1]); const zs = rows.map(r => r[k0 + 2]), ok = xs.map((v, i) => isFinite(v) && isFinite(ys[i]) && isFinite(zs[i]));
    let order = 'x y z';
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    if (mean(xs) > 5.5e6 && mean(ys) < 1e6) { const t = xs; xs = ys; ys = t; order = 'northing easting z'; }   // N E Z
    const X = [], Y = [], Z = []; ok.forEach((g, i) => { if (g) { X.push(xs[i]); Y.push(ys[i]); Z.push(zs[i]); } });
    return { x: X, y: Y, z: Z, order: (k0 ? 'point, ' : '') + order };
  }
  function triangulate(x, y) {
    if (!Delaunator) throw new Error('the triangulation code is missing');
    const pts = new Float64Array(x.length * 2); for (let i = 0; i < x.length; i++) { pts[2 * i] = x[i]; pts[2 * i + 1] = y[i]; }
    const D = new Delaunator(pts), T = D.triangles, n = T.length / 3, len = [];
    const e = (a, b) => Math.hypot(x[a] - x[b], y[a] - y[b]);
    for (let i = 0; i < n; i++) len.push(Math.max(e(T[3 * i], T[3 * i + 1]), e(T[3 * i + 1], T[3 * i + 2]), e(T[3 * i + 2], T[3 * i])));
    const sorted = len.slice().sort((a, b) => a - b), cap = Math.max(sorted[Math.floor(n * 0.5)] * 5, 1e-6), tri = [];
    for (let i = 0; i < n; i++) if (len[i] <= cap) tri.push(T[3 * i], T[3 * i + 1], T[3 * i + 2]);
    return { tri, dropped: n - tri.length / 3, cap };
  }

  // ---- DWG: converted to DXF by LibreDWG (GPL v3), fetched from the toolbelt's shared folder the first time a DWG is opened
  let dwgMod = null;
  async function dwgModule(base) {
    if (dwgMod) return dwgMod;
    const b = base || '../shared/vendor/libredwg/';
    const get = (f, how) => fetch(b + f).then(r => { if (!r.ok) throw new Error(String(r.status)); return r[how](); });
    let js, wz;
    try { [js, wz] = await Promise.all([get('libredwg-web.js', 'text'), get('libredwg-web.wasm.gz', 'arrayBuffer')]); }
    catch (e) { throw new Error('the DWG reader could not be loaded (it comes from the toolbelt\'s shared folder, so open Scrape from its web address; or save the drawing as a DXF)'); }
    const wasm = new Uint8Array(await new Response(new Blob([wz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
    try { dwgMod = await (await import(url)).default({ wasmBinary: wasm, locateFile: f => f, print: () => {}, printErr: () => {} }); } finally { URL.revokeObjectURL(url); }
    return dwgMod;
  }
  async function dwgToDxf(bytes, mod) {
    const M = mod || await dwgModule(), n = 'in' + Date.now() + '.dwg', o = n.replace('.dwg', '.dxf');
    M.FS.writeFile(n, bytes);
    try { const r = M.dwg_write_dxf(n, o); let d = null; try { d = M.FS.readFile(o); } catch (e) { d = null; } if (!d || !d.length) throw new Error('that DWG could not be read (LibreDWG error ' + r + '): save it as a DXF from CAD instead'); return new TextDecoder('utf-8').decode(d); }
    finally { try { M.FS.unlink(n); } catch (e) { /* gone */ } try { M.FS.unlink(o); } catch (e) { /* gone */ } }
  }

  // ---- a Civil 3D surface read out of a DWG (opt.c3d of read): its own points (x, y, z in turn) and triangles
  function fromMesh(name, mesh) {
    const V = mesh.vertices, n = V.length / 3, x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
    for (let i = 0; i < n; i++) { x[i] = V[3 * i]; y[i] = V[3 * i + 1]; z[i] = V[3 * i + 2]; }
    return make(name, x, y, z, mesh.triangles, 'Civil 3D surface');
  }

  // ---- read a file (name and contents) into surfaces: LandXML, DXF, DWG or points
  // opt.c3d(bytes): asked first of a DWG. A drawing from Civil 3D keeps its surfaces as Civil 3D objects, not 3D faces: it answers with the
  // ones chosen from the drawing ([{ name, mesh }]), 'cancel', or nothing when the drawing has none (its 3D faces are read then)
  async function read(name, data, opt) {
    const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1], low = (ext || '').toLowerCase(), base = String(name).replace(/\.[^.]+$/, '');
    const text = () => typeof data === 'string' ? data : new TextDecoder('utf-8').decode(data);
    if (low === 'xml' || low === 'landxml') return { surfaces: parseLandXML(text()), note: '' };
    if (low === 'dwg' && opt && opt.c3d) {
      const got = await opt.c3d(data instanceof Uint8Array ? data : new Uint8Array(data));
      if (got === 'cancel') throw new Error('no surface was chosen from it');
      if (Array.isArray(got) && got.length) return { surfaces: got.map(g => fromMesh(g.name, g.mesh)), note: 'a Civil 3D surface, read from the drawing' };
    }
    if (low === 'dxf' || low === 'dwg') {
      const t = low === 'dwg' ? await dwgToDxf(data instanceof Uint8Array ? data : new Uint8Array(data), opt && opt.dwg) : text();
      if (low === 'dxf' && /^AutoCAD Binary DXF/.test(t)) throw new Error('that is a binary DXF: save it as an ASCII DXF');
      const D = parseDXF(t), S = make(base, D.x, D.y, D.z, D.tri, low.toUpperCase());
      const nn = (k, one, many) => k ? k + ' ' + (k === 1 ? one : many) : '';
      return { surfaces: [S], note: [nn(D.seen.face, '3D face', '3D faces'), nn(D.seen.pface, 'polyface mesh', 'polyface meshes'), nn(D.seen.mesh, 'polygon mesh', 'polygon meshes')].filter(Boolean).join(', ') + (D.seen.skipped ? '; ' + nn(D.seen.skipped, 'block or solid', 'blocks or solids') + ' left out' : '') };
    }
    if (['csv', 'txt', 'xyz', 'pts', 'asc'].includes(low)) {
      const P = parsePoints(text()), T = triangulate(P.x, P.y);
      return { surfaces: [make(base, P.x, P.y, P.z, T.tri, 'points')], note: P.x.length + ' points (' + P.order + '), triangulated' + (T.dropped ? '; ' + T.dropped + ' long triangles round the edge left out' : '') };
    }
    if (/<LandXML/i.test(text().slice(0, 2000))) return { surfaces: parseLandXML(text()), note: '' };
    throw new Error('Scrape reads LandXML (.xml), DXF, DWG and points files (.csv, .txt)');
  }

  // ---- the long section along A to B (plan coordinates): where the line crosses each triangle, the levels at its edges. Returns the points
  // [{ ch, rl }] (chainage from A), the stretches of the line on the surface, and the gaps between them.
  function cut(S, A, B) {
    const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy); if (!(L > 0)) return { pts: [], on: [], gaps: [], L: 0 };
    const bx0 = Math.min(A[0], B[0]), bx1 = Math.max(A[0], B[0]), by0 = Math.min(A[1], B[1]), by1 = Math.max(A[1], B[1]);
    const { x, y, z, tri, box, n } = S, segs = [];
    for (let i = 0; i < n; i++) {
      if (box[4 * i] > bx1 || box[4 * i + 2] < bx0 || box[4 * i + 1] > by1 || box[4 * i + 3] < by0) continue;
      const a = tri[3 * i], b = tri[3 * i + 1], c = tri[3 * i + 2], ar = (x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a]);
      if (Math.abs(ar) < 1e-10) continue;   // upright faces (a wall) have no plan area
      const sg = ar > 0 ? 1 : -1; let t0 = 0, t1 = 1, out = false;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const ex = x[q] - x[p], ey = y[q] - y[p], f0 = sg * (ex * (A[1] - y[p]) - ey * (A[0] - x[p])), f1 = sg * (ex * dy - ey * dx);
        if (Math.abs(f1) < 1e-14) { if (f0 < -1e-9) { out = true; break; } continue; }
        const t = -f0 / f1; if (f1 > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
        if (t0 > t1) { out = true; break; }
      }
      if (out || t1 - t0 < 1e-12) continue;
      // the plane through the triangle: z = z[a] + gx (X - x[a]) + gy (Y - y[a])
      const ux = x[b] - x[a], uy = y[b] - y[a], uz = z[b] - z[a], vx = x[c] - x[a], vy = y[c] - y[a], vz = z[c] - z[a];
      const gx = (uz * vy - vz * uy) / ar, gy = (vz * ux - uz * vx) / ar, zt = t => z[a] + gx * (A[0] + t * dx - x[a]) + gy * (A[1] + t * dy - y[a]);
      segs.push([t0, zt(t0), t1, zt(t1)]);
    }
    segs.sort((p, q) => p[0] - q[0]);
    // the breakpoints, each at the highest level any face there gives (overlapping faces, if any)
    const ts = []; for (const s of segs) ts.push(s[0], s[2]); ts.sort((p, q) => p - q);
    const uniq = []; for (const t of ts) if (!uniq.length || t - uniq[uniq.length - 1] > 1e-7 / Math.max(L, 1)) uniq.push(t);
    const pts = [];
    for (const t of uniq) {
      let zz = -Infinity; for (const s of segs) { if (s[0] > t + 1e-9) break; if (s[2] >= t - 1e-9) { const r = s[2] - s[0] > 1e-12 ? (t - s[0]) / (s[2] - s[0]) : 0; zz = Math.max(zz, s[1] + r * (s[3] - s[1])); } }
      if (isFinite(zz)) pts.push({ ch: t * L, rl: zz });
    }
    // where the line is on the surface
    const on = []; for (const s of segs) { const c0 = s[0] * L, c1 = s[2] * L; if (on.length && c0 <= on[on.length - 1][1] + 1e-3) on[on.length - 1][1] = Math.max(on[on.length - 1][1], c1); else on.push([c0, c1]); }
    const gaps = []; for (let k = 1; k < on.length; k++) gaps.push([on[k - 1][1], on[k][0]]);
    // a gap is not a slope: the profile breaks there (the long section draws it so, the levels skip it)
    return { pts, on, gaps, L };
  }
  // ---- fewer points, the same shape: a point stays if the line between its neighbours kept would miss it by more than tol (m, vertically)
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice(); const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop(); let k = -1, d = tol;
      for (let m = i + 1; m < j; m++) { const r = (pts[m].ch - pts[i].ch) / (pts[j].ch - pts[i].ch), e = Math.abs(pts[m].rl - (pts[i].rl + r * (pts[j].rl - pts[i].rl))); if (e > d) { d = e; k = m; } }
      if (k > 0) { keep[k] = 1; stack.push([i, k], [k, j]); }
    }
    return pts.filter((q, i) => keep[i]);
  }

  const api = { make, fromMesh, looksMGA, parseLandXML, parseDXF, parsePoints, triangulate, dwgModule, dwgToDxf, read, cut, simplify };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Surface = api;
})(typeof window !== 'undefined' ? window : globalThis);
