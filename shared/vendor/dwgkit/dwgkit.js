/* dwgkit.js - DXF <-> DWG conversion in the browser or Node, with no server and no CAD software.
 *
 * The work is done by cadwasm.wasm: the acadrust library (MPL-2.0, https://github.com/hakanaktt/acadrust)
 * compiled to WebAssembly behind a five-function C interface (source in ../engine). This file is only
 * the loader and the byte shuffling around it.
 *
 *   const kit = await DwgKit.load(wasmSource);            // once
 *   const dwg = kit.dxfToDwg(dxfText, 'AC1032');           // Uint8Array, ready to save as .dwg
 *   const dxf = kit.dwgToDxf(dwgBytes);                    // Uint8Array of DXF text
 *   kit.lastLog                                            // { source, version, entities, dropped, ... }
 *   const list = kit.surfaces(dwgBytes).surfaces;          // Civil 3D TIN / grid surfaces in a DWG
 *   const mesh = kit.surfaceMesh(list[0].index);           // { vertices: Float64Array, triangles: Uint32Array }
 *   DwgKit.meshToDxf(mesh, { layer }) / meshToLandXml(mesh, { name }) / meshToObj(mesh)
 *
 * wasmSource may be: a Uint8Array / ArrayBuffer of the .wasm (or of the gzipped .wasm), a base64
 * string of either, a URL string to fetch, or a Response. Gzip is detected and inflated with
 * DecompressionStream (every current browser, Node 18+).
 *
 * Versions that can be written: AC1015 (2000), AC1018 (2004), AC1024 (2010), AC1027 (2013),
 * AC1032 (2018, the default). See the skill's SKILL.md for which to pick and why.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DwgKit = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 2018 format: what AutoCAD 2018-2027 saves, and the version checked most thoroughly in AutoCAD
  // (sheets with viewports, ACIS solids, MTEXT, dimensions, hatches). See SKILL.md ("Which version").
  const DEFAULT_DWG_VERSION = 'AC1032';
  const VERSIONS = { AC1014: 1014, AC1015: 1015, AC1018: 1018, AC1021: 1021, AC1024: 1024, AC1027: 1027, AC1032: 1032,
    R14: 1014, R2000: 1015, R2004: 1018, R2007: 1021, R2010: 1024, R2013: 1027, R2018: 1032 };

  function b64ToBytes(s) {
    if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function gunzip(bytes) {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function toWasmBytes(src) {
    let bytes;
    if (typeof Response !== 'undefined' && src instanceof Response) bytes = new Uint8Array(await src.arrayBuffer());
    else if (src instanceof ArrayBuffer) bytes = new Uint8Array(src);
    else if (ArrayBuffer.isView(src)) bytes = new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
    else if (typeof src === 'string') {
      // a URL or path if it looks like one, otherwise base64
      if (/^(https?:|file:|blob:|data:|\.{0,2}\/)/.test(src) || (/\.(wasm|gz)(\?.*)?$/.test(src) && src.length < 2048)) {
        const r = await fetch(src);
        if (!r.ok) throw new Error('DwgKit: could not fetch the converter (' + r.status + ' for ' + src + ')');
        bytes = new Uint8Array(await r.arrayBuffer());
      } else bytes = b64ToBytes(src);
    } else throw new Error('DwgKit.load: pass the .wasm as bytes, base64, a URL or a Response');
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await gunzip(bytes);
    if (!(bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d)) throw new Error('DwgKit: that is not a WebAssembly module');
    return bytes;
  }

  function parseLog(text) {
    const log = { raw: text, dropped: [], tidied: '' };
    for (const line of text.split('\n')) {
      if (!line) continue;
      // whole-line notes first (their text contains spaces and commas)
      const whole = /^(dropped|tidied|test)=(.*)$/.exec(line);
      for (const m of (whole ? [whole] : line.matchAll(/(\w+)=((?:(?! \w+=).)*)/g))) {
        const k = m[1], v = m[2].trim();
        if (k === 'dropped') log.dropped = v.split(', ').filter(Boolean);
        else if (k === 'tidied') log.tidied = v;
        else if (k === 'test') log.test = v;
        else if (k === 'entities' || k === 'bytes') log[k] = Number(v);
        else if (k === 'version') log[log.target ? 'targetVersion' : 'sourceVersion'] = v;
        else log[k] = v;
      }
    }
    return log;
  }

  /** The extents of a text DXF's model space, from the points of the entities in its ENTITIES section (first points of every
   *  entity, the other corners of lines, faces and solids). [minx, miny, minz, maxx, maxy, maxz], or null when it has none. */
  function dxfExtents(txt) {
    const m = /(^|\n)[ \t]*2[ \t]*\r?\n[ \t]*ENTITIES[ \t]*\r?\n/.exec(txt); if (!m) return null;
    let pos = m.index + m[0].length, type = '', paper = false, n = 0; const X = [NaN, NaN, NaN, NaN], Y = [NaN, NaN, NaN, NaN], Z = [0, 0, 0, 0], E = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const line = () => { let e = txt.indexOf('\n', pos); if (e < 0) e = txt.length; const l = txt.slice(pos, e); pos = e + 1; return l; };
    const flush = () => {
      if (!paper && type !== 'POLYLINE') {   // (an old-style POLYLINE's own point is a placeholder at 0,0: its VERTEX entities carry the places)
        const k1 = type === 'LINE' || type === '3DFACE' || type === 'SOLID' || type === 'TRACE' ? 4 : 1;
        for (let k = 0; k < k1; k++) { const x = X[k], y = Y[k], z = Z[k]; if (x === x && y === y && isFinite(x) && isFinite(y)) { n++; if (x < E[0]) E[0] = x; if (x > E[3]) E[3] = x; if (y < E[1]) E[1] = y; if (y > E[4]) E[4] = y; if (z === z && isFinite(z)) { if (z < E[2]) E[2] = z; if (z > E[5]) E[5] = z; } } } }
      for (let k = 0; k < 4; k++) { X[k] = NaN; Y[k] = NaN; Z[k] = 0; } paper = false;
    };
    while (pos < txt.length) {
      const c = parseInt(line(), 10), v = line();
      if (c === 0) { flush(); type = v.trim(); if (type === 'ENDSEC' || type === 'EOF') break; }
      else if (c >= 10 && c <= 13) X[c - 10] = parseFloat(v); else if (c >= 20 && c <= 23) Y[c - 20] = parseFloat(v); else if (c >= 30 && c <= 33) Z[c - 30] = parseFloat(v);
      else if (c === 67 && parseInt(v, 10) === 1) paper = true;
    }
    if (!n) return null; if (!(E[5] >= E[2])) { E[2] = 0; E[5] = 0; }
    // a drawing that is one straight line in plan (a section cut running due east) has no height to fit a view to: give it a little
    const w = E[3] - E[0], hh = E[4] - E[1], pad = Math.max(w, hh) * 0.05 || 1; if (w < pad * 0.01) { E[0] -= pad; E[3] += pad; } if (hh < pad * 0.01) { E[1] -= pad; E[4] += pad; }
    return E;
  }

  /** What a minimal DXF (R12, or one written by hand) leaves out of its header is put in before it is converted; a DXF that says
   *  is not touched. $MEASUREMENT: metric, unless its $INSUNITS are inches, feet, miles or yards (without it the DWG would say
   *  imperial, which only chooses the linetype and hatch pattern files a CAD program offers). $EXTMIN and $EXTMAX: worked out
   *  from its entities, so the DWG opens showing the drawing, not an empty corner near 0,0. */
  function withMeasurement(input) {
    const isStr = typeof input === 'string';
    const bytes = isStr ? null : input instanceof ArrayBuffer ? new Uint8Array(input) : ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : null;
    if (!isStr && !bytes) return input;
    const latin = b => { let t = ''; const D = new TextDecoder('latin1'); for (let i = 0; i < b.length; i += 1 << 24) t += D.decode(b.subarray(i, Math.min(b.length, i + (1 << 24)))); return t; };   // (latin1: one character a byte, so positions match)
    const head = isStr ? input.slice(0, 1 << 20) : latin(bytes.subarray(0, Math.min(bytes.length, 1 << 20)));
    if (!/^\s*(999\s*\r?\n[^\n]*\n\s*)*0\s*\r?\n\s*SECTION\s*\r?\n/.test(head)) return input;   // not a text DXF
    const eol = /\r\n/.test(head.slice(0, 200)) ? '\r\n' : '\n', J = a => a.join(eol) + eol;
    const h = /(^|\n)[ \t]*0[ \t]*\r?\n[ \t]*SECTION[ \t]*\r?\n[ \t]*2[ \t]*\r?\n[ \t]*HEADER[ \t]*\r?\n/.exec(head);
    let at = 0, hdr = '', add = '';
    if (h) { at = h.index + h[0].length; const e = /\n[ \t]*0[ \t]*\r?\n[ \t]*ENDSEC/.exec(head.slice(at)); hdr = e ? head.slice(at, at + e.index + 1) : head.slice(at); }
    if (!/\$MEASUREMENT/.test(hdr)) { const u = /\$INSUNITS[ \t]*\r?\n[ \t]*70[ \t]*\r?\n[ \t]*(\d+)/.exec(hdr), imperial = u && [1, 2, 3, 8, 9, 10, 21, 22, 23, 24].indexOf(+u[1]) >= 0; add += J(['9', '$MEASUREMENT', '70', imperial ? '0' : '1']); }
    if (!/\$EXTMIN/.test(hdr)) { const E = dxfExtents(isStr ? input : latin(bytes)); if (E) add += J(['9', '$EXTMIN', '10', String(E[0]), '20', String(E[1]), '30', String(E[2]), '9', '$EXTMAX', '10', String(E[3]), '20', String(E[4]), '30', String(E[5])]); }
    if (!add) return input;
    if (!h) add = J(['0', 'SECTION', '2', 'HEADER']) + add + J(['0', 'ENDSEC']);
    if (isStr) return input.slice(0, at) + add + input.slice(at);
    const out = new Uint8Array(bytes.length + add.length); out.set(bytes.subarray(0, at), 0); for (let i = 0; i < add.length; i++) out[at + i] = add.charCodeAt(i); out.set(bytes.subarray(at), at + add.length);
    return out;
  }

  class Kit {
    constructor(instance) { this.x = instance.exports; this.lastLog = null; }

    /** input: Uint8Array | ArrayBuffer | string (DXF text). opts: { to: 'dwg' | 'dxf', version: 'AC1032' | ... | null } */
    convert(input, opts) {
      const o = opts || {}, toDwg = (o.to || 'dwg') === 'dwg';
      let ver = 0;
      if (o.version) { ver = VERSIONS[String(o.version).toUpperCase()]; if (!ver) throw new Error('DwgKit: unknown version ' + o.version); }
      let bytes;
      if (toDwg) input = withMeasurement(input);   // (a DXF that does not say metric or imperial; a DWG passes through)
      if (typeof input === 'string') bytes = new TextEncoder().encode(input);
      else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
      else if (ArrayBuffer.isView(input)) bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      else throw new Error('DwgKit.convert: input must be bytes or DXF text');
      const x = this.x, ptr = x.cad_alloc(bytes.length);
      let status;
      try {
        new Uint8Array(x.memory.buffer, ptr, bytes.length).set(bytes);
        status = x.cad_convert(ptr, bytes.length, toDwg ? 1 : 0, ver);
      } catch (e) {
        // a trap inside the module (it cannot be reused safely afterwards)
        this.dead = true;
        throw new Error('DwgKit: the converter stopped on this drawing (' + (e && e.message || e) + ')');
      } finally {
        if (!this.dead) x.cad_free(ptr, bytes.length);
      }
      const out = new Uint8Array(x.memory.buffer, x.cad_out_ptr(), x.cad_out_len()).slice();   // copy out of wasm memory
      const logText = new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.cad_log_ptr(), x.cad_log_len()));
      this.lastLog = parseLog(logText);
      if (status !== 0) throw new Error('DwgKit: ' + new TextDecoder().decode(out));
      return out;
    }
    /** Test switches, 0 in normal use: 1 = no tidy-up, 2 = leave out MTEXT, 4 = leave out raster images. */
    setFlags(bits) { if (this.x.cad_set_flags) this.x.cad_set_flags(bits >>> 0); }
    dxfToDwg(dxf, version) { return this.convert(dxf, { to: 'dwg', version: version || DEFAULT_DWG_VERSION }); }
    dwgToDxf(dwg, version) { return this.convert(dwg, { to: 'dxf', version: version || null }); }
    dwgToDwg(dwg, version) { return this.convert(dwg, { to: 'dwg', version: version || null }); }

    _send(input) {
      let bytes;
      if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
      else if (ArrayBuffer.isView(input)) bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      else throw new Error('DwgKit: pass the DWG as bytes');
      const ptr = this.x.cad_alloc(bytes.length);
      new Uint8Array(this.x.memory.buffer, ptr, bytes.length).set(bytes);
      return [ptr, bytes.length];
    }
    _out() { return new Uint8Array(this.x.memory.buffer, this.x.cad_out_ptr(), this.x.cad_out_len()).slice(); }

    /** Civil 3D surfaces (TIN and grid) in a DWG. Returns { version, entities, faces3d, surfaces: [{ index, name, kind,
     *  layer, handle, vertices, triangles, storedVertices, storedTriangles, min, max, area2d, area3d }], notDecoded }.
     *  The meshes stay loaded for surfaceMesh(index) until surfaces() is called again. */
    surfaces(dwg) {
      const x = this.x, [ptr, len] = this._send(dwg);
      let status;
      try { status = x.cad_surfaces(ptr, len); }
      catch (e) { this.dead = true; throw new Error('DwgKit: the reader stopped on this drawing (' + (e && e.message || e) + ')'); }
      finally { if (!this.dead) x.cad_free(ptr, len); }
      const text = new TextDecoder().decode(this._out());
      if (status !== 0) throw new Error('DwgKit: ' + text);
      return JSON.parse(text);
    }

    /** The drawn triangles of one surface from the last surfaces() call:
     *  { vertices: Float64Array [x0,y0,z0, x1,...], triangles: Uint32Array [a0,b0,c0, a1,...] }. */
    surfaceMesh(index) {
      if (this.x.cad_surface_mesh(index) !== 0) throw new Error('DwgKit: ' + new TextDecoder().decode(this._out()));
      const b = this._out(), dv = new DataView(b.buffer), nv = dv.getUint32(0, true), nt = dv.getUint32(4, true);
      return { vertices: new Float64Array(b.buffer, 8, nv * 3), triangles: new Uint32Array(b.buffer, 8 + nv * 24, nt * 3) };
    }
  }

  // ── Mesh exporters (plain text; no engine needed) ──────────────────────────────────────────
  // shortest text that reads back as exactly the same double (no exponent form, which some DXF readers refuse)
  const num = v => { const s = String(v); return s.indexOf('e') >= 0 ? v.toFixed(15).replace(/0+$/, '').replace(/\.$/, '.0') : s; };
  const xmlEsc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

  /** A DXF of 3DFACEs, one per triangle, on `layer`. Feed it to dxfToDwg for a DWG. */
  function meshToDxf(mesh, opts) {
    const o = opts || {}, layer = String(o.layer || 'SURFACE').replace(/[<>\/\\":;?*|=`,]/g, '_'), V = mesh.vertices, T = mesh.triangles, out = [];
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { if (V[i + k] < mn[k]) mn[k] = V[i + k]; if (V[i + k] > mx[k]) mx[k] = V[i + k]; }
    if (!V.length) { mn = [0, 0, 0]; mx = [0, 0, 0]; }
    out.push('0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '9', '$INSUNITS', '70', String(o.insunits == null ? 6 : o.insunits), '9', '$MEASUREMENT', '70', '1',
      '9', '$EXTMIN', '10', num(mn[0]), '20', num(mn[1]), '30', num(mn[2]), '9', '$EXTMAX', '10', num(mx[0]), '20', num(mx[1]), '30', num(mx[2]), '0', 'ENDSEC',
      '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '2',
      '0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', layer, '70', '0', '62', String(o.color || 8), '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES');
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3;
      out.push('0', '3DFACE', '8', layer,
        '10', num(V[a]), '20', num(V[a + 1]), '30', num(V[a + 2]), '11', num(V[b]), '21', num(V[b + 1]), '31', num(V[b + 2]),
        '12', num(V[c]), '22', num(V[c + 1]), '32', num(V[c + 2]), '13', num(V[c]), '23', num(V[c + 1]), '33', num(V[c + 2]));
    }
    out.push('0', 'ENDSEC', '0', 'EOF', '');
    return out.join('\n');
  }

  /** LandXML 1.2 TIN surface (points as northing easting elevation, as LandXML wants them). */
  function meshToLandXml(mesh, opts) {
    const o = opts || {}, name = o.name || 'Surface', V = mesh.vertices, T = mesh.triangles, p = [];
    p.push('<?xml version="1.0" encoding="UTF-8"?>', '<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2">',
      '  <Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars"/></Units>',
      '  <Application name="dwgkit" desc="Surface read from a Civil 3D DWG"/>', '  <Surfaces>', '    <Surface name="' + xmlEsc(name) + '">',
      '      <Definition surfType="TIN">', '        <Pnts>');
    for (let i = 0, id = 1; i < V.length; i += 3, id++) p.push('          <P id="' + id + '">' + num(V[i + 1]) + ' ' + num(V[i]) + ' ' + num(V[i + 2]) + '</P>');
    p.push('        </Pnts>', '        <Faces>');
    for (let i = 0; i < T.length; i += 3) p.push('          <F>' + (T[i] + 1) + ' ' + (T[i + 1] + 1) + ' ' + (T[i + 2] + 1) + '</F>');
    p.push('        </Faces>', '      </Definition>', '    </Surface>', '  </Surfaces>', '</LandXML>', '');
    return p.join('\n');
  }

  function meshToObj(mesh, opts) {
    const V = mesh.vertices, T = mesh.triangles, p = ['# ' + ((opts && opts.name) || 'surface')];
    for (let i = 0; i < V.length; i += 3) p.push('v ' + num(V[i]) + ' ' + num(V[i + 1]) + ' ' + num(V[i + 2]));
    for (let i = 0; i < T.length; i += 3) p.push('f ' + (T[i] + 1) + ' ' + (T[i + 1] + 1) + ' ' + (T[i + 2] + 1));
    p.push(''); return p.join('\n');
  }

  async function load(wasmSource) {
    const bytes = await toWasmBytes(wasmSource);
    const { instance } = await WebAssembly.instantiate(bytes, { env: { cad_now_ms: () => Date.now() } });
    return new Kit(instance);
  }

  return { load, VERSIONS: Object.keys(VERSIONS), DEFAULT_DWG_VERSION, meshToDxf, meshToLandXml, meshToObj };
});
/* dwg-bridge.js - DWG writing and Civil 3D surface reading for the toolbelt tools.
 * Needs dwgkit.js (window.DwgKit) and the engine, cadwasm.wasm.gz, either inlined as base64 in
 * <script type="text/plain" id="dwgkitwasm"> or at window.DWGKIT_URL. The engine is acadrust
 * (https://github.com/hakanaktt/acadrust, MPL-2.0) as WebAssembly; it is only loaded on first use.
 *
 *   const { bytes } = await DwgBridge.dxfToDwg(dxfText);              // a DWG (2018 format) of that DXF
 *   const pick = await DwgBridge.chooseSurfaces(dwgBytes, fileName);  // null: no Civil 3D surfaces in it
 *                                                                     // 'cancel': the user closed the list
 *                                                                     // [{ name, layer, info, mesh, dxf(), landxml() }]
 *   chooseSurfaces(bytes, name, { pre: list => index })               // which one is ticked to begin with
 *   chooseSurfaces(bytes, name, { ownFaces: true })                   // also offers the drawing's own 3D faces, when it has
 *                                                                     // both: resolves to 'faces' when those are chosen
 *   DwgBridge.replaceFaces(dxfText, pick)                             // that DXF with its own 3D faces taken out and the chosen
 *                                                                     // surfaces put in as 3D faces (appendFaces keeps its own)
 */
