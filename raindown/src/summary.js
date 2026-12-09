// Raindown summary: the printable Summary.html and the README.txt that go in the download. No network here: the aerial comes in as a picture.
(function (root) {
  'use strict';
  const C = typeof module === 'object' && module.exports ? require('./core.js') : root.RaindownCore;
  const AUS_COAST = '__AUS__';   // Australia's coast: Natural Earth 1:50 million (public domain), simplified; lon,lat pairs, one ring to each |
  const FONT = 'Helvetica,Arial,sans-serif';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const n = (v, d) => v == null || !isFinite(v) ? '' : (+v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
  const aepS = a => (+(+a).toFixed(2)) + '%', durS = d => d < 60 ? d + ' min' : d === 60 ? '1 hour' : +(d / 60).toFixed(2) + ' hours';
  const CSS = '@page{size:A4;margin:14mm 13mm 15mm}*{box-sizing:border-box}body{margin:0 auto;max-width:186mm;padding:8mm 0 12mm;color:#111;font:9.6pt/1.42 ' + FONT + '}'
    + '.brand{font-weight:800;letter-spacing:.06em;font-size:15pt;color:#3b2a1e}.brand span{color:#a4532c;font-weight:400}h1{font-size:17pt;margin:3pt 0 1pt}.lead{font-size:11pt;margin:0 0 6pt;color:#333}'
    + 'h2{font-size:12pt;border-bottom:1.2pt solid #111;padding-bottom:2pt;margin:15pt 0 6pt;break-after:avoid}h3{font-size:10pt;margin:10pt 0 3pt;break-after:avoid}p{margin:3pt 0 6pt}'
    + 'table{border-collapse:collapse;width:100%;margin:3pt 0 8pt}th,td{border:.6pt solid #9a9a9a;padding:2.4pt 4pt;text-align:left;vertical-align:top}th{background:#eee;font-weight:700}td.n,th.n{text-align:right}tr{break-inside:avoid}'
    + 'table.kv td:first-child{width:29%;background:#f5f5f5;font-weight:600}table.small{font-size:8pt}table.small th,table.small td{padding:1.6pt 3pt}a{color:#111}td a{overflow-wrap:anywhere}.url{font-size:7pt;color:#555;word-break:break-all}'
    + '.fig{display:flex;gap:10pt;align-items:flex-start;margin:6pt 0 10pt;break-inside:avoid}.fig figure{margin:0;flex:1 1 0}figcaption,.cap{font-size:8pt;color:#333;margin-top:2pt}svg.ch{width:100%;height:auto;display:block}'
    + '.warn{border:1pt solid #a4532c;background:#faf6f3;padding:4pt 8pt;margin:4pt 0 8pt}.keep{break-inside:avoid}.foot{display:flex;justify-content:space-between;gap:10pt;border-top:.6pt solid #999;margin-top:14pt;padding-top:4pt;font-size:8pt;color:#555}'
    + '@media screen and (max-width:700px){body{padding:4mm 3mm}.fig{flex-direction:column}table.small{display:block;overflow-x:auto}}@media print{body{padding:0;max-width:none}}';

  function ausMap(lat, lon) {
    const k = Math.cos(26 * Math.PI / 180), W = 300, x0 = 112.5, x1 = 154.5, y0 = -9.5, y1 = -44.2, sx = W / ((x1 - x0) * k), H = Math.round((y0 - y1) * sx), X = v => ((v - x0) * k * sx).toFixed(1), Y = v => ((y0 - v) * sx).toFixed(1);
    const rings = AUS_COAST.split('|').map(r => 'M' + r.split(' ').map(q => { const p = q.split(','); return X(+p[0]) + ',' + Y(+p[1]); }).join('L') + 'Z').join('');
    const px = +X(lon), py = +Y(lat), lab = Math.abs(lat).toFixed(4) + '°S, ' + lon.toFixed(4) + '°E', right = px < W * 0.62;
    return '<svg class="ch" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Map of Australia with the place marked"><rect width="' + W + '" height="' + H + '" fill="#fff"/><path d="' + rings + '" fill="#ececec" stroke="#111" stroke-width=".8" stroke-linejoin="round"/>'
      + '<circle cx="' + px + '" cy="' + py + '" r="9" fill="none" stroke="#a4532c" stroke-width="1.6"/><circle cx="' + px + '" cy="' + py + '" r="2.8" fill="#111"/>'
      + '<text x="' + (right ? px + 13 : px - 13) + '" y="' + (py + 3.5) + '" font-size="10" font-family="' + FONT + '" text-anchor="' + (right ? 'start' : 'end') + '" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">' + esc(lab) + '</text></svg>';
  }
  // the aerial (a picture already fetched, 640 px across a box `across` metres wide, centred on the point) with the point marked
  function aerialFig(img) {
    const W = img.w, H = img.h, px = W / 2, py = H / 2, s = W / img.across, arm = (c, k) => '<path d="M' + (px - 26) + ' ' + py + 'h17M' + (px + 9) + ' ' + py + 'h17M' + px + ' ' + (py - 26) + 'v17M' + px + ' ' + (py + 9) + 'v17" stroke="' + c + '" stroke-width="' + k + '" stroke-linecap="round"/>';
    const bar = [10, 20, 25, 50, 100, 200, 250, 500, 1000].reduce((b, v) => (v * s <= W * 0.26 ? v : b), 10);
    return '<svg class="ch" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Aerial photograph round the place"><image href="' + img.url + '" x="0" y="0" width="' + W + '" height="' + H + '" preserveAspectRatio="none"/>'
      + arm('#fff', 7) + arm('#a4532c', 3.2) + '<circle cx="' + px + '" cy="' + py + '" r="4" fill="#111" stroke="#fff" stroke-width="2"/>'
      + '<g font-family="' + FONT + '" font-size="15"><rect x="12" y="' + (H - 44) + '" width="' + (bar * s + 18).toFixed(1) + '" height="34" fill="#fff" opacity=".9"/><path d="M21 ' + (H - 20) + 'h' + (bar * s).toFixed(1) + '" stroke="#111" stroke-width="4"/><text x="21" y="' + (H - 27) + '" fill="#111">' + bar + ' m</text>'
      + '<rect x="' + (W - 42) + '" y="10" width="32" height="44" fill="#fff" opacity=".9"/><path d="M' + (W - 26) + ' 18l9 22h-18z" fill="#111"/><text x="' + (W - 26) + '" y="51" text-anchor="middle" font-size="11" fill="#111">N</text></g></svg>';
  }
  // depth against duration, log scales, a line for each AEP
  function chart(t) {
    const A = [63.2, 20, 10, 5, 2, 1].filter(a => t.aeps.some(x => Math.abs(x - a) < 1e-6)), durs = t.durs, W = 640, Hh = 300, pl = 54, pr = 86, pt = 12, pb = 38; if (durs.length < 2 || !A.length) return '';
    const ai = a => t.aeps.findIndex(x => Math.abs(x - a) < 1e-6), ys = []; for (const a of A) for (let i = 0; i < durs.length; i++) { const v = t.depth[i][ai(a)]; if (v > 0) ys.push(v); }
    const lx0 = Math.log(durs[0]), lx1 = Math.log(durs[durs.length - 1]), ly0 = Math.log(Math.pow(10, Math.floor(Math.log10(Math.min(...ys))))), ly1 = Math.log(Math.pow(10, Math.ceil(Math.log10(Math.max(...ys)))));
    const X = d => pl + (Math.log(d) - lx0) / (lx1 - lx0) * (W - pl - pr), Y = v => pt + (ly1 - Math.log(v)) / (ly1 - ly0) * (Hh - pt - pb), dash = ['', '8 4', '2 3', '9 3 2 3', '4 4', '1 2'];
    let g = '<svg class="ch" viewBox="0 0 ' + W + ' ' + Hh + '" xmlns="http://www.w3.org/2000/svg" font-family="' + FONT + '" font-size="10"><rect width="' + W + '" height="' + Hh + '" fill="#fff"/>';
    for (const [d, l] of [[1, '1 min'], [5, '5 min'], [10, '10 min'], [30, '30 min'], [60, '1 h'], [180, '3 h'], [360, '6 h'], [720, '12 h'], [1440, '24 h'], [4320, '3 d'], [10080, '7 d']]) if (d >= durs[0] && d <= durs[durs.length - 1]) g += '<path d="M' + X(d).toFixed(1) + ' ' + pt + 'V' + (Hh - pb) + '" stroke="#ccc" stroke-width=".6"/><text x="' + X(d).toFixed(1) + '" y="' + (Hh - pb + 13) + '" text-anchor="middle" fill="#333">' + l + '</text>';
    for (let e = Math.round(ly0 / Math.LN10); e <= Math.round(ly1 / Math.LN10); e++) for (const m of [1, 2, 5]) { const v = m * Math.pow(10, e); if (Math.log(v) < ly0 - 1e-9 || Math.log(v) > ly1 + 1e-9) continue; g += '<path d="M' + pl + ' ' + Y(v).toFixed(1) + 'H' + (W - pr) + '" stroke="' + (m === 1 ? '#bbb' : '#e2e2e2') + '" stroke-width=".6"/><text x="' + (pl - 5) + '" y="' + (Y(v) + 3.5).toFixed(1) + '" text-anchor="end" fill="#333">' + (v < 1 ? v : v.toLocaleString('en-AU')) + '</text>'; }
    const labs = []; A.forEach((a, i) => { const p = durs.map((d, k) => [d, t.depth[k][ai(a)]]).filter(q => q[1] > 0); if (p.length < 2) return; g += '<path d="M' + p.map(q => X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1)).join('L') + '" fill="none" stroke="#111" stroke-width="1.4"' + (dash[i] ? ' stroke-dasharray="' + dash[i] + '"' : '') + '/>';
      const q = p[p.length - 1]; labs.push({ x: X(q[0]) + 5, y: Y(q[1]) + 3.5, t: aepS(a), dash: dash[i] }); });
    labs.sort((p, q) => p.y - q.y); for (let i = 1; i < labs.length; i++) labs[i].y = Math.max(labs[i].y, labs[i - 1].y + 12);
    const top = pt + 8; if (labs.length && labs[0].y < top) { labs[0].y = top; for (let i = 1; i < labs.length; i++) labs[i].y = Math.max(labs[i].y, labs[i - 1].y + 12); }
    for (const l of labs) g += '<path d="M' + l.x.toFixed(1) + ' ' + (l.y - 3.5).toFixed(1) + 'h14" stroke="#111" stroke-width="1.4"' + (l.dash ? ' stroke-dasharray="' + l.dash + '"' : '') + '/><text x="' + (l.x + 17).toFixed(1) + '" y="' + l.y.toFixed(1) + '" fill="#111">' + esc(l.t) + '</text>';
    return g + '<path d="M' + pl + ' ' + pt + 'V' + (Hh - pb) + 'H' + (W - pr) + '" fill="none" stroke="#111" stroke-width=".9"/><text x="' + ((pl + W - pr) / 2) + '" y="' + (Hh - 6) + '" text-anchor="middle" fill="#111">Duration</text><text transform="translate(13 ' + ((pt + Hh - pb) / 2) + ') rotate(-90)" text-anchor="middle" fill="#111">Rainfall depth (mm)</text></svg>';
  }

  // what the download is about: { H (parsed), set, place { label, address, lotplan, lat, lon }, zips { point, areal }, missing [layer], relay, when, made, aerial (picture or null), aerialWhy, files [{ name }] }
  function facts(o) {
    const H = o.H, T = C.ifdTables(H), def = T.find(t => t.group === 'RECIFD') || T[0] || null, tp = C.kv(C.find(H, 'TP')), atp = C.kv(C.find(H, 'ATP')), L = C.kv(C.find(H, 'LOSSES')), arf = C.kv(C.find(H, 'LONGARF')), rr = C.kv(C.find(H, 'RIVREG'));
    const acc = (def && def.meta && def.meta['Time Accessed']) || ((C.find(H, 'TP') || {}).meta || {})['Time Accessed'] || '';
    return { T, def, tp, atp, L, arf, rr, acc };
  }

  function html(o) {
    const H = o.H, p = o.place, F = facts(o), all = o.set === 'all', EN = C.tmFwd(p.lat, p.lon), out = [];
    const T = (head, rows, cls) => '<table' + (cls ? ' class="' + cls + '"' : '') + '>' + (head ? '<thead><tr>' + head.map(h => '<th' + (/^#/.test(h) ? ' class="n"' : '') + '>' + esc(h.replace(/^#/, '')) + '</th>').join('') + '</tr></thead>' : '') + '<tbody>' + rows.filter(Boolean).map(r => '<tr>' + r.map((c, i) => '<td' + (head && /^#/.test(head[i] || '') ? ' class="n"' : '') + '>' + (c && c.html != null ? c.html : esc(c)) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    const KV = rows => T(null, rows, 'kv'), link = (label, url) => ({ html: '<a href="' + esc(url) + '">' + esc(label) + '</a><div class="url">' + esc(url) + '</div>' });
    out.push('<div class="brand">RAIN<span>DOWN</span></div><h1>Design rainfall</h1><p class="lead">' + esc(p.label) + '</p>',
      KV([['Place', Math.abs(p.lat).toFixed(5) + '°S, ' + p.lon.toFixed(5) + '°E (GDA2020) · MGA zone ' + EN[2] + ': ' + n(EN[0], 0) + ' E, ' + n(EN[1], 0) + ' N'], p.address ? ['Address', p.address] : null, p.lotplan ? ['Lot on plan', p.lotplan] : null,
        ['What was downloaded', all ? 'All the rainfall data the ARR Data Hub has for the point' : 'The IFD tables only (design rainfall depths)'], ['ARR Data Hub', (H.version ? 'version ' + H.version : 'version not stated') + (F.acc ? ', answered ' + F.acc : '')],
        ['Made', o.when.toLocaleString('en-AU', { dateStyle: 'long', timeStyle: 'short' }) + ' with ' + o.made]]));
    if (o.missing && o.missing.length) out.push('<div class="warn"><b>Not included:</b> ' + esc(o.missing.map(k => C.LAYERS[k].name).join('; ')) + '. ' + esc(o.missingWhy || '') + '</div>');
    for (const k of ['point', 'areal']) { const z = o.zips && o.zips[k]; if (z && z.error) out.push('<div class="warn"><b>The ' + k + ' temporal patterns file did not come</b> (' + esc(z.error) + '). It can be downloaded from the Data Hub: <a href="' + esc(z.url) + '">' + esc(z.url) + '</a></div>'); }
    out.push('<div class="fig"><figure>' + ausMap(p.lat, p.lon) + '<figcaption>The point in Australia. Coast: Natural Earth.</figcaption></figure><figure>' + (o.aerial ? aerialFig(o.aerial) + '<figcaption>The point on the Queensland aerial, ' + (o.aerial.across >= 1000 ? +(o.aerial.across / 1000).toFixed(1) + ' km' : Math.round(o.aerial.across) + ' m') + ' across. © State of Queensland, CC BY 4.0.</figcaption>' : '<p class="cap">No close-up aerial: ' + esc(o.aerialWhy || 'none for this place') + '.</p>') + '</figure></div>');
    // IFD
    out.push('<h2>Design rainfall (IFD)</h2>');
    if (F.T.length) {
      out.push('<p>Depths in mm. The tables differ: check which one the council or the job asks for. Every table is in the download as depths and as intensities.</p>',
        T(['Table', 'Group', '#1 h, 10%', '#1 h, 1%', '#24 h, 10%', '#24 h, 1%'], F.T.map(t => [t.name, t.groupName, n(C.depthAt(t, 60, 10), 1), n(C.depthAt(t, 60, 1), 1), n(C.depthAt(t, 1440, 10), 1), n(C.depthAt(t, 1440, 1), 1)]), F.T.length > 8 ? 'small' : ''));
      if (F.def) { const m = F.def.meta || {}; out.push('<h3>' + esc(F.def.name) + '</h3>', '<div class="fig"><figure>' + chart(F.def) + '<figcaption>Depth against duration for ' + esc(F.def.name) + (m.Datasets ? ' (' + esc(m.Datasets) + ')' : '') + '.</figcaption></figure></div>'); }
    } else out.push('<div class="warn">No IFD table came back.</div>');
    if (all) {
      out.push('<h2>Storm and losses</h2>', KV([
        ['Temporal patterns (point)', F.tp.code ? F.tp.Label + ' (' + F.tp.code + ')' + ((o.zips && o.zips.point && o.zips.point.bytes) ? ': ' + o.zips.point.name + ' is in the download' : '') : 'none came back'],
        ['Temporal patterns (areal)', F.atp.code ? (F.atp.arealabel || F.atp.Label || '') + ' (' + F.atp.code + ')' + ((o.zips && o.zips.areal && o.zips.areal.bytes) ? ': ' + o.zips.areal.name + ' is in the download' : '') : 'none came back'],
        ['Storm losses', F.L['Storm Initial Losses (mm)'] ? 'IL ' + F.L['Storm Initial Losses (mm)'] + ' mm, CL ' + F.L['Storm Continuing Losses (mm/h)'] + ' mm/h' + (((C.find(H, 'LOSSES') || {}).meta || {}).Note ? '. ' + C.find(H, 'LOSSES').meta.Note : '') : 'none came back'],
        ['ARF parameters', F.arf.Zone ? F.arf.Zone + ': ' + Object.keys(F.arf).filter(k => k !== 'Zone').map(k => k + ' = ' + F.arf[k]).join(', ') : 'none came back'],
        ['River region', F.rr['River Name'] ? F.rr['River Name'] + ' (' + (F.rr.Division || '') + ', number ' + (F.rr['River Number'] || '') + ')' : 'none came back']]));
      const CL = C.find(H, 'CCADJLOSSES'); if (CL && CL.lines.length > 2) { const rows = CL.lines.map(l => l.split(',')), hi = rows.findIndex(r => r.length > 2); if (hi >= 0) out.push('<h3>Climate change adjusted losses</h3>', T(rows[hi], rows.slice(hi + 1).filter(r => r.length === rows[hi].length))); }
      const pre = C.find(H, 'PREBURST'); if (pre && C.isPre(pre)) { const P = C.preTable(pre); out.push('<h3>Median pre-burst depths (mm) and ratios</h3>', T(['Duration'].concat(P.aeps.map(a => '#' + aepS(a))), P.rows.map(r => [durS(r.min)].concat(r.cells.map(c => c[0] + ' (' + c[1] + ')'))), 'small'), '<p class="cap">' + esc((pre.meta || {}).Note || '') + ' The 10%, 25%, 75% and 90% pre-burst tables are in the download.</p>'); }
      const ssp = H.blocks.filter(b => b.group === 'CCF' && /^SSP/i.test(b.tag) && b.lines.length > 1);
      if (ssp.length) { const hd = ssp[0].lines[0].split(','), years = ['2030', '2050', '2090']; out.push('<h3>Climate change factors (rainfall, under 1 hour)</h3>', T(['Scenario'].concat(years.map(y => '#' + y)), ssp.map(b => { const m = new Map(b.lines.slice(1).map(l => { const c = l.split(','); return [c[0].trim(), c[1]]; })); return [b.tag].concat(years.map(y => m.get(y) || '')); })),
        '<p class="cap">The factor for durations of ' + esc(hd[1] || '') + '; every duration, the loss factors and the temperature changes are in the download.' + (((C.find(H, 'CCF') || {}).meta || {}).Version ? ' Version ' + esc(C.find(H, 'CCF').meta.Version) + '.' : '') + '</p>'); }
    }
    // DRAINS
    const dr = o.files.filter(f => /^DRAINS\//.test(f.name)).map(f => f.name.slice(7));
    out.push('<h2>For DRAINS</h2>', '<p>The DRAINS folder holds the files its hydrology import reads, named and laid out as it knows them.</p>', T(['File', 'For'], [
      ['Storm_Losses.txt', dr.includes('Storm_Losses.txt') ? 'Storm losses and median pre-burst (ARR Data Hub file)' : 'not in this download' + (all ? ': the losses or pre-burst did not come' : ' (all rainfall data only)')],
      ['Temporal_Patterns.zip', dr.includes('Temporal_Patterns.zip') ? 'The point temporal patterns for the region' : 'not in this download' + (all ? ': the patterns file did not come' : ' (all rainfall data only)')],
      ...(dr.filter(n => /\.csv$/i.test(n) && n !== 'IFD_coefficients.csv').map(n => [n, 'BoM 2016 design rainfall depths, as saved from the Bureau\'s page'])),
      dr.includes('IFD_coefficients_fitted.csv') ? ['IFD_coefficients_fitted.csv', 'Coefficients C0 to C6 for 63.2%, 0.5EY, 0.2EY, 10%, 5%, 2% and 1%, fitted by Raindown to the BoM 2016 depths: ' + C.FIT_NOTE + '. Not BoM\'s published numbers; BoM\'s own can be pasted into Raindown instead.']
        : ['IFD_coefficients.csv', dr.includes('IFD_coefficients.csv') ? 'BoM coefficients C0 to C6 for 63.2%, 0.5EY, 0.2EY, 10%, 5%, 2% and 1%, as pasted from the BoM page' + (o.coef && o.coef.missing.length ? ' (missing: ' + o.coef.missing.join(', ') + ')' : '') : 'not in this download']]));
    if (!dr.some(n => /^2016_/.test(n))) out.push('<p class="cap">The BoM IFD files come from the Bureau\'s own page (its site may not be read automatically): <a href="' + esc(C.bomPage(p.lat, p.lon)) + '">the BoM design rainfall page for this point</a>.</p>');
    if (o.coef && o.coef.missing.length < 7) out.push('<h3>IFD coefficients</h3>', T(o.coef.rows[0].map((h, i) => i ? '#' + h : h), o.coef.rows.slice(1), 'small'), '<p class="cap">Depth (mm) = e^(C0 + C1 ln T + C2 (ln T)² + … + C6 (ln T)⁶), T the duration in minutes. 0.5EY and 0.2EY are the very frequent design rainfall coefficients. ' + (o.coef.fitted ? 'Fitted by Raindown to the ' + esc(o.coef.table || 'BoM IFD') + ' depths from the Data Hub (5 minutes to 7 days, weighted by their rounding; reproduces them within ' + (o.coef.worst * 100).toFixed(2) + '%): ' + esc(C.FIT_NOTE) + '. The digits differ from BoM\'s even where the curves agree.' : 'BoM\'s own, as pasted from its page.') + '</p>');
    // files and sources
    out.push('<h2>In the download</h2>', T(['File', '#Size'], o.files.map(f => [f.name, f.size == null ? '' : f.size >= 1024 ? n(f.size / 1024, 0) + ' kB' : f.size + ' B']), 'small'));
    const src = [['ARR Data Hub', 'Australian Rainfall and Runoff Data Hub' + (H.version ? ' ' + H.version : '') + ': ' + (all ? 'every rainfall layer' : 'the IFD layers') + ' for the point. The tables are © Commonwealth of Australia (Bureau of Meteorology and Geoscience Australia) under CC BY 4.0 where they are theirs; the enveloped, rebaselined and climate adjusted tables are the Data Hub\'s adaptations', o.hubUrl],
      ['Design rainfall', 'Bureau of Meteorology 2016 design rainfall (IFD), © Commonwealth of Australia (Bureau of Meteorology), CC BY 4.0', 'http://www.bom.gov.au/water/designRainfalls/revised-ifd/'],
      ['Australian Rainfall and Runoff', 'Ball J et al. (editors) (2019). Australian Rainfall and Runoff: A Guide to Flood Estimation. © Commonwealth of Australia (Geoscience Australia), CC BY 4.0', 'https://arr.ga.gov.au/'],
      ['How it was fetched', 'Raindown asks the Data Hub through a small relay (a Cloudflare Worker) that passes the request on, so the page can read the answer; only the latitude and longitude are sent' + (o.relay ? ' (' + o.relay + ')' : ''), ''],
      ['Map of Australia', 'Natural Earth 1:50 million coastline, public domain', 'https://www.naturalearthdata.com/']];
    if (o.aerial) src.push(['Aerial photograph', 'Queensland aerial imagery © State of Queensland (Department of Resources), CC BY 4.0', 'https://spatial-img.information.qld.gov.au/arcgis/rest/services/']);
    if (p.address) src.push(['Address', p.from === 'osm' ? 'OpenStreetMap Nominatim, © OpenStreetMap contributors, ODbL' : 'Queensland address points, © State of Queensland (Department of Resources), CC BY 4.0', p.from === 'osm' ? 'https://nominatim.openstreetmap.org/' : 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/']);
    out.push('<div class="keep"><h2>Sources</h2>' + T(['What', 'Source', 'Link'], src.map(r => [r[0], r[1], r[2] ? link(r[2].replace(/^https?:\/\//, '').split(/[/?]/)[0], r[2]) : ''])) + '</div>',
      '<div class="foot"><span>' + esc(o.made) + ' · Developed by James Blyth using Claude.</span><span>' + esc(o.when.toLocaleDateString('en-AU')) + '</span></div>');
    return '<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Raindown: ' + esc(p.label) + '</title><style>' + CSS + '</style></head><body>' + out.join('\n') + '</body></html>';
  }

  // README.txt: what is in the folder, in plain words
  function readme(o) {
    const H = o.H, p = o.place, F = facts(o), all = o.set === 'all', EN = C.tmFwd(p.lat, p.lon), L = [];
    const say = s => L.push(s), wrap = s => { const w = String(s).split(' '), r = []; let line = ''; for (const x of w) { if ((line + ' ' + x).trim().length > 92) { r.push(line); line = x; } else line = (line ? line + ' ' : '') + x; } if (line) r.push(line); return r.join('\r\n'); };
    say('RAINDOWN: design rainfall from the ARR Data Hub'); say('');
    say('Place:      ' + p.label); say('            ' + Math.abs(p.lat).toFixed(5) + ' S, ' + p.lon.toFixed(5) + ' E (GDA2020); MGA zone ' + EN[2] + ' ' + Math.round(EN[0]) + ' E ' + Math.round(EN[1]) + ' N');
    if (p.lotplan) say('Lot:        ' + p.lotplan);
    say('Data:       ' + (all ? 'all the rainfall data the Data Hub has for the point' : 'the IFD tables only')); say('Data Hub:   ' + (H.version || 'version not stated') + (F.acc ? ', answered ' + F.acc : ''));
    say('Made:       ' + o.when.toLocaleString('en-AU', { dateStyle: 'long', timeStyle: 'short' }) + ', ' + o.made); say('');
    if (o.missing && o.missing.length) { say(wrap('NOT INCLUDED: ' + o.missing.map(k => C.LAYERS[k].name).join('; ') + '. ' + (o.missingWhy || ''))); say(''); }
    for (const k of ['point', 'areal']) { const z = o.zips && o.zips[k]; if (z && z.error) { say(wrap('The ' + k + ' temporal patterns file did not come (' + z.error + '). Download it from ' + z.url)); say(''); } }
    say('FILES'); say('');
    const notes = [[/^ARR Data Hub .*\.txt$/, 'The Data Hub\'s answer exactly as it came: the file DRAINS and other programs import as "ARR Data Hub" data.'],
      [/^IFD\/Default\//, 'The Data Hub\'s default IFD tables: current (2030) baseline and historical (1961-1990) baseline.'], [/^IFD\/All datasets\//, 'Every IFD dataset for the point (BoM 2016 and any regional tables).'],
      [/^IFD\/Climate change adjusted\//, 'IFD tables adjusted for climate change: 2030, 2050 and 2090 under each SSP scenario.'], [/^Pre-burst\//, 'Pre-burst rainfall: depth (mm) and ratio to the burst depth, by duration and AEP.'],
      [/^Losses\//, 'Storm initial and continuing losses (rural values: not for direct use in urban areas).'], [/^Temporal patterns\//, 'The ARR temporal patterns for the region, as the Data Hub publishes them (zip of CSV files).'],
      [/^Climate change\//, 'Climate change factors for rainfall and losses, and the temperature changes, by SSP scenario and year.'], [/^ARF/, 'Areal reduction factor parameters for the region.'], [/^River region/, 'The river region (Australian river basins).'],
      [/^Summary\.html$/, 'A printable summary: the place on a map, the key figures and the sources.'], [/^Other\//, 'Other blocks the Data Hub sent, as they came.'],
      [/^DRAINS\//, 'For DRAINS: the files its hydrology import reads, named and laid out as it knows them. Storm_Losses.txt (storm losses and median pre-burst, ARR Data Hub layout), Temporal_Patterns.zip (the point temporal patterns), the BoM IFD depth CSV files as saved from the Bureau\'s page, and the IFD coefficients C0 to C6 for 63.2%, 0.5EY, 0.2EY, 10%, 5%, 2% and 1% ready to paste into the hydrology import: IFD_coefficients.csv when BoM\'s own were pasted into Raindown, otherwise IFD_coefficients_fitted.csv, fitted by Raindown to the BoM 2016 depths (' + C.FIT_NOTE + '; not BoM\'s published numbers).']];
    const seen = new Set();
    for (const f of o.files) { const nt = notes.find(x => x[0].test(f.name)); const key = nt ? String(nt[0]) : f.name; if (nt && !seen.has(key)) { seen.add(key); say(''); say(wrap(nt[1])); } say('  ' + f.name); }
    if (!o.files.some(f => /^DRAINS\/2016_/.test(f.name))) { say(''); say(wrap('BoM IFD files for DRAINS: the Bureau does not allow its site to be read automatically, so save them from its page: ' + C.bomPage(p.lat, p.lon) + ' (Download under the depths table; Coefficients for C0 to C6; Very Frequent for 0.5EY and 0.2EY), then add them in Raindown.')); }
    say(''); say('IFD CSV files: one row per duration (minutes and hours), one column per AEP. "depths (mm)" are the Data Hub\'s figures as given;'); say('"intensities (mm per h)" are those depths divided by the duration in hours.'); say('');
    say('SOURCES AND LICENCES'); say('');
    say(wrap('Australian Rainfall and Runoff Data Hub (https://data.arr-software.org/). Asked: ' + o.hubUrl)); say('');
    say(wrap('Design rainfall: Bureau of Meteorology 2016 IFD, (c) Commonwealth of Australia (Bureau of Meteorology), CC BY 4.0. The enveloped, rebaselined and climate adjusted tables are the Data Hub\'s adaptations, not endorsed by the Bureau.')); say('');
    say(wrap('Australian Rainfall and Runoff: Ball J et al. (editors) (2019), (c) Commonwealth of Australia (Geoscience Australia), CC BY 4.0, https://arr.ga.gov.au/')); say('');
    if (p.address) { say(wrap('Address: ' + (p.from === 'osm' ? 'OpenStreetMap Nominatim, (c) OpenStreetMap contributors, ODbL.' : 'Queensland address points, (c) State of Queensland (Department of Resources), CC BY 4.0.'))); say(''); }
    say(wrap('Raindown asks the Data Hub through a small relay (a Cloudflare Worker); only the latitude and longitude are sent. Check every figure against what the council or the job asks for: no warranty is given.')); say('');
    say(o.made + '. Developed by James Blyth using Claude.');
    return L.join('\r\n') + '\r\n';
  }

  const api = { html, readme, ausMap, chart, facts };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RaindownSummary = api;
})(typeof window !== 'undefined' ? window : globalThis);
