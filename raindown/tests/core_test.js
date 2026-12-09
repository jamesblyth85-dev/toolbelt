// Raindown core and summary in Node: parse the Data Hub answer, the files for each download, a real zip, the summary and README.
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const B = path.join(__dirname, '..', 'build'), C = require(B + '/core.js'), S = require(B + '/summary.js'), FX = '/home/claude/tests/';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
(async () => {
  const ALL = fs.readFileSync(FX + 'capture_brisbane_all.txt', 'utf8'), IFD = fs.readFileSync(FX + 'capture_brisbane.txt', 'utf8'), REAL = fs.readFileSync(FX + 'capture_real_rain_blocks.txt', 'utf8');
  // the request
  eq(C.hubQuery(-27.4698, 153.0251, C.SETS.ifd), '?lon_coord=153.02510&lat_coord=-27.46980&type=text&BoMIFD=1&AllIFDDatasets=1', 'IFD-only request');
  eq(C.SETS.all.length, 12, 'all rainfall: 12 layers (not baseflow)'); ok(!C.SETS.all.includes('Baseflow'), 'baseflow is not rainfall');
  // parsing
  const H = C.parseHub(ALL), T = C.ifdTables(H);
  eq(T.map(t => t.name), ['Default Current (2030) Baseline', 'Default Historical (1961-1990) Baseline', 'QRA SEQ 2025 IFD Depths', 'BoM IFD Depths', 'QRA SEQ IFD (2025) 2030 SSP1', 'BOMIFD (2016) 2090 SSP5'], 'every IFD table, named');
  eq(T.map(t => t.groupName), ['Default', 'Default', 'All datasets', 'All datasets', 'Climate change adjusted', 'Climate change adjusted'], 'their groups');
  eq([T[0].durs.length, T[0].aeps.length, T[0].durs[0], T[0].durs[24], T[0].hours[24]], [25, 13, 5, 10080, 168], 'durations 5 min to 168 h, 13 AEPs');
  eq(C.depthAt(T[0], 60, 1), 119.3, '1 h 1%'); ok(Math.abs(C.depthAt(T[0], 50, 1) - Math.exp(Math.log(C.depthAt(T[0], 45, 1)) + Math.log(50 / 45) / Math.log(60 / 45) * (Math.log(119.3) - Math.log(C.depthAt(T[0], 45, 1))))) < 1e-9, 'log-log between durations');
  eq(C.missing(H, C.SETS.all), [], 'nothing missing'); eq(C.missing(C.parseHub(IFD), C.SETS.ifd), [], 'IFD-only: nothing missing');
  eq(C.missing(C.parseHub(IFD), C.SETS.all).length, 10, 'an IFD-only answer is missing the 10 other layers');
  const R = C.parseHub(REAL); eq(C.kv(C.find(R, 'TP')), { code: 'ECnorth', Label: 'East Coast North', 'Download URL': 'https://data.arr-software.org/static/temporal_patterns/Point/Point_ECnorth.zip' }, 'real TP block'); eq(C.find(R, 'LOSSES').meta.Note, 'These losses are only for rural use and are NOT FOR DIRECT USE in urban areas', 'real note without HTML');
  ok(C.isPre(C.find(R, 'PREBURST')) && !C.isIfd(C.find(R, 'PREBURST')), 'real pre-burst is a pre-burst table');
  // CSV
  const dcsv = C.ifdCsv(T[0], 'depth').split('\r\n'), icsv = C.ifdCsv(T[0], 'intensity').split('\r\n');
  eq(dcsv[0], 'Duration (min),Duration (h),63.2% AEP (mm),50% AEP (mm),39.35% AEP (mm),20% AEP (mm),18.13% AEP (mm),10% AEP (mm),5% AEP (mm),2% AEP (mm),1% AEP (mm),0.5% AEP (mm),0.2% AEP (mm),0.1% AEP (mm),0.05% AEP (mm)', 'depth header');
  eq(dcsv[1], '5,0.08,11.4,12.6,13.5,16.0,16.2,18.9,21.6,25.4,28.1,31.9,37.3,41.7,46.5', 'depths as the Data Hub wrote them (16.0 stays 16.0)');
  eq(icsv[1].split(',').slice(0, 4), ['5', '0.08', '136.80', '151.20'], 'intensity = depth / hours'); eq(dcsv.length, 27, '25 rows, header, end');
  const pre = C.preCsv(C.preTable(C.find(R, 'PREBURST'))).split('\r\n'); eq(pre[0].split(',').slice(0, 4), ['Duration (min)', 'Duration (h)', '50% AEP depth (mm)', '50% AEP ratio'], 'pre-burst header'); eq(pre[2].split(',').slice(0, 4), ['60', '1', '3.2', '0.066'], 'pre-burst depth and ratio apart');
  eq(C.csv([['a,b', 'say "hi"', 3]]), '"a,b","say ""hi""",3\r\n', 'CSV quoting');
  // the files
  const place = { lat: -27.4698, lon: 153.0251, label: '1 George St, Brisbane City', address: '1 George St, Brisbane City', lotplan: '1SP123', from: 'qld' };
  const zips = { point: { name: 'Point_ECnorth.zip', bytes: fs.readFileSync(FX + 'Point_ECnorth.zip') }, areal: { name: 'Areal_ECnorth.zip', error: 'the relay answered 404', url: 'https://data.arr-software.org/static/temporal_patterns/Areal/Areal_ECnorth.zip' } };
  const Fi = C.files(C.parseHub(IFD), IFD, 'ifd', {}, place).map(f => f.name);
  eq(Fi, ['ARR Data Hub -27.46980 153.02510.txt', 'IFD/Default/Default Current (2030) Baseline - depths (mm).csv', 'IFD/Default/Default Current (2030) Baseline - intensities (mm per h).csv', 'IFD/Default/Default Historical (1961-1990) Baseline - depths (mm).csv', 'IFD/Default/Default Historical (1961-1990) Baseline - intensities (mm per h).csv',
    'IFD/All datasets/QRA SEQ 2025 IFD Depths - depths (mm).csv', 'IFD/All datasets/QRA SEQ 2025 IFD Depths - intensities (mm per h).csv', 'IFD/All datasets/BoM IFD Depths - depths (mm).csv', 'IFD/All datasets/BoM IFD Depths - intensities (mm per h).csv'], 'IFD only: the answer and the IFD tables');
  const Fa = C.files(H, ALL, 'all', zips, place), Na = Fa.map(f => f.name);
  for (const want of ['Pre-burst/Median depths and ratios.csv', 'Pre-burst/10th percentile depths and ratios.csv', 'Pre-burst/90th percentile depths and ratios.csv', 'Losses/Storm losses.csv', 'Losses/Climate change adjusted losses.csv', 'ARF parameters (long duration).csv', 'River region.csv',
    'Climate change/Rainfall factors.csv', 'Climate change/Initial loss factors.csv', 'Climate change/Continuing loss factors.csv', 'Climate change/Temperature changes.csv', 'Temporal patterns/Point_ECnorth.zip', 'IFD/Climate change adjusted/QRA SEQ IFD (2025) 2030 SSP1 - depths (mm).csv']) ok(Na.includes(want), 'all: ' + want + ' in ' + Na.filter(x => !/^IFD/.test(x)).join(' | '));
  ok(!Na.some(x => /Areal_/.test(x)), 'the areal zip that did not come is not there'); eq(Fa.find(f => /Point_/.test(f.name)).store, true, 'pattern zips stored, not squeezed again');
  const ccf = Fa.find(f => f.name === 'Climate change/Rainfall factors.csv').data.split('\r\n'); eq(ccf[0], 'Scenario,Year,<1 hour,1.5 Hours,2 Hours,3 Hours,4.5 Hours,6 Hours,9 Hours,12 Hours,18 Hours,>24 Hours', 'SSP factors stacked'); eq(ccf.length, 34, '4 SSPs x 8 years'); eq(ccf[9].split(',').slice(0, 3), ['SSP2-4.5', '2030', '1.18'], 'scenario column');
  // a real zip
  const sized = Fa.map(f => ({ name: f.name, size: typeof f.data === 'string' ? Buffer.byteLength(f.data) : f.data.length }));
  const o = { H, set: 'all', place, zips, missing: ['ArealTemporalPatterns'], missingWhy: 'test', relay: 'arr-ifd-relay/3', when: new Date(2026, 11, 8, 14, 30), made: 'Raindown v1.0 (iteration 1)', aerial: null, aerialWhy: 'none in the test', hubUrl: C.hubUrl(place.lat, place.lon, C.SETS.all), files: sized.concat([{ name: 'README.txt', size: null }, { name: 'Summary.html', size: null }]) };
  const html = S.html(o), rd = S.readme(o);
  ok(/<h1>Design rainfall<\/h1>/.test(html) && /1 George St, Brisbane City/.test(html) && /MGA zone 56: 502,480 E, 6,961,528 N/.test(html), 'summary: the place');
  ok(/Not included:<\/b> Temporal patterns \(areal\)/.test(html) && /The areal temporal patterns file did not come/.test(html), 'summary: what did not come');
  ok(/IL 14\.0 mm, CL 1\.7 mm\/h/.test(html) && /East Coast North: a = 0\.327/.test(html) && /Brisbane River \(North East Coast, number 43\)/.test(html), 'summary: losses, ARF, river');
  ok(/<td>SSP5-8\.5<\/td><td class="n">1\.20<\/td><td class="n">1\.34<\/td><td class="n">1\.66<\/td>/.test(html), 'summary: climate change factors 2030, 2050, 2090');
  ok(!/null B/.test(html) && /<td>README\.txt<\/td><td class="n"><\/td>/.test(html), 'summary: no size for the README and summary'); ok(/Rainfall depth \(mm\)/.test(html) && /Natural Earth/.test(html) && /No close-up aerial: none in the test/.test(html), 'summary: chart, map, no aerial');
  ok(/^RAINDOWN: design rainfall from the ARR Data Hub/.test(rd) && /Lot:        1SP123/.test(rd) && /NOT INCLUDED: Temporal patterns \(areal\)/.test(rd) && /DRAINS/.test(rd) && /\r\n/.test(rd), 'README');
  const list = [{ name: 'Raindown test/README.txt', data: rd }, { name: 'Raindown test/Summary.html', data: html }].concat(Fa.map(f => Object.assign({}, f, { name: 'Raindown test/' + f.name })));
  const z = await C.zip(list, o.when), zf = path.join(os.tmpdir(), 'raindown_test.zip'); fs.writeFileSync(zf, z);
  const py = execFileSync('python3', ['-c', `import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); bad=z.testzip(); I=z.infolist(); print(json.dumps({"bad":bad,"n":len(I),"names":[i.filename for i in I][:3],"m":sorted(set(i.compress_type for i in I)),"date":I[0].date_time,"pz":z.read("Raindown test/Temporal patterns/Point_ECnorth.zip")[:2].decode("latin1"),"utf":z.read("Raindown test/Losses/Climate change adjusted losses.csv").decode("utf-8").split("\\r\\n")[1]}))`, zf]).toString();
  const Z = JSON.parse(py); eq(Z.bad, null, 'zip: every file reads back with the right CRC'); eq(Z.n, list.length, 'zip: every file'); eq(Z.names, ['Raindown test/README.txt', 'Raindown test/Summary.html', 'Raindown test/ARR Data Hub -27.46980 153.02510.txt'], 'zip: in order, in the folder');
  eq(Z.m, typeof CompressionStream !== 'undefined' ? [0, 8] : [0], 'zip: deflated (and the pattern zip stored)'); eq(Z.date, [2026, 12, 8, 14, 30, 0], 'zip: dated'); eq(Z.pz, 'PK', 'zip: the pattern zip inside, untouched'); eq(Z.utf, 'Scenario,ΔT (°C),Storm Initial Losses (mm),Storm Continuing Losses (mm/h)', 'zip: UTF-8 kept');

  // DRAINS: Storm_Losses.txt as the file DRAINS reads; the coefficient block for the hydrology import; BoM files recognised
  const DR = '/home/claude/tests/drains/', ex = fs.readFileSync(DR + 'Storm_Losses.txt', 'utf8');
  eq(C.drainsLosses(ex, -27.588, 152.918), ex, 'DRAINS losses: the example file comes back byte for byte');
  const cur = fs.readFileSync(FX + 'capture_real_rain_blocks.txt', 'utf8').replace('[STARTTXT]', 'Results - ARR Data Hub\nData Hub Version,2026v1\n[STARTTXT]\n\n\nInput Data Information\n[INPUTDATA]\nLatitude,-27.470000\nLongitude,153.030000\nCentroid_Used,True Centroid\n[END_INPUTDATA]\n');
  const dl = C.drainsLosses(cur, -27.47, 153.03), dlL = dl.split('\n');
  eq(dlL.slice(0, 14), ['Results - ARR Data Hub', '[STARTTXT]', '', 'Input Data Information', '[INPUTDATA]', 'Latitude,-27.470000', 'Longitude,153.030000', '[END_INPUTDATA]', '', 'Storm Losses', '[LOSSES]', 'ID,19671.0', 'Storm Initial Losses (mm),14.0', 'Storm Continuing Losses (mm/h),1.7'], 'DRAINS losses from today\'s answer: the example\'s layout (no version or centroid line)');
  ok(dl.includes('\nMedian Preburst Depths and Ratios\n[PREBURST]\nmin (h)\\AEP(%),50,20,10,5,2,1\n60 (1.0),3.2 (0.066),'), 'pre-burst: whole-number AEPs, from 60 minutes');
  ok(!/</.test(dl) && /Note,These losses are only for rural use and are NOT FOR DIRECT USE in urban areas\n/.test(dl), 'notes without HTML'); ok(/\n\[END_PREBURST\]From preburst class\n\n\n\n\[ENDTXT\]$/.test(dl), 'the example\'s ending, no newline after it');
  eq(C.drainsLosses(fs.readFileSync(FX + 'capture_brisbane.txt', 'utf8'), -27.47, 153.03), null, 'nothing when the losses did not come');
  const P = C.parseCoefficients(fs.readFileSync(DR + 'coef_paste_bom.txt', 'utf8')), CT = C.coefficientTable(P);
  eq(CT.missing, [], 'every column found'); eq(CT.rows, [['Coefficient', '63.2%', '0.5EY', '0.2EY', '10%', '5%', '2%', '1%'],
    ['C0', '0.99807799', '1.2269951', '1.4533176', '1.5987947', '1.7367655', '1.8930259', '1.9973326'], ['C1', '0.58705902', '0.5958246', '0.64798981', '0.69486201', '0.74537379', '0.82281464', '0.87548804'],
    ['C2', '0.31180665', '0.30100635', '0.23949823', '0.18491045', '0.12629658', '0.035308972', '-0.025806405'], ['C3', '-0.1543252', '-0.14954413', '-0.1238692', '-0.10148177', '-0.077569321', '-0.039786708', '-0.014924322'],
    ['C4', '0.027780185', '0.026795613', '0.021930844', '0.017804073', '0.013433258', '0.006363905', '0.001849986'], ['C5', '-0.00221167', '-0.002112496', '-0.001673635', '-0.001316514', '-0.000943304', '-0.000323885', '5.7411748e-05'],
    ['C6', '6.4865395e-05', '6.0978637e-05', '4.5674587e-05', '3.384893e-05', '2.1708191e-05', '9.9677322e-07', '-1.12e-05']], 'the hydrology import block: 0.5EY and 0.2EY from the very frequent table');
  eq(CT.csv.split('\r\n')[0], 'Coefficient,63.2%,0.5EY,0.2EY,10%,5%,2%,1%', 'CSV'); eq(CT.tsv.split('\n')[1].split('\t').length, 8, 'tab separated for pasting into a sheet');
  const P2 = C.parseCoefficients(fs.readFileSync(DR + 'coef_paste_bom.txt', 'utf8').split('\n').filter(l => /^C\d/.test(l)).join('\n'));
  eq(C.coefficientTable(P2).rows, CT.rows, 'only the C rows pasted: IFD first, very frequent second'); ok(P2.notes.length === 2, 'and says what it assumed');
  const P3 = C.parseCoefficients(fs.readFileSync(DR + 'coef_paste_bom.txt', 'utf8').split('\n\n')[0]); eq(C.coefficientTable(P3).missing, ['0.5EY', '0.2EY'], 'IFD only: 0.5EY and 0.2EY missing, not filled from 50% and 20%');
  eq(C.coefficientTable(P3).rows[1], ['C0', '0.99807799', '', '', '1.5987947', '1.7367655', '1.8930259', '1.9973326'], 'left empty');
  const b1 = C.bomCsv(fs.readFileSync(DR + '2016_depths_-27.588_152.918_ifds.csv', 'utf8')), b2 = C.bomCsv(fs.readFileSync(DR + '2016_depths_-27.588_152.918_ifds_all.csv', 'utf8'));
  eq([b1.title, b1.lat, b1.lon, b1.rows, b1.all, b2.title, b2.all, b2.cols.length], ['IFD Design Rainfall Depth (mm)', -27.588, 152.918, 29, false, 'All Design Rainfall Depth (mm)', true, 18], 'BoM files recognised'); eq(C.bomCsv('Duration,1,2'), null, 'not a BoM file');
  eq(C.bomPage(-27.588, 152.918), 'https://www.bom.gov.au/water/designRainfalls/revised-ifd/?coordinate_type=dd&latitude=-27.5880&longitude=152.9180&sdmin=true&sdhr=true&sdday=true&user_label=&values=depths&update=&year=2016&design=ifds', 'the BoM page for the point');

  // fitted coefficients: from the Data Hub's BoM table (BoM's depths to one decimal, from 5 minutes), checked against BoM's published coefficients for -27.588, 152.918
  { const rows = fs.readFileSync(DR + '2016_depths_-27.588_152.918_ifds_all.csv', 'latin1').split('\r\n').map(l => l.split(',')), head = rows.find(r => r[0] === 'Duration'), data = rows.filter(r => /^\d/.test(r[0] || ''));
    const labs = ['63.2%', '50%', '0.5EY', '20%', '0.2EY', '10%', '5%', '2%', '1%', '1 in 200', '1 in 500', '1 in 1000', '1 in 2000'];
    const L = ['[ALLIFD]', 'BoM IFD Depths', '[BOMIFD(2016)]', 'min (h)\\AEP(%),63.2,50.0,39.35,20.0,18.13,10.0,5.0,2.0,1.0,0.5,0.2,0.1,0.05'].concat(data.filter(r => +r[1] >= 5).map(r => r[1] + ' (' + (r[1] / 60).toFixed(2) + '),' + labs.map(l => (+r[head.indexOf(l)]).toFixed(1)).join(',')), ['[END_BOMIFD(2016)]', '[END_ALLIFD]']);
    const F = C.fitCoefficients(C.parseHub('[STARTTXT]\n' + L.join('\n') + '\n[ENDTXT]'));
    eq(F.full, ['63.2%', '0.5EY', '0.2EY', '10%', '5%', '2%', '1%'], 'fitted: the seven DRAINS columns, 0.5EY and 0.2EY from 39.35% and 18.13%'); ok(F.worst < 0.006, 'reproduces the depths it was fitted to within 0.6%: ' + (F.worst * 100).toFixed(2) + '%');
    const BOM = { '63.2%': [0.90187329, 0.53718346, 0.37068722, -0.17937288, 0.032437786, -0.0026249771, 7.9207377e-5], '10%': [1.5178521, 0.63687372, 0.24194776, -0.11937591, 0.019650694, -0.0013550576, 3.1817992e-5],
      '5%': [1.6574894, 0.6899997, 0.17750676, -0.091464162, 0.014160244, -0.00085071224, 1.4276478e-5], '2%': [1.8150682, 0.75023836, 0.10398325, -0.059457038, 0.0078250133, -0.00026182138, -6.5429754e-6], '1%': [1.919885, 0.78844643, 0.058073085, -0.039965641, 0.0040959222, 7.2493567e-5, -1.7939219e-5] };
    let worst = 0; for (const a in BOM) for (let t = 5; t <= 10080; t *= 1.01) worst = Math.max(worst, Math.abs(C.coefDepth(F.num[a], t) / C.coefDepth(BOM[a], t) - 1));
    ok(worst < 0.005, 'the fitted curves are within 0.5% of BoM\'s own, 5 minutes to 7 days: ' + (worst * 100).toFixed(2) + '%');
    ok(F.cols['63.2%'].every(v => /^-?\d\.\d+e-\d+$|^-?\d+\.\d+$/.test(v)) && F.cols['63.2%'][6] === C.bomNum(F.num['63.2%'][6]) && /e-5$/.test(F.cols['63.2%'][6]), 'written as BoM writes them: ' + F.cols['63.2%'].join(' '));
    eq(C.bomNum(7.9207377e-5), '7.9207377e-5', 'small numbers'); eq(C.bomNum(0.90187329), '0.90187329', 'eight figures'); eq(C.bomNum(1.9198850), '1.919885', 'no trailing zeros');
    const T = C.coefficientTable(F); eq([T.fitted, T.missing, T.rows[0]], [true, [], ['Coefficient', '63.2%', '0.5EY', '0.2EY', '10%', '5%', '2%', '1%']], 'the same block as the pasted ones, marked fitted');
    const Ff = C.files(C.parseHub(IFD), IFD, 'ifd', {}, place, { coef: C.coefficientTable(C.fitCoefficients(C.parseHub(IFD))) }).map(f => f.name); ok(Ff.includes('DRAINS/IFD_coefficients_fitted.csv') && !Ff.includes('DRAINS/IFD_coefficients.csv'), 'named as fitted in the download');
    const Fp = C.files(C.parseHub(IFD), IFD, 'ifd', {}, place, { coef: CT }).map(f => f.name); ok(Fp.includes('DRAINS/IFD_coefficients.csv'), 'BoM\'s pasted ones keep the plain name'); }
  // places
  eq(C.parseLatLon('-27.4698, 153.0251'), [-27.4698, 153.0251], 'lat, lon'); eq(C.parseLatLon('153.0251 -27.4698'), [-27.4698, 153.0251], 'lon lat'); eq(C.parseLatLon('27.4698 S 153.0251 E'), [-27.4698, 153.0251], 'S and E'); eq(C.parseLatLon('27.4698, 153.0251'), [-27.4698, 153.0251], 'south assumed'); eq(C.parseLatLon('51.5, -0.12'), null, 'not Australia'); eq(C.parseLatLon('12 Smith St'), null, 'an address');
  eq(C.parseLotPlan('Lot 3 RP12345'), '3RP12345', 'lot on plan'); eq(C.parseLotPlan('3 on SP 200455'), '3SP200455', 'lot on plan, spaced'); eq(C.parseLotPlan('12 Smith St'), null, 'not a lot');
  const w = C.addrWhere('2/12 Smith St, Ascot QLD 4007'); ok(/street_number\)='12'/.test(w.where) && /LIKE 'SMITH%'/.test(w.where) && /unit_number\)='2'/.test(w.where), 'address query'); ok(/AND \(UPPER\(address\) LIKE '% ST%' OR UPPER\(address\) LIKE '% STREET%'\) AND UPPER\(address\) LIKE '% ASCOT%'$/.test(w.where), 'the rest of the address in the query: ' + w.where); eq(w.words.map(x => x[0]), ['ST', 'ASCOT'], 'the rest of the address (state and postcode dropped)');
  eq(C.addrKeep([{ address: '2/12 Smith Street, Ascot' }, { address: '12 Smithfield Road, Ascot' }, { address: '12 Smith Street, Hamilton' }], w.words).map(a => a.address), ['2/12 Smith Street, Ascot'], 'filtered by the rest');
  eq(C.tmFwd(-27.4698, 153.0251).map(v => Math.round(v)), [502480, 6961528, 56], 'MGA (as Groundwork and Griddy)');
  ok(C.inQld(-27.47, 153.02) && !C.inQld(-33.87, 151.21) && C.inAus(-33.87, 151.21), 'Queensland and Australia');
  console.log('RAINDOWN CORE OK:', n, 'checks');
})().catch(e => { console.error('RAINDOWN CORE FAIL:', e.message.slice(0, 1500)); process.exit(1); });