(function (root) {
  'use strict';
  let kitP = null;

  function engineSource() {
    const el = root.document && root.document.getElementById('dwgkitwasm');
    const t = el ? el.textContent.trim() : '';
    if (t.length > 1000) return t;
    return root.DWGKIT_URL || null;
  }

  function kit() {
    if (!kitP) {
      const src = engineSource();
      if (!root.DwgKit || !src) return Promise.reject(new Error('the DWG engine is not part of this page'));
      kitP = root.DwgKit.load(src).catch(e => { kitP = null; throw e; });
    }
    return kitP;
  }

  /** DXF text to DWG bytes. version: 'AC1032' (2018, the default) or 'AC1018' (2004). */
  async function dxfToDwg(dxfText, version) {
    const k = await kit();
    const bytes = k.dxfToDwg(dxfText, version);
    return { bytes, log: k.lastLog, blob: new Blob([bytes], { type: 'application/acad' }) };
  }

  const isDwg = b => !!b && b.length > 6 && b[0] === 0x41 && b[1] === 0x43 && b[2] >= 0x30 && b[2] <= 0x39;

  /** The built Civil 3D surfaces in a DWG: { list: [{index, name, layer, triangles, vertices, min, max, area2d}], mesh(i) }. */
  async function surfaces(bytes) {
    const k = await kit();
    const r = k.surfaces(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    return { list: r.surfaces.filter(s => s.triangles > 0), all: r.surfaces, notDecoded: r.notDecoded, faces3d: r.faces3d, mesh: i => k.surfaceMesh(i) };
  }

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** A small list to pick from; resolves to the chosen indices, or null when closed. */
  function pickDialog(list, fileName, multi, own, pre) {   // pre: the row ticked to begin with (the first, unless given)   // own: how many 3D faces the drawing has of its own, offered as a last choice (single choice only)
    return new Promise(resolve => {
      const d = root.document;
      // its own colours, light or dark to suit the page behind it (none borrowed from the page: the tools name their colours differently)
      const lum = c => { const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(c || ''); return m && (m[4] === undefined || +m[4] > 0.5) ? (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) / 255 : null; };
      let L = lum(root.getComputedStyle(d.body).backgroundColor); if (L == null) L = lum(root.getComputedStyle(d.documentElement).backgroundColor); if (L == null) L = 1;
      const dark = L < 0.5, bg = dark ? '#262422' : '#ffffff', fg = dark ? '#f1e9dc' : '#1a1a1a', line = dark ? '#4a443d' : '#c9c9cc', acc = '#a4532c';
      const ov = d.createElement('div');
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Civil 3D surfaces');
      ov.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:14px/1.4 "Arial Narrow",Arial,sans-serif';
      const rows = list.map((s, i) => '<label style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-top:1px solid ' + line + ';cursor:pointer;color:' + fg + ';font:inherit;text-transform:none;letter-spacing:normal;flex-direction:row;flex-wrap:nowrap;margin:0;width:auto">' +
        '<input type="' + (multi ? 'checkbox' : 'radio') + '" name="c3dsurf" value="' + i + '"' + (i === (pre > 0 && pre < list.length ? pre : 0) ? ' checked' : '') + ' style="margin:3px 0 0 0;flex:0 0 auto;width:auto;height:auto;display:inline-block">' +
        '<span><b>' + esc(s.name || '(unnamed)') + '</b><br><span style="opacity:.75">' + s.triangles.toLocaleString() + ' triangles' +
        (s.min ? ', levels ' + s.min[2].toFixed(2) + ' to ' + s.max[2].toFixed(2) + ', ' + Math.round(s.area2d).toLocaleString() + ' m² in plan' : '') + '</span></span></label>').join('') +
        (own ? '<label style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-top:1px solid ' + line + ';cursor:pointer;color:' + fg + ';font:inherit;text-transform:none;letter-spacing:normal;flex-direction:row;flex-wrap:nowrap;margin:0;width:auto"><input type="radio" name="c3dsurf" value="faces" style="margin:3px 0 0 0;flex:0 0 auto;width:auto;height:auto;display:inline-block">' +
          '<span><b>The 3D faces drawn in the file</b><br><span style="opacity:.75">' + own.toLocaleString() + ' 3D faces, not a Civil 3D surface</span></span></label>' : '');
      ov.innerHTML = '<div style="background:' + bg + ';color:' + fg + ';border:1px solid ' + line + ';border-radius:8px;width:min(520px,92vw);max-height:84vh;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.5)">' +
        '<div style="padding:14px 16px 10px"><div style="font-size:16px;font-weight:700">Civil 3D surfaces in this drawing</div>' +
        '<div style="opacity:.75;margin-top:2px">' + esc(fileName || '') + ': choose ' + (multi ? 'the surfaces' : 'the surface') + ' to bring in.</div></div>' +
        '<div style="overflow:auto;flex:1">' + rows + '</div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid ' + line + '">' +
        '<button type="button" data-a="x" style="padding:7px 14px;border-radius:5px;border:1px solid ' + line + ';background:transparent;color:' + fg + ';cursor:pointer;font:inherit">Cancel</button>' +
        '<button type="button" data-a="ok" style="padding:7px 14px;border-radius:5px;border:1px solid ' + acc + ';background:' + acc + ';color:#fff;cursor:pointer;font:inherit;font-weight:700">Bring in</button></div></div>';
      ov.querySelectorAll('div,span,b,label').forEach(e => e.style.setProperty('color', fg, 'important'));   // (a page's own rule for b or label would otherwise win)
      const done = val => { d.removeEventListener('keydown', onKey, true); ov.remove(); resolve(val); };
      const chosen = () => { const c = Array.from(ov.querySelectorAll('input[name=c3dsurf]:checked')).map(e => e.value); return c.indexOf('faces') >= 0 ? 'faces' : c.map(Number); };
      const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } else if (e.key === 'Enter') { e.stopPropagation(); const c = chosen(); if (c.length) done(c); } };
      ov.addEventListener('click', e => { const a = e.target && e.target.getAttribute && e.target.getAttribute('data-a'); if (a === 'x' || e.target === ov) done(null); else if (a === 'ok') { const c = chosen(); if (c.length) done(c); } });
      d.addEventListener('keydown', onKey, true);
      d.body.appendChild(ov);
      const first = ov.querySelector('button[data-a=ok]'); if (first) first.focus();
    });
  }

  /** Look for Civil 3D surfaces in a DWG and let the user choose. opt: { multi, ownFaces, pick(list) => indices (for tests) }.
   *  Resolves to null (none in the file, or the engine could not read it), 'cancel', 'faces' (opt.ownFaces: the drawing's
   *  own 3D faces were chosen instead), or the chosen surfaces. */
  async function chooseSurfaces(bytes, fileName, opt) {
    const o = opt || {};
    if (!isDwg(bytes)) return null;
    let s;
    try { s = await surfaces(bytes); } catch (e) { if (root.console) root.console.warn('Civil 3D surfaces not read: ' + (e && e.message || e)); return null; }
    if (!s.list.length) return null;
    // opt.names: the surfaces chosen when this file was first brought in (a saved project opening again): no question asked
    if (o.names) { const want = o.names.map(String), got = s.list.map((x, i) => want.indexOf(x.name) >= 0 ? i : -1).filter(i => i >= 0); if (!got.length) return null; return build(s, got); }
    const own = o.ownFaces && !o.multi && s.faces3d > 0 ? s.faces3d : 0;
    const idx = o.pick ? o.pick(s.list, own) : (root.__c3dPick ? root.__c3dPick(s.list, own) : await pickDialog(s.list, fileName, !!o.multi, own, o.pre ? o.pre(s.list) : 0));
    if (idx === 'faces') return own ? 'faces' : 'cancel';
    if (!idx || !idx.length) return 'cancel';
    return build(s, idx);
  }

  function build(s, idx) {
    return idx.map(i => {
      const info = s.list[i], mesh = s.mesh(info.index);
      return { name: info.name || ('surface ' + (i + 1)), layer: info.layer, info, mesh,
        dxf: () => root.DwgKit.meshToDxf(mesh, { layer: info.layer || ('SURFACE-' + info.name) }),
        landxml: () => root.DwgKit.meshToLandXml(mesh, { name: info.name }) };
    });
  }

  /** Put the chosen surfaces' triangles into a DXF text as 3DFACEs (each surface on its own layer), so code
   *  that reads 3D faces from a drawing finds them. */
  function appendFaces(dxfText, picks) {
    let ents = '';
    for (const p of picks) { const d = p.dxf(), a = d.indexOf('ENTITIES\n'), b = d.lastIndexOf('0\nENDSEC'); if (a >= 0 && b > a) ents += d.slice(a + 9, b); }
    const m = /(\r?\n[ \t]*0\r?\nSECTION\r?\n[ \t]*2\r?\nENTITIES\r?\n)/.exec(dxfText);
    if (!m || !ents) return dxfText;
    const at = m.index + m[0].length;
    return dxfText.slice(0, at) + ents + dxfText.slice(at);
  }

  /** The same, with the DXF's own 3DFACE entities taken out first: the drawing then holds the chosen surfaces only. */
  function replaceFaces(dxfText, picks) {
    const L = dxfText.split(/\r?\n/), out = []; let skip = false;
    for (let i = 0; i + 1 < L.length; i += 2) { if (L[i].trim() === '0') skip = L[i + 1].trim() === '3DFACE'; if (!skip) out.push(L[i], L[i + 1]); }
    if (L.length % 2 && !skip) out.push(L[L.length - 1]);
    return appendFaces(out.join('\n'), picks);
  }

  root.DwgBridge = { kit, dxfToDwg, isDwg, surfaces, chooseSurfaces, appendFaces, replaceFaces, hasEngine: () => !!(root.DwgKit && engineSource()) };
})(typeof window !== 'undefined' ? window : globalThis);
