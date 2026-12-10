// Raindown in headless Chrome: the Data Hub and the relay (versions 1-3, run for real) from the stand-in; the address search, lots, map tiles and
// OpenStreetMap from canned answers. RELAY_HOST=arr-ifd.jamesblyth85.workers.dev NODE_PATH=/opt/npm-tools/node_modules node tests/ui_test.js [page]
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const PAGE = 'file://' + (process.argv[2] || path.join(__dirname, '..', 'index.html')), FX = '/home/claude/tests/', RHOST = process.env.RELAY_HOST || 'arr-ifd.jamesblyth85.workers.dev';
const ALL = fs.readFileSync(FX + 'capture_brisbane_all.txt', 'utf8'), ZP = fs.readFileSync(FX + 'Point_ECnorth.zip'), ZA = fs.readFileSync(FX + 'Areal_ECnorth_fixture.zip');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-'));
let n = 0, sim, where = ''; const ok = (c, m) => { assert.ok(c, where + m); n++; }, eq = (a, b, m) => { assert.deepStrictEqual(a, b, where + m); n++; };
const ADDR = [{ address: '1 George Street, Brisbane City', lotplan: '1SP123456', latitude: -27.47395, longitude: 153.02779, locality: 'Brisbane City', street_number: '1', street_name: 'George', street_type: 'Street', unit_number: null, address_status: 'P' },
  { address: '1 Georgina Street, Woolloongabba', lotplan: '2RP1', latitude: -27.49, longitude: 153.04, locality: 'Woolloongabba', street_number: '1', street_name: 'Georgina', street_type: 'Street', unit_number: null, address_status: 'P' }];
const log = { addr: [], lot: [], osm: [], nomi: [], lots: [] };

async function open(browser, opt) {
  const page = await browser.newPage({ viewport: (opt && opt.viewport) || { width: 1440, height: 900 }, acceptDownloads: true }), errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 300))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|CORS/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route(u => !/^(file|blob|data|about):/.test(u.protocol) && !['data.arr-software.org', RHOST, 'spatial-img.information.qld.gov.au'].includes(u.hostname), async r => {
    const u = new URL(r.request().url()), cors = { 'Access-Control-Allow-Origin': '*' };
    if (u.hostname === 'spatial-gis.information.qld.gov.au') {
      if (/\/0\/query$/.test(u.pathname)) { const w = u.searchParams.get('where'); log.addr.push(w); const nm = (/LIKE '([A-Z]+)%'/.exec(w) || [])[1] || ''; return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ features: ADDR.filter(a => a.street_name.toUpperCase().startsWith(nm) && /'1'/.test(w)).map(a => ({ attributes: a })) }) }); }
      if (/\/120\/query$/.test(u.pathname)) { log.lot.push(u.searchParams.get('where')); const hit = /3RP12345/.test(u.searchParams.get('where')); return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ features: hit ? [{ attributes: { lotplan: '3RP12345', locality: 'Ascot' }, geometry: { rings: [[[153.06, -27.43], [153.062, -27.43], [153.062, -27.432], [153.06, -27.432], [153.06, -27.43]]] } }] : [] }) }); }
      if (/\/export$/.test(u.pathname)) { log.lots.push(u.search); return r.fulfill({ status: 200, headers: cors, contentType: 'image/png', body: PNG }); }
    }
    if (u.hostname === 'tile.openstreetmap.org') { log.osm.push(u.pathname); return r.fulfill({ status: 200, contentType: 'image/png', body: PNG }); }
    if (u.hostname === 'nominatim.openstreetmap.org') { log.nomi.push(u.search); const hit = /collins/i.test(u.searchParams.get('q')); return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(hit ? [{ lat: '-37.8152', lon: '144.9686', display_name: '100, Collins Street, Melbourne, Victoria, 3000, Australia' }] : []) }); }
    return r.abort();
  });
  if (!(opt && opt.locked)) await page.addInitScript(() => { try { sessionStorage.setItem('raindown.open', '1'); } catch (e) {} });   // past the password screen (scenario I tests it)
  await page.goto(PAGE + ((opt && opt.query) || '')); await page.waitForFunction(() => window.__raindown && document.querySelector('.leaflet-container')); await page.waitForTimeout(200);
  return { page, errs };
}
const hub = o => { sim.set(Object.assign({ cors: false, body: ALL, zips: { 'Point_ECnorth.zip': ZP, 'Areal_ECnorth.zip': ZA } }, o)); for (const k of Object.keys(log)) log[k].length = 0; };
const pt = page => page.$eval('#pt', e => Object.fromEntries([...e.querySelectorAll('dt')].map(d => [d.textContent, d.nextElementSibling.textContent])));
const steps = page => page.$$eval('#steps li', L => L.map(l => l.className + ': ' + l.textContent.replace(/\s+/g, ' ').trim()));
const base = page => page.$eval('.layers button.on', b => b.dataset.b);
async function download(page, timeout) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: timeout || 60000 }), page.click('#dl')]); const f = path.join(tmp, dl.suggestedFilename()); await dl.saveAs(f);
  await page.waitForFunction(() => !window.__raindown.st.busy); return { name: dl.suggestedFilename(), file: f };
}
// the zip's file names, and the text of some of them (python checks every CRC)
function unzip(f, read) {
  return JSON.parse(execFileSync('python3', ['-c', 'import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({"bad": z.testzip(), "names": z.namelist(), "text": {n: z.read(n).decode("utf-8") for n in z.namelist() if any(n.endswith(r) for r in json.loads(sys.argv[2]))}, "sizes": {n: z.getinfo(n).file_size for n in z.namelist()}}))', f, JSON.stringify(read || [])]).toString());
}

