// Scrape in headless Chrome with surfaces and trucks: an existing surface (LandXML) and a design surface (DXF) on MGA, the line on the map and on
// the plan, a local-coordinates points surface drawn on its plan, a DWG through LibreDWG (served over http), the refuse vehicle and the semi-trailer.
// NODE_PATH=<playwright> node scrape/tests/ui_surface_test.js
const assert = require('assert'), fs = require('fs'), path = require('path'), http = require('http'), { open } = require('../../shared/tests/harness.js'), C = require('../../shared/ifd-core.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok ' + m); };
const LA = [-27.47, 153.02], LB = [-27.47, 153.0202], EA = C.tmFwd(LA[0], LA[1], 56), EB = C.tmFwd(LB[0], LB[1], 56);
const dir = [(EB[0] - EA[0]), (EB[1] - EA[1])], LEN = Math.hypot(...dir), ux = dir[0] / LEN, uy = dir[1] / LEN;
// along the line: s; across it: t. The existing ground rises 6% along the line; the design: 2.5% for 5 m, 15% to 15 m, then 2%
const exZ = (s, t) => 10 + 0.06 * s + 0.01 * t, deZ = s => s <= 5 ? 10 + 0.025 * s : s <= 15 ? 10.125 + 0.15 * (s - 5) : 11.625 + 0.02 * (s - 15);
const at = (s, t) => [EA[0] + ux * s - uy * t, EA[1] + uy * s + ux * t];
const S_STEPS = [-2, 0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 15, 16, 18, 20, 22], T_STEPS = [-4, -2, 0, 2, 4];
function tin(fz) { const P = [], F = []; for (const t of T_STEPS) for (const s of S_STEPS) { const [e, nn] = at(s, t); P.push([e, nn, fz(s, t)]); } const W = S_STEPS.length; for (let j = 0; j < T_STEPS.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; F.push([a, a + 1, a + W + 1], [a, a + W + 1, a + W]); } return { P, F }; }
const ex = tin(exZ), de = tin(s => deZ(s));
const xml = '<?xml version="1.0"?><LandXML><Surfaces><Surface name="EG"><Definition surfType="TIN"><Pnts>' + ex.P.map((p, k) => '<P id="' + (k + 1) + '">' + p[1].toFixed(4) + ' ' + p[0].toFixed(4) + ' ' + p[2].toFixed(4) + '</P>').join('') + '</Pnts><Faces>' + ex.F.map(f => '<F>' + f.map(k => k + 1).join(' ') + '</F>').join('') + '</Faces></Definition></Surface></Surfaces></LandXML>';
const pr = (c, v) => c + '\n' + v + '\n', dxf = pr(0, 'SECTION') + pr(2, 'ENTITIES') + de.F.map(f => pr(0, '3DFACE') + pr(8, 'FSL') + [0, 1, 2, 2].map((k, m) => pr(10 + m, de.P[f[k]][0].toFixed(4)) + pr(20 + m, de.P[f[k]][1].toFixed(4)) + pr(30 + m, de.P[f[k]][2].toFixed(4))).join('')).join('') + pr(0, 'ENDSEC') + pr(0, 'EOF');
const LOT = [[-27.4702, 153.02005], [-27.4702, 153.0203], [-27.4698, 153.0203], [-27.4698, 153.02005], [-27.4702, 153.02005]];
function route(u, log) {
  if (u.hostname === 'spatial-img.information.qld.gov.au') { log.dem = (log.dem || 0) + 1; return { body: JSON.stringify({ samples: [] }) }; }
  if (u.hostname === 'spatial-gis.information.qld.gov.au' && /\/120\/query/.test(u.pathname)) { log.cad = (log.cad || 0) + 1; const sr = u.searchParams.get('outSR'); return { body: JSON.stringify({ features: [{ attributes: { lotplan: '12RP34567' }, geometry: { rings: [LOT.map(([la, lo]) => sr === '4326' ? [lo, la] : C.tmFwd(la, lo, 56).slice(0, 2))] } }] }) }; }
  return null;
}
const pick = async (page, k, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-sf="' + k + '"]')]); await fc.setFiles(file); };
(async () => {
  // served over http, so the DWG reader can be fetched from the shared folder
  const root = path.join(__dirname, '..', '..'), srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': /\.js$/.test(f) ? 'text/javascript' : /\.html$/.test(f) ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const { browser, page, errs, log } = await open('scrape', { route, http: base, viewport: { width: 1440, height: 1500 } });
  await page.evaluate(() => { localStorage.clear(); window.__scrape.load({ P: Object.assign(JSON.parse(JSON.stringify(window.__scrape.P)), { pts: [{ ch: 0, rl: '', note: '' }, { ch: '', rl: '', note: '' }] }) }); });
  // the existing surface: LandXML on MGA zone 56
  await pick(page, 'ex', { name: 'EG.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) });
  await page.waitForFunction(() => /triangles/.test(document.getElementById('sfExInfo').innerText));
  ok(await page.$eval('#sfMGA', e => e.checked) && await page.$eval('#sfZone', e => e.value) === '56' && !(await page.$eval('#planWrap', e => e.hidden)), 'LandXML read, seen to be on MGA zone 56, its plan shown');
  ok(await page.$$eval('.leaflet-overlay-pane path', a => a.length) >= 1, 'its outline on the map');
  // the line on the map: the ground from the surface, the boundary from the cadastre, no LiDAR
  await page.evaluate(([a, b]) => window.__scrape.setLine(a, b), [LA, LB]);
  await page.waitForFunction(() => window.__scrape.P.cad && window.__scrape.P.ground && window.__scrape.P.ground.from === 'surface');
  let P = await page.evaluate(() => JSON.parse(JSON.stringify(window.__scrape.P)));
  ok(!log.dem && log.cad >= 1, 'with an existing surface the LiDAR is not asked; the cadastre is');
  ok(Math.abs(P.line.A[0] - EA[0]) < 0.01 && Math.abs(P.line.B[1] - EB[1]) < 0.01 && P.line.zone === 56, 'the map\'s line on the grid (zone 56)');
  ok(P.ground.pts.every(q => Math.abs(q.rl - exZ(q.ch, 0)) < 0.002), 'the ground cut from the existing surface along the line');
  ok(Math.abs(P.ground.pts[P.ground.pts.length - 1].ch - LEN) < 0.01, 'the whole line');
  // the design surface: DXF 3D faces; the design points follow it (the table was empty)
  await pick(page, 'de', { name: 'FSL.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf) });
  await page.waitForFunction(() => window.__scrape.P.designSurf && window.__scrape.P.pts.length > 2);
  P = await page.evaluate(() => JSON.parse(JSON.stringify(window.__scrape.P)));
  ok(P.pts.length === 4 && P.pts.every(q => Math.abs(q.rl - deZ(q.ch)) < 0.003), 'the design from the design surface: 4 points (the ends and the breaks at 5 and 15 m), on the surface (' + P.pts.map(q => q.ch.toFixed(2)).join(', ') + ')');
  ok(!(await page.$eval('#fromDesign', e => e.hidden)), 'Design from the surface offered');
  await page.waitForTimeout(400); const tbl = await page.$eval('#pts', e => e.innerText); ok(/15\.00%\s*1:6\.7/.test(tbl), 'its 15% grade in the table');
  // the line moved on the plan (typed ends): the map follows, both surfaces cut again
  await page.evaluate(([A, B]) => window.__scrape.setGridLine(A, B), [at(0, 1), at(18, 1)]);
  await page.waitForTimeout(400); P = await page.evaluate(() => JSON.parse(JSON.stringify(window.__scrape.P)));
  ok(Math.abs(P.ground.pts[0].rl - exZ(0, 1)) < 0.002 && Math.abs(P.pts[P.pts.length - 1].ch - 18) < 0.01, 'moved 1 m across and shortened to 18 m: ground and design cut again');
  ok(Math.abs(+(await page.$eval('#lnBE', e => e.value)) - at(18, 1)[0]) < 0.002, 'its ends in the boxes');
  const LL = await page.evaluate(() => { const l = window.__scrape.LN; return [l.a.lat, l.a.lng, l.b.lat, l.b.lng]; }), back = C.tmFwd(LL[2], LL[3], 56);
  ok(Math.hypot(back[0] - at(18, 1)[0], back[1] - at(18, 1)[1]) < 0.001, 'the map\'s line follows (MGA to latitude and longitude and back within a millimetre)');
  // a point changed by hand: the design stops following the surface
  await page.fill('#pts tr[data-i="2"] [data-f="rl"]', '10.5'); await page.waitForTimeout(250);
  ok(await page.evaluate(() => !window.__scrape.P.designSurf) && /Changed by hand/.test(await page.$eval('#ptsMsg', e => e.innerText)), 'a point changed by hand: the design stops following');
  await page.click('#fromDesign'); await page.waitForTimeout(250); ok(await page.evaluate(() => window.__scrape.P.designSurf), 'Design from the surface takes it again');
  // the refuse vehicle on the Council's service vehicle rules
  await page.selectOption('#rule', 'bccSvc'); await page.waitForTimeout(500);
  ok(await page.$eval('#veh', e => e.value) === 'RCV', 'BCC service vehicles: the refuse vehicle');
  let sum = await page.$eval('#out .sum', e => e.innerText); ok(/Refuse vehicle, nose into the property/.test(sum), 'the cards name it');
  ok(/15\.0% \(1:6\.7\) is steeper than 5% for the first 6 m/.test(await page.$eval('#out ul.fails', e => e.innerText)) && /within|5% in any 10\.3 m/.test(await page.$eval('#out ul.fails', e => e.innerText)), 'the 15% grade over the Council\'s limits, the changes over 5% in 10.3 m');
  ok(await page.$$eval('#ls svg circle[fill="#fff"]', a => a.length) === 3, 'the long section draws its three axles');
  // the semi-trailer
  await page.selectOption('#rule', 'as2Av'); await page.waitForTimeout(700);
  ok(await page.$eval('#veh', e => e.value) === 'AV', 'AS 2890.2 articulated: the 19 m semi-trailer');
  sum = await page.$eval('#out .sum', e => e.innerText); ok(/fifth wheel/.test(sum) && /19 m semi-trailer, nose to the road/.test(sum), 'the cards give the fifth wheel\'s pitch');
  ok(/under the trailer/.test(await page.$eval('#now', e => e.innerText)), 'the trailer\'s clearance shown');
  ok(await page.$$eval('#ls svg path[fill="#a4532c"]', a => a.length) === 2, 'the prime mover and the trailer drawn');
  ok(await page.$$eval('#trace svg path[stroke-dasharray="7 3"]', a => a.length) === 1, 'the trailer\'s clearance traced (dashed)');
  await page.click('#vehDims summary'); ok(await page.$$eval('#vehBox [data-v]', a => a.length) === 16, 'its sixteen dimensions');
  await page.fill('[data-v="pl"]', '3'); await page.waitForTimeout(600);
  ok(/pitches .* on the fifth wheel \(limit 3°\)/.test(await page.$eval('#out ul.fails', e => e.innerText)), 'a 3° fifth wheel limit: over it, said so');
  await page.evaluate(() => window.__scrape.report()); const rep = await page.$eval('#report', e => e.innerText);
  ok(/Existing surface EG \(EG\.xml\)/.test(rep) && /design surface/.test(rep) && /MGA2020 zone 56/.test(rep) && /Semi-trailer: 9\.5 m/.test(rep), 'the report: the surfaces, the line and the vehicle');
  // a DWG: LibreDWG's test drawing, read through the reader fetched from the shared folder
  await pick(page, 'de', { name: 'entities-3d.dwg', mimeType: 'application/acad', buffer: fs.readFileSync(path.join(__dirname, 'fixtures', 'libredwg-entities-3d.dwg')) });
  await page.waitForFunction(() => /triangles|Could not/.test(document.getElementById('sfDeInfo').innerText), null, { timeout: 30000 });
  ok(/2 triangles/.test(await page.$eval('#sfDeInfo', e => e.innerText)), 'a DWG read in the page: ' + (await page.$eval('#sfDeInfo', e => e.innerText)).slice(0, 80));
  ok(await page.evaluate(() => !!window.DwgBridge && window.DwgBridge.hasEngine()), 'the Civil 3D reader was fetched from the shared folder first (this drawing has no Civil 3D surface, so its 3D faces were read)');
  // clear both, then a points file on local coordinates, the line drawn on its plan
  await page.click('[data-sfclear="de"]'); await page.click('[data-sfclear="ex"]'); await page.click('#clearLine'); await page.waitForTimeout(200);
  ok(await page.$eval('#planWrap', e => e.hidden), 'surfaces cleared: no plan');
  const loc = []; let k = 1; for (let x = 0; x <= 30; x += 2) for (let y = 0; y <= 10; y += 2) loc.push([k++, 1000 + x, 5000 + y, (20 + 0.1 * x).toFixed(3)].join(','));
  await pick(page, 'ex', { name: 'local.csv', mimeType: 'text/csv', buffer: Buffer.from(loc.join('\n')) });
  await page.waitForFunction(() => /triangles/.test(document.getElementById('sfExInfo').innerText));
  ok(!(await page.$eval('#sfMGA', e => e.checked)) && /point, x y z/.test(await page.$eval('#sfExInfo', e => e.innerText)), 'local coordinates: not MGA; the points triangulated');
  await page.click('#pvDraw'); await page.$eval('#plan', e => e.scrollIntoView({ block: 'center' })); const box = await page.$eval('#plan', e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  const w2s = await page.evaluate(([e, nn]) => { const p = window.__scrape.PV, r = document.getElementById('plan').getBoundingClientRect(); return [r.width / 2 + (e - p.cx) * p.s, r.height / 2 - (nn - p.cy) * p.s]; }, [1004, 5005]);
  const w2s2 = await page.evaluate(([e, nn]) => { const p = window.__scrape.PV, r = document.getElementById('plan').getBoundingClientRect(); return [r.width / 2 + (e - p.cx) * p.s, r.height / 2 - (nn - p.cy) * p.s]; }, [1026, 5005]);
  await page.mouse.click(box[0] + w2s[0], box[1] + w2s[1]); await page.mouse.click(box[0] + w2s2[0], box[1] + w2s2[1]); await page.waitForTimeout(300);
  P = await page.evaluate(() => JSON.parse(JSON.stringify(window.__scrape.P)));
  ok(P.line && P.line.zone == null && Math.abs(P.line.A[0] - 1004) < 0.3 && Math.abs(P.line.B[0] - 1026) < 0.3, 'drawn on the plan: a line on the surface\'s own coordinates');
  ok(P.ground && P.ground.from === 'surface' && P.ground.pts.every(q => Math.abs(q.rl - (20 + 0.1 * (P.line.A[0] - 1000 + q.ch * (P.line.B[0] - P.line.A[0]) / Math.hypot(P.line.B[0] - P.line.A[0], P.line.B[1] - P.line.A[1])))) < 0.01), 'and the ground cut along it');
  ok(await page.evaluate(() => !window.__scrape.LN.a), 'no line on the map (not MGA)');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await page.screenshot({ path: '/tmp/surf_ui.png', fullPage: true });
  await browser.close(); srv.close(); console.log('ui surfaces: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
