// Scrape in headless Chrome: draw the line, LiDAR levels and the lot from canned answers, then the checks, transitions, CSV, save/open and print.
// NODE_PATH=<playwright> node scrape/tests/ui_test.js
const assert = require('assert'), fs = require('fs'), path = require('path'), { open } = require('../../shared/tests/harness.js'), C = require('../../shared/ifd-core.js');
const A = [-27.47, 153.02], B = [-27.47, 153.0202], E0 = 153.02005, LOT = [[-27.4702, E0], [-27.4702, 153.0203], [-27.4698, 153.0203], [-27.4698, E0], [-27.4702, E0]];
const ground = ch => ch < 5 ? 10 + 0.08 * ch : 10.4 + 0.18 * (ch - 5);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok ' + m); };
function route(u, log) {
  if (u.hostname === 'spatial-img.information.qld.gov.au' && /getSamples/.test(u.pathname)) {
    log.dem = (log.dem || 0) + 1; if (log.demDown) return 'abort';
    const q = u.searchParams, g = JSON.parse(q.get('geometry')), [[a, b]] = g.paths, sd = +q.get('sampleDistance'), L = Math.hypot(b[0] - a[0], b[1] - a[1]); log.wkid = g.spatialReference.wkid; log.sd = sd;
    const samples = []; for (let t = 0; t < L - 1e-9; t += sd) samples.push({ location: { x: a[0] + (b[0] - a[0]) * t / L, y: a[1] + (b[1] - a[1]) * t / L, spatialReference: { wkid: log.wkid } }, locationId: 0, value: ground(t).toFixed(3), rasterId: 77, resolution: 1 });
    return { body: JSON.stringify({ samples }) };
  }
  if (u.hostname === 'spatial-img.information.qld.gov.au' && /query/.test(u.pathname)) return { body: JSON.stringify({ features: [{ attributes: { name: 'Brisbane_2019_Prj', year: 2019, title: 'Queensland LiDAR Data - Brisbane 2019 Project', res_value: 1 } }] }) };
  if (u.hostname === 'spatial-gis.information.qld.gov.au' && /\/120\/query/.test(u.pathname)) {
    const sr = u.searchParams.get('outSR'), ring = LOT.map(([la, lo]) => sr === '4326' ? [lo, la] : C.tmFwd(la, lo, 56).slice(0, 2));
    return { body: JSON.stringify({ features: [{ attributes: { lotplan: '12RP34567', locality: 'Testville' }, geometry: { rings: [ring] } }] }) };
  }
  return null;
}
(async () => {
  const { browser, page, errs, log } = await open('scrape', { route });
  await page.evaluate(([a, b]) => window.__scrape.setLine(a, b), [A, B]);
  await page.waitForFunction(() => /State LiDAR/.test(document.getElementById('groundInfo').innerText), null, { timeout: 8000 });
  const len = C.tmFwd(A[0], A[1], 56), lb = C.tmFwd(B[0], B[1], 56), L = Math.hypot(lb[0] - len[0], lb[1] - len[1]), Lb = Math.hypot(C.tmFwd(A[0], E0, 56)[0] - len[0], C.tmFwd(A[0], E0, 56)[1] - len[1]);
  ok(log.wkid === 7856 && log.dem === 1, 'the LiDAR asked in MGA zone 56 (7856), once');
  const P = await page.evaluate(() => JSON.parse(JSON.stringify(window.__scrape.P)));
  ok(Math.abs(P.ground.len - L) < 0.01 && Math.abs(P.ground.pts[P.ground.pts.length - 1].ch - L) < 0.01, 'the ground runs the length of the line (' + L.toFixed(2) + ' m)');
  ok(P.ground.pts.every(q => Math.abs(q.rl - ground(q.ch)) < 0.01 || Math.abs(q.ch - 5) < 0.3), 'the levels sit on the ground at their chainages');
  ok(Math.abs(P.bnd - Lb) < 0.02 && P.cad.lot === '12RP34567', 'the boundary where the line enters the lot: ch ' + P.bnd + ' (' + Lb.toFixed(2) + ')');
  ok(await page.$eval('#bnd', e => +e.value) === P.bnd, 'and in the boundary box');
  ok(await page.$$eval('.leaflet-overlay-pane path', a => a.length) >= 2, 'the line and the lot on the map');
  // start from the ground: three points, the boundary between
  await page.click('#fromGround'); await page.waitForTimeout(400);
  let pts = await page.evaluate(() => window.__scrape.P.pts);
  ok(pts.length === 3 && pts[1].note === 'Property boundary' && Math.abs(pts[1].rl - ground(Lb)) < 0.02, 'start from the ground: road, boundary, garage on the ground');
  ok(await page.$eval('#out .sum', e => /Changes of grade\s*1 too sharp/.test(e.innerText)), 'the 10% change at the boundary is over 1:12');
  ok(await page.$eval('#out ul.fails', e => /change of grade at a dip/.test(e.innerText)), 'listed as a dip');
  // the ground and depth columns
  ok(await page.$eval('#pts tr[data-i="1"] [data-dp]', e => /^\+?0[.,]000$|^[+−-]?0\.00\d$/.test(e.innerText.trim())), 'depth to the ground about nil');
  // transitions
  await page.click('#fix'); await page.waitForTimeout(400);
  pts = await page.evaluate(() => window.__scrape.P.pts);
  ok(pts.length === 4 && /Transitions/.test(await page.$eval('#ptsMsg', e => e.innerText)), 'one transition at the boundary (10% → one 1 m grade)');
  ok(await page.$eval('#out .sum', e => /Changes of grade\s*All within/.test(e.innerText)), 'then every change within');
  // a sharp crest that scrapes: make the garage end flat after a steep run
  await page.evaluate(() => { const S = window.__scrape; S.P.pts = [{ ch: 0, rl: 10, note: 'road' }, { ch: 6, rl: 10, note: '' }, { ch: 10, rl: 11, note: '' }, { ch: 14, rl: 11, note: 'garage' }]; S.P.bnd = 3; S.load({ P: S.P }); });
  await page.waitForTimeout(400);
  const s1 = await page.$eval('#out .sum', e => e.innerText);
  ok(/Scrapes/.test(s1), 'a bare 25% ramp: the car scrapes');
  ok(await page.$eval('#ls svg', e => e.querySelectorAll('circle').length >= 6), 'the long section with the car on it');
  ok(await page.$eval('#trace svg path', e => e.getAttribute('d').length > 100), 'the clearance trace drawn');
  const now1 = await page.$eval('#now', e => e.innerText); ok(/scrapes/.test(now1), 'the car shown at the tightest spot: ' + now1.replace(/\s+/g, ' '));
  await page.$eval('#pos', e => { e.value = 0; e.dispatchEvent(new Event('input')); }); await page.waitForTimeout(100);
  ok(!/scrapes/.test(await page.$eval('#now', e => e.innerText)), 'moved to the road: clear');
  await page.click('#noseTabs [data-n="-1"]'); await page.waitForTimeout(150);
  ok(/back \d|back <b>/.test(await page.$eval('#now', e => e.innerText)) && await page.evaluate(() => window.__scrape.P.nose) === -1, 'nose out');
  // add by grade
  await page.fill('#addLen', '3'); await page.fill('#addG', '-2'); await page.click('#addSeg'); await page.waitForTimeout(300);
  pts = await page.evaluate(() => window.__scrape.P.pts); ok(pts.length === 5 && Math.abs(pts[4].rl - 10.94) < 1e-6 && pts[4].ch === 17, 'add 3 m at −2%: ch 17, RL 10.94');
  // paste
  await page.click('#pastePts'); await page.fill('#pasteIn', 'ch\tRL\n0\t20.000\tKerb\n3\t20.15\n8\t21.4\n12\t21.5 garage'); await page.dispatchEvent('#pasteIn', 'input');
  ok(/4 points read/.test(await page.$eval('#pasteMsg', e => e.innerText)), 'paste: 4 points read'); await page.click('#pasteOk'); await page.waitForTimeout(300);
  pts = await page.evaluate(() => window.__scrape.P.pts); ok(pts.length === 4 && pts[0].note === 'Kerb' && pts[3].note === 'garage', 'pasted with their notes');
  // rules: AS domestic swaps the car to B85
  await page.selectOption('#rule', 'asDom'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__scrape.P.vehKey) === 'B85' && await page.$eval('#veh', e => e.value) === 'B85', 'AS domestic: the B85 car');
  await page.fill('[data-r="summit"]', '20'); await page.waitForTimeout(300); ok(await page.$eval('#rule', e => e.value) === 'custom', 'a changed limit: custom rules');
  await page.click('#vehDims summary'); await page.fill('[data-v="c"]', '150'); await page.waitForTimeout(300);
  ok(Math.abs(await page.evaluate(() => window.__scrape.P.veh.c) - 0.15) < 1e-9 && await page.$eval('#veh', e => e.value) === 'custom', '150 mm under the body: a custom vehicle');
  // CSV
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]); const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/Chainage \(m\),Design RL \(m\)/.test(csv) && csv.split('\n').length > 10, 'CSV with the points');
  // save and open
  await page.fill('#pName', 'Test drive');
  const [sv] = await Promise.all([page.waitForEvent('download'), page.click('#save')]); const js = JSON.parse(fs.readFileSync(await sv.path(), 'utf8'));
  ok(js.tool === 'Scrape' && js.P.name === 'Test drive' && js.P.cad.lot === '12RP34567' && js.P.ground.from === 'LiDAR', 'saved with the ground and lot');
  await page.evaluate(() => { localStorage.clear(); }); await page.reload(); await page.waitForFunction(() => window.__scrape);
  await page.setInputFiles('#openFile', { name: 't.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(js)) }); await page.waitForTimeout(500);
  ok(await page.$eval('#pName', e => e.value) === 'Test drive' && await page.evaluate(() => window.__scrape.P.pts.length) === 4 && /State LiDAR/.test(await page.$eval('#groundInfo', e => e.innerText)), 'opened again');
  // kept in the browser
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('scrape.project')));   // (the harness clears it on each load, so check the store itself)
  ok(kept.P.name === 'Test drive' && kept.P.pts.length === 4, 'kept in this browser');
  // print report
  await page.evaluate(() => window.__scrape.report()); const rep = await page.$eval('#report', e => e.innerText);
  ok(/Driveway profile check/.test(rep) && /Long section/.test(rep) && /12RP34567/.test(rep) && /Method/.test(rep), 'the report');
  await page.emulateMedia({ media: 'print' }); const pdf = await page.pdf({ format: 'A4' }); ok(pdf.length > 20000, 'prints (' + Math.round(pdf.length / 1024) + ' kB)'); await page.emulateMedia({ media: 'screen' });
  // DEM down
  log.demDown = true; await page.evaluate(([a, b]) => window.__scrape.setLine(a, [b[0], b[1] + 0.00001]), [A, B]); await page.waitForTimeout(500);
  ok(/could not be read/.test(await page.$eval('#groundMsg', e => e.innerText)), 'LiDAR down: said so, paste instead');
  // outside Queensland
  await page.evaluate(() => window.__scrape.setLine([-33.87, 151.2], [-33.87, 151.2002])); await page.waitForTimeout(200);
  ok(/for Queensland/.test(await page.$eval('#groundMsg', e => e.innerText)), 'outside Queensland: paste the ground');
  // draw on the map by clicking
  await page.click('#drawBtn'); const box = await page.$eval('.leaflet-container', e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  await page.mouse.click(box[0] + box[2] * 0.3, box[1] + box[3] * 0.5); ok(/where it ends/.test(await page.$eval('#lineMsg', e => e.innerText)), 'draw: the first click is the start');
  await page.mouse.click(box[0] + box[2] * 0.7, box[1] + box[3] * 0.5); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !!window.__scrape.LN.b) && await page.$$eval('.lmark', a => a.length) === 2, 'the second the end, S and E markers');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await browser.close(); console.log('ui: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