(async () => {
  sim = await require(FX + 'hubsim.js').start();
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: sim.args });

  // ======================================================================== A. a Queensland address, then the IFD only
  { where = 'A: '; console.log('A: search a Queensland address, download the IFD only');
    hub({}); const { page, errs } = await open(browser);
    eq(await page.isDisabled('#dl'), true, 'nothing to download before there is a point'); eq(await base(page), 'osm', 'starts on the street map of Australia');
    await page.fill('#q', '1 George St Bris'); await page.waitForSelector('#sugg li'); eq(await page.$$eval('#sugg li', L => L.map(l => l.textContent)), ['1 George Street, Brisbane CityLot 1SP123456'], 'suggestions as you type: the rest of the address must match');
    ok(/UPPER\(street_number\)='1'/.test(log.addr[0]) && /LIKE 'GEORGE%'/.test(log.addr[0]), 'asked the State address points: ' + log.addr[0]);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForSelector('#pt dl');
    eq(await pt(page), { Address: '1 George Street, Brisbane City', 'Lot on plan': '1SP123456', Latitude: '-27.47395', Longitude: '153.02779', 'MGA zone 56': '502,746 E, 6,961,068 N', From: 'Queensland address points' }, 'the point');
    eq(await base(page), 'aer', 'Queensland: on to the aerial'); eq(await page.evaluate(() => Math.round(window.__raindown && document.querySelector('.leaflet-marker-icon') ? 1 : 0)), 1, 'the pin is on the map');
    await page.waitForTimeout(400); ok(log.lots.length > 0 && /layers=show%3A120|layers=show:120/.test(log.lots[0]) && /bboxSR=3857/.test(log.lots[0]), 'lot boundaries drawn from the cadastre');
    eq(await page.isDisabled('#dl'), false, 'ready to download');
    const D = await download(page); eq(D.name, 'Raindown_1_George_Street_Brisbane_City_IFD.zip', 'zip name');
    eq(sim.relay.calls, ['https://' + RHOST + '/?lon_coord=153.02779&lat_coord=-27.47395&type=text&BoMIFD=1&AllIFDDatasets=1'], 'one request through the relay, for the IFD layers'); eq(sim.zips.length, 0, 'no pattern zips');
    const Z = unzip(D.file, ['README.txt', 'Summary.html']), R = 'Raindown 1 George Street Brisbane City - IFD/';
    eq(Z.bad, null, 'the zip reads back'); eq(Z.names.length, 2 + 1 + 8 + 1, 'README, summary, the answer, 4 tables x 2 and the fitted coefficients'); ok(Z.names.includes(R + 'DRAINS/IFD_coefficients_fitted.csv'), 'fitted coefficients for DRAINS, named so'); ok(Z.names.includes(R + 'IFD/Default/Default Current (2030) Baseline - depths (mm).csv') && Z.names.includes(R + 'ARR Data Hub -27.47395 153.02779.txt'), 'in a folder named for the site');
    ok(/Data:       the IFD tables only/.test(Z.text[R + 'README.txt']) && /Lot:        1SP123456/.test(Z.text[R + 'README.txt']), 'README');
    const sum = Z.text[R + 'Summary.html']; ok(/The IFD tables only/.test(sum) && !/Storm and losses/.test(sum) && /data:image\/png;base64/.test(sum), 'summary: IFD only, with the aerial'); eq(sim.aerial.filter(u => /exportImage/.test(u)).length, 1, 'one aerial for the summary');
    eq((await steps(page)).map(s => s.split(':')[0]), ['ok', 'ok'], 'steps ticked'); ok(/Downloaded Raindown_1_George_Street_Brisbane_City_IFD\.zip/.test((await steps(page))[1]), 'says what it downloaded');
    eq(await page.$$eval('#res > table tr', L => L.map(r => [...r.cells].map(c => c.textContent))), [['IFD table (mm)', '1 h 1%', '24 h 1%'], ['Default Current (2030) Baseline', '119.3', '360.3'], ['Default Historical (1961-1990) Baseline', '100.6', '328.0'], ['QRA SEQ 2025 IFD Depths', '95.0', '339.1'], ['BoM IFD Depths', '97.8', '328.0']], 'the figures on the page');
    ok(/IFD coefficients fitted by Raindown to the BoM 2016 depths \(within 0\.75% of BoM's own coefficient curves/.test(await page.textContent('.coefRes')), 'the fitted coefficients on the page, labelled');
    eq(await page.$$eval('#coefOut2 tr', L => L[0] && [...L[0].cells].map(c => c.textContent)), ['Coefficient', '63.2%', '0.5EY', '0.2EY', '10%', '5%', '2%', '1%'], 'in the sheet\'s columns'); await page.click('#coefCopy2'); await page.waitForTimeout(200); ok(/Copied|would not copy/.test(await page.textContent('#coefMsg2')), 'with a copy button');
    const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('#openSum')]); await pop.waitForLoadState(); ok(/Design rainfall/.test(await pop.textContent('h1')), 'the summary opens in a new tab'); await pop.close();
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#again')]); eq(dl2.suggestedFilename(), D.name, 'download again'); eq(sim.relay.calls.length, 1, 'without asking again');
    eq(errs, [], 'no page errors'); await page.close(); }

  // ======================================================================== B. all rainfall data through relay version 3
  { where = 'B: '; console.log('B: all rainfall data');
    hub({}); const { page, errs } = await open(browser, { query: '?lat=-27.4698&lon=153.0251&what=all' });
    eq(await page.$eval('input[name=what]:checked', r => r.value), 'all', 'a link can choose all rainfall'); eq((await pt(page)).From, 'typed in', 'and give the point');
    const D = await download(page); eq(D.name, 'Raindown_27.4698S_153.0251E_all-rainfall.zip', 'zip name for a typed point');
    eq(sim.relay.calls.length, 3, 'the point and two pattern files'); ok(/RiverRegion=1/.test(sim.relay.calls[0]) && /ClimateChange=1/.test(sim.relay.calls[0]) && !/Baseflow/.test(sim.relay.calls[0]), 'every rainfall layer asked for: ' + sim.relay.calls[0]);
    eq(sim.relay.calls.slice(1).map(u => u.split('/').pop()), ['Point_ECnorth.zip', 'Areal_ECnorth.zip'], 'both pattern files through the relay');
    const Z = unzip(D.file, ['README.txt', 'Summary.html', 'Rainfall factors.csv']), R = Z.names[0].split('/')[0] + '/';
    eq(Z.bad, null, 'the zip reads back'); for (const f of ['Temporal patterns/Point_ECnorth.zip', 'Temporal patterns/Areal_ECnorth.zip', 'Pre-burst/Median depths and ratios.csv', 'Pre-burst/75th percentile depths and ratios.csv', 'Losses/Storm losses.csv', 'Losses/Climate change adjusted losses.csv', 'ARF parameters (long duration).csv', 'River region.csv', 'Climate change/Rainfall factors.csv', 'IFD/Climate change adjusted/BOMIFD (2016) 2090 SSP5 - intensities (mm per h).csv']) ok(Z.names.includes(R + f), 'has ' + f);
    eq(Z.sizes[R + 'Temporal patterns/Point_ECnorth.zip'], ZP.length, 'the point patterns zip as it came'); ok(!/NOT INCLUDED/.test(Z.text[R + 'README.txt']), 'nothing left out');
    ok(/Storm and losses/.test(Z.text[R + 'Summary.html']) && /Point_ECnorth\.zip is in the download/.test(Z.text[R + 'Summary.html']), 'summary: the storm section');
    ok(/Also: 2 climate change adjusted IFD tables · temporal patterns ECnorth · losses IL 14\.0 mm, CL 1\.7 mm\/h \(rural\) · ARF zone East Coast North · Brisbane River\./.test(await page.textContent('#res')), 'the rest, in a line: ' + await page.textContent('#res'));
    eq((await steps(page)).map(s => s.split(':')[0]), ['ok', 'ok', 'ok', 'ok'], 'every step ticked');
    eq(errs, [], 'no page errors'); await page.close(); }

  // ======================================================================== C. relay version 2: the six layers it knows, the rest named; asked once past the browser's copy
  { where = 'C: '; console.log('C: the relay is still version 2');
    hub({ relayVer: 2 }); const { page, errs } = await open(browser, { query: '?lat=-27.4698&lon=153.0251&what=all' });
    const D = await download(page); const Z = unzip(D.file, ['README.txt']), R = Z.names[0].split('/')[0] + '/';
    eq(sim.relay.calls.filter(u => !/\/tp\//.test(u)).length, 2, 'asked twice (the second past the browser\'s copy)'); ok(Z.names.includes(R + 'Temporal patterns/Point_ECnorth.zip') && !Z.names.some(n => /Areal_/.test(n)), 'the point patterns, not the areal ones');
    ok(/NOT INCLUDED: Temporal patterns \(areal\); Climate change adjusted losses; Other pre-burst depths and ratios \(10%, 25%, 75%, 90%\); ARF\s+parameters; Climate change factors; River region\. The relay is an older version/.test(Z.text[R + 'README.txt'].replace(/\r\n/g, ' ').replace(/ +/g, ' ').replace(/ARF parameters/, 'ARF parameters')), 'README names what is missing and why');
    ok(/Not included:.*The relay is an older version that does not pass these layers on: paste the new arr-ifd-relay\.js/.test(await page.textContent('#res')), 'the page says so'); ok(/^warn/.test((await steps(page))[0]), 'the Data Hub step flagged');
    eq(errs, [], 'no page errors'); await page.close(); }

  // ======================================================================== D. elsewhere: Sydney by latitude and longitude; Melbourne by address (OpenStreetMap)
  { where = 'D: '; console.log('D: Sydney by latitude and longitude, Melbourne by address');
    hub({}); const { page, errs } = await open(browser);
    await page.fill('#q', '-33.8688, 151.2093'); await page.waitForSelector('#sugg li'); eq(await page.textContent('#sugg li'), 'Latitude, longitude: -33.8688, 151.2093', 'recognised as a point'); await page.press('#q', 'Enter');
    eq((await pt(page))['MGA zone 56'], '334,369 E, 6,250,948 N', 'MGA zone 56 in Sydney'); eq(await base(page), 'osm', 'outside Queensland: the street map'); eq(log.addr.length, 0, 'the Queensland address points were not asked');
    await page.check('input[name=what][value=all]'); const D = await download(page); const Z = unzip(D.file, ['Summary.html']); ok(/No close-up aerial: the Queensland aerial covers Queensland only/.test(Z.text[Z.names.find(n => /Summary/.test(n))]), 'no aerial outside Queensland'); eq(sim.aerial.filter(u => /exportImage/.test(u)).length, 0, 'and none asked for');
    await page.fill('#q', '100 Collins St Melbourne VIC'); await page.press('#q', 'Enter'); await page.waitForFunction(() => /Collins/.test(document.getElementById('pt').textContent));
    eq((await pt(page)).From, 'OpenStreetMap (check the pin)', 'found on OpenStreetMap'); eq(log.addr.length, 0, 'a VIC address does not go to the Queensland address points'); ok(/countrycodes=au/.test(log.nomi[0]), 'OpenStreetMap asked for Australia only');
    ok(/Found on OpenStreetMap: check the pin/.test(await page.textContent('#status')), 'asks to check the pin');
    eq(errs, [], 'no page errors'); await page.close(); }

  // ======================================================================== E. lot on plan, a click on the map, a point off Australia
  { where = 'E: '; console.log('E: lot on plan, clicking the map, off Australia');
    hub({}); const { page, errs } = await open(browser);
    await page.fill('#q', 'Lot 3 RP12345'); await page.waitForSelector('#sugg li'); eq(await page.textContent('#sugg li'), 'Lot on plan 3RP12345Queensland', 'recognised as a lot'); await page.press('#q', 'Enter');
    await page.waitForFunction(() => /3RP12345/.test(document.getElementById('pt').textContent)); const P = await pt(page); eq([P['Lot on plan'], P.Latitude, P.Longitude, P.From], ['3RP12345', '-27.43100', '153.06100', 'the middle of the lot'], 'the middle of the lot'); eq(log.lot, ["lotplan='3RP12345'"], 'asked the cadastre');
    const box = await page.$eval('#map', e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }); await page.mouse.click(box[0] + box[2] * 0.3, box[1] + box[3] * 0.6);
    const Q = await pt(page); eq(Q.From, 'picked on the map', 'moved by a click'); ok(+Q.Latitude < -27.431 && +Q.Longitude < 153.061, 'to the south-west of the lot');
    await page.evaluate(() => window.__raindown.setPlace({ lat: -41.29, lon: 174.78, from: 'map' })); eq(await page.isDisabled('#dl'), true, 'Wellington: no download'); ok(/covers Australia only/.test(await page.textContent('#pt')), 'and says why');
    eq(errs, [], 'no page errors'); await page.close(); }

  // ======================================================================== F. the relay out of reach: build from a saved Data Hub page
  { where = 'F: '; console.log('F: the relay is down; build from a saved file');
    hub({ relayDown: true }); const { page, errs } = await open(browser, { query: '?lat=-27.4698&lon=153.0251&what=all' });
    await page.route('https://' + RHOST + '/**', r => r.abort());
    await page.click('#dl'); await page.waitForSelector('#saved', { state: 'attached', timeout: 60000 }); ok(/The Data Hub could not be reached from this page/.test(await page.textContent('#res')), 'says so');
    eq(await page.getAttribute('#res a[target=_blank]', 'href'), 'https://data.arr-software.org/?lon_coord=153.02510&lat_coord=-27.46980&type=text&BoMIFD=1&AllIFDDatasets=1&CCAdjIFDDatasets=1&TemporalPatterns=1&ArealTemporalPatterns=1&StormLosses=1&CCAdjLosses=1&Preburst=1&OtherPreburst=1&ARFParams=1&ClimateChange=1&RiverRegion=1', 'the Data Hub page to open, with every layer');
    const txt = path.join(tmp, 'Results - ARR Data Hub.txt'), zp = path.join(tmp, 'Point_ECnorth (1).zip'); fs.writeFileSync(txt, ALL); fs.writeFileSync(zp, ZP);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.setInputFiles('#saved', [txt, zp])]); const f = path.join(tmp, 'saved.zip'); await dl.saveAs(f);
    const Z = unzip(f, ['README.txt']), R = Z.names[0].split('/')[0] + '/'; ok(Z.names.includes(R + 'Temporal patterns/Point_ECnorth.zip'), 'the point patterns from the saved zip'); ok(/The areal temporal patterns file did not come/.test(Z.text[R + 'README.txt']), 'the areal one named as not come, with its link');
    eq(errs, [], 'no page errors'); await page.close(); }

  // ======================================================================== G. a phone
  { where = 'G: '; console.log('G: phone width');
    hub({}); const { page, errs } = await open(browser, { viewport: { width: 390, height: 844 }, query: '?lat=-27.4698&lon=153.0251' });
    const over = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !e.closest('.leaflet-container'); }).map(e => e.tagName + '.' + e.className).slice(0, 5));
    eq(over, [], 'nothing runs off the side'); const order = await page.evaluate(() => [document.querySelector('.mapbox').getBoundingClientRect().top < document.querySelector('#side').getBoundingClientRect().top]); eq(order, [true], 'the map above the panel');
    const D = await download(page); ok(/\.zip$/.test(D.name), 'downloads on a phone'); eq(errs, [], 'no page errors'); await page.close(); }


  // ======================================================================== H. DRAINS: the BoM files and coefficients brought from the BoM page; the files DRAINS reads
  { where = 'H: '; console.log('H: the DRAINS folder');
    hub({}); const { page, errs } = await open(browser, { query: '?lat=-27.588&lon=152.918&what=all' }), DR = FX + 'drains/', C = require(path.join(__dirname, '..', 'build', 'core.js'));
    eq(await page.getAttribute('#bomLink', 'href'), 'https://www.bom.gov.au/water/designRainfalls/revised-ifd/?coordinate_type=dd&latitude=-27.5880&longitude=152.9180&sdmin=true&sdhr=true&sdday=true&user_label=&values=depths&update=&year=2016&design=ifds', 'the BoM page for the point, in a new tab');
    eq(await page.getAttribute('#bomLink', 'target'), '_blank', 'opens in a new tab');
    const bad = path.join(tmp, 'notes.csv'); fs.writeFileSync(bad, 'a,b\n1,2\n'); await page.setInputFiles('#bomFiles', [bad]); await page.waitForFunction(() => /BoM/.test(document.getElementById('status').textContent), null, { timeout: 5000 }).catch(() => {}); ok(/not a design rainfall CSV saved from the BoM page/.test(await page.textContent('#status')), 'a CSV that is not from the BoM page is refused');
    await page.setInputFiles('#bomFiles', [DR + '2016_depths_-27.588_152.918_ifds.csv', DR + '2016_depths_-27.588_152.918_ifds_all.csv']);
    await page.waitForFunction(() => document.querySelectorAll('#bomList li.ok').length === 2); eq(await page.$$eval('#bomList li', L => L.map(l => l.textContent.replace('✕', '').trim())), ['✓2016_depths_-27.588_152.918_ifds.csv IFD Design Rainfall Depth (mm)', '✓2016_depths_-27.588_152.918_ifds_all.csv All Design Rainfall Depth (mm)'], 'both BoM files, for this point');
    const paste = fs.readFileSync(DR + 'coef_paste_bom.txt', 'utf8'); await page.fill('#coefIn', paste.split('\n\n')[0]);
    ok(/Still missing: 0\.5EY, 0\.2EY\. Paste the Very Frequent coefficients too/.test(await page.textContent('#coefOut')), 'IFD coefficients alone: asks for the very frequent ones');
    await page.fill('#coefIn', paste); const tab = await page.$$eval('#coefOut tr', L => L.map(r => [...r.cells].map(c => c.textContent)));
    eq(tab[0], ['Coefficient', '63.2%', '0.5EY', '0.2EY', '10%', '5%', '2%', '1%'], 'the sheet\'s columns'); eq(tab[7], ['C6', '6.4865395e-05', '6.0978637e-05', '4.5674587e-05', '3.384893e-05', '2.1708191e-05', '9.9677322e-07', '-1.12e-05'], 'C6 as in the screenshot'); ok(!/Still missing/.test(await page.textContent('#coefOut')), 'nothing missing');
    eq(await page.evaluate(() => window.__raindown.st.coef.tsv.split('\n')[1]), 'C0\t0.99807799\t1.2269951\t1.4533176\t1.5987947\t1.7367655\t1.8930259\t1.9973326', 'copied tab separated, for pasting into the sheet');
    await page.click('#coefCopy'); await page.waitForTimeout(300); const cm = await page.textContent('#coefMsg'); ok(/Copied|would not copy: the CSV is in the download/.test(cm), 'copy button answers: ' + cm);
    const D = await download(page); const Z = unzip(D.file, ['Storm_Losses.txt', 'IFD_coefficients.csv', '_ifds.csv', '_ifds_all.csv']), R = Z.names[0].split('/')[0] + '/DRAINS/';
    eq(Z.names.filter(n => /\/DRAINS\//.test(n)).map(n => n.split('/DRAINS/')[1]), ['Storm_Losses.txt', 'Temporal_Patterns.zip', '2016_depths_-27.588_152.918_ifds.csv', '2016_depths_-27.588_152.918_ifds_all.csv', 'IFD_coefficients.csv'], 'the DRAINS folder');
    const got = await page.evaluate(() => [...window.__raindown.st.cache.values()].pop().raw); eq(Z.text[R + 'Storm_Losses.txt'], C.drainsLosses(got, -27.588, 152.918), 'Storm_Losses.txt in the DRAINS layout'); ok(/\nLatitude,-27\.588000\nLongitude,152\.918000\n/.test(Z.text[R + 'Storm_Losses.txt']), 'for the point'); ok(/^Results - ARR Data Hub\n\[STARTTXT\]\n\nInput Data Information\n/.test(Z.text[R + 'Storm_Losses.txt']), 'starts as the example does');
    eq(Z.sizes[R + 'Temporal_Patterns.zip'], ZP.length, 'Temporal_Patterns.zip is the point patterns zip as it came');
    for (const f of ['2016_depths_-27.588_152.918_ifds.csv', '2016_depths_-27.588_152.918_ifds_all.csv']) eq(Z.text[R + f], fs.readFileSync(DR + f, 'latin1'), f + ': the BoM file byte for byte');
    eq(Z.text[R + 'IFD_coefficients.csv'], C.coefficientTable(C.parseCoefficients(paste)).csv, 'IFD_coefficients.csv'); ok(/For DRAINS: Storm_Losses\.txt · Temporal_Patterns\.zip/.test(await page.textContent('#res')), 'the page says what is in the DRAINS folder');
    // a point in another BoM grid cell: the BoM files and coefficients stay out
    await page.evaluate(() => window.__raindown.setPlace({ lat: -27.47, lon: 153.03, from: 'map' })); ok(/another BoM grid cell, so not included/.test(await page.textContent('#bomList')), 'the files are flagged'); eq(await page.isVisible('#coefWhere'), true, 'and the coefficients');
    await page.check('input[name=what][value=ifd]'); const D2 = await download(page); const Z2 = unzip(D2.file); eq(Z2.names.filter(n => /\/DRAINS\//.test(n)).map(n => n.split('/DRAINS/')[1]), ['IFD_coefficients_fitted.csv'], 'IFD only for another point: not the pasted BoM files or coefficients, the fitted ones');
    eq(errs, [], 'no page errors'); await page.close(); }

  // ======================================================================== I. the password screen
  if (!process.env.RAINDOWN_PW) console.log('I: skipped: set RAINDOWN_PW to the password to test the password screen');
  else { const PW = process.env.RAINDOWN_PW; where = 'I: '; console.log('I: the password screen');
    hub({}); const { page, errs } = await open(browser, { locked: true, query: '?lat=-27.4698&lon=153.0251' });
    const look = () => page.evaluate(() => ({ locked: document.documentElement.classList.contains('locked'), gate: getComputedStyle(document.getElementById('gate')).display, bg: getComputedStyle(document.getElementById('gate')).backgroundColor,
      header: getComputedStyle(document.querySelector('header')).visibility, map: getComputedStyle(document.querySelector('.mapbox')).visibility, focus: document.activeElement && document.activeElement.id }));
    eq(await look(), { locked: true, gate: 'flex', bg: 'rgb(0, 0, 0)', header: 'hidden', map: 'hidden', focus: 'gateP' }, 'a black screen with only the password box, ready to type');
    const box = await page.$eval('#gateF', f => { const r = f.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }), vp = page.viewportSize(); ok(Math.abs(box[0] - vp.width / 2) < 2 && Math.abs(box[1] - vp.height / 2) < 2, 'the box in the centre: ' + box);
    eq(await page.getAttribute('#gateP', 'type'), 'password', 'what is typed is hidden'); ok(!(await page.content()).includes(PW), 'the password is not in the page');
    await page.fill('#gateP', '1234'); await page.press('#gateP', 'Enter'); eq(await page.textContent('#gateM'), 'Wrong password', 'a wrong password is refused'); eq((await look()).locked, true, 'and the screen stays shut'); eq(await page.inputValue('#gateP'), '', 'the box is cleared');
    await page.fill('#gateP', PW); await page.press('#gateP', 'Enter'); const L = await look(); eq([L.locked, L.gate, L.header, L.map], [false, 'none', 'visible', 'visible'], 'the right one opens Raindown');
    eq((await pt(page)).Latitude, '-27.46980', 'with the page working behind it'); await page.click('#dl'); await page.waitForFunction(() => !window.__raindown.st.busy && document.querySelector('#steps li.ok'), null, { timeout: 60000 }); ok(true, 'downloads once open');
    await page.reload(); await page.waitForFunction(() => window.__raindown); eq((await look()).locked, false, 'a reload in the same tab stays open');
    const { page: p2 } = await open(browser, { locked: true }); eq(await p2.evaluate(() => document.documentElement.classList.contains('locked')), true, 'a new tab asks again'); await p2.close();
    const { page: p3 } = await open(browser, { locked: true, viewport: { width: 390, height: 844 } }); const b3 = await p3.$eval('#gateF', f => { const r = f.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }); ok(b3[0] >= 0 && b3[1] <= 390, 'fits a phone: ' + b3);
    await p3.fill('#gateP', ' ' + PW + ' '); await p3.click('#gate button'); eq(await p3.evaluate(() => document.documentElement.classList.contains('locked')), false, 'the Enter button works, spaces ignored'); await p3.close();
    eq(errs, [], 'no page errors'); await page.close(); }
  console.log('RAINDOWN UI OK:', n, 'checks'); await browser.close(); await sim.close();
})().catch(e => { console.error('RAINDOWN UI FAIL:', e.message.slice(0, 2000), (e.stack || '').split('\n').slice(1, 4).join(' | ')); process.exit(1); });
