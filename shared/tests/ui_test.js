// Rationale and Holdback in headless Chrome. NODE_PATH=/opt/npm-tools/node_modules node shared/tests/ui_test.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { open, FX } = require('./harness.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hy-')), SHOTS = process.env.SHOTS || '';
async function dl(page, sel) { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); const f = path.join(tmp, d.suggestedFilename()); await d.saveAs(f); return { name: d.suggestedFilename(), text: fs.readFileSync(f, 'utf8'), file: f }; }
const place = page => page.evaluate(() => Site.setPlace({ lat: -27.4698, lon: 153.0251, address: '1 Test Street, Brisbane City', from: 'qld' }, true));

(async () => {
  // ---------------------------------------------------------------- Rationale
  { const { browser, page, errs, log } = await open('rationale');
    await place(page); await page.waitForFunction(() => Site.now().table);
    ok(log.relay === 1 && /Default Current \(2030\)/.test(await page.$eval('#ifdSel', s => s.selectedOptions[0].textContent)), 'the IFD through the relay, the Data Hub default chosen');
    ok(/78\.0 mm\/h/.test(await page.$eval('#ifdInfo', e => e.textContent)), '1I10 shown');
    await page.fill('#pName', 'UI test'); await page.fill('#cat tr[data-i="0"] [data-f=area]', '2000'); await page.fill('#cat tr[data-i="0"] [data-f=fi]', '0.9');
    await page.click('#add'); await page.fill('#cat tr[data-i="1"] [data-f=area]', '1500'); await page.selectOption('#cat tr[data-i="1"] [data-f=mode]', 'land'); await page.fill('#cat tr[data-i="1"] [data-f=tc]', '12');
    const rows = await page.$$eval('#res tr', T => T.map(r => [...r.cells].map(c => c.childNodes[0] ? c.childNodes[0].textContent.trim() : '')));
    ok(rows[1][0] === 'Catchment 1' && rows[1][10] === '186.7' && rows[1][4] === '52.7', 'catchment 1: 52.7 to 186.7 L/s');
    ok(rows[2][10] === '88.2', 'catchment 2: 88.2 L/s in the 1%'); ok(rows[3][0] === 'All to one point' && rows[3][10] === '228.2', 'joined: 228.2 L/s');
    await page.click('#unitTabs [data-u=m3]'); ok(/0\.187/.test(await page.$eval('#res', t => t.textContent)), 'm³/s'); await page.click('#unitTabs [data-u=ls]');
    // tc build-up
    await page.click('#cat [data-tc="0"]'); await page.click('#tcTabs [data-k=parts]'); await page.fill('#tcSL', '30'); await page.fill('#tcSS', '2'); await page.click('#tcLegAdd'); await page.fill('#tcLegs [data-g=L]', '60'); await page.fill('#tcLegs [data-g=V]', '1.2');
    ok(/tc = 18\.9 min/.test(await page.$eval('#tcOut', e => e.textContent)), 'tc built up: 5 + 13.0 + 0.8 = 18.9 min');
    if (SHOTS) await page.screenshot({ path: SHOTS + '/rationale_tc.png' });
    await page.click('#tcOk'); ok((await page.$eval('#cat tr[data-i="0"] [data-f=tc]', e => e.value)) === '18.9', 'the tc goes into the table');
    const csv = await dl(page, '#csv'); ok(/^Rationale_UI_test\.csv$/.test(csv.name) && /Catchment 1,1% AEP,1\.2,0\.88,1,18\.9,/.test(csv.text), 'CSV with the working');
    const sv = await dl(page, '#save'); const J = JSON.parse(sv.text); ok(J.tool === 'Rationale' && J.P.cats.length === 2 && /\[STARTTXT\]/.test(J.site.raw), 'saved, with the Data Hub answer in it');
    await page.evaluate(() => window.__rationale.report()); ok(/Rational method calculation/.test(await page.$eval('#report', e => e.textContent)), 'the calc sheet');
    if (SHOTS) { await page.screenshot({ path: SHOTS + '/rationale.png', fullPage: false }); await page.emulateMedia({ media: 'print' }); await page.pdf({ path: SHOTS + '/rationale.pdf', format: 'A4' }); await page.emulateMedia({ media: 'screen' }); }
    // open the saved file in a fresh page, the relay down: the same answers, nothing fetched
    const b = await open('rationale', { relayDown: true }); await b.page.setInputFiles('#openFile', sv.file); await b.page.waitForFunction(() => document.querySelector('#res'));
    const rows2 = await b.page.$$eval('#res tr', T => T.map(r => [...r.cells].map(c => c.childNodes[0] ? c.childNodes[0].textContent.trim() : '')));
    ok(JSON.stringify(rows2.slice(1)) === JSON.stringify((await page.$$eval('#res tr', T => T.map(r => [...r.cells].map(c => c.childNodes[0] ? c.childNodes[0].textContent.trim() : '')))).slice(1)) && b.log.relay === 0, 'reopened: the same flows, without asking the Data Hub again');
    ok(b.errs.length === 0, 'no errors (reopened): ' + b.errs.join(' | ')); await b.browser.close();
    ok(errs.length === 0, 'no errors: ' + errs.join(' | ')); await browser.close(); }

  // the relay out of reach: the Data Hub link, and a saved results file
  { const { browser, page, errs } = await open('rationale', { relayDown: true });
    await place(page); await page.waitForFunction(() => /could not be reached/.test(document.getElementById('ifdStatus').textContent));
    ok(/data\.arr-software\.org\/\?lon_coord=153\.02510&lat_coord=-27\.46980/.test(await page.$eval('#ifdStatus a', a => a.href)), 'the Data Hub link for the point');
    const f = path.join(tmp, 'saved.txt'); fs.writeFileSync(f, FX); await page.setInputFiles('#ifdFile', f); await page.waitForFunction(() => Site.now().table);
    ok(/saved Data Hub file/.test(await page.$eval('#ifdStatus', e => e.textContent)), 'built from the saved file');
    ok(errs.length === 0, 'no errors (relay down): ' + errs.join(' | ')); await browser.close(); }

  // the password screen
  { const { browser, page } = await open('rationale', { locked: true });
    ok(await page.$eval('html', h => h.classList.contains('locked')) && await page.isVisible('#gateP'), 'locked to begin with');
    await page.fill('#gateP', '0000'); await page.click('#gate button'); ok(/Wrong/.test(await page.$eval('#gateM', e => e.textContent)), 'a wrong password'); await browser.close(); }

  // ---------------------------------------------------------------- Holdback
  { const { browser, page, errs } = await open('holdback');
    await place(page); await page.waitForFunction(() => Site.now().table);
    await page.fill('#pName', 'OSD test'); await page.fill('#pBy', 'JB'); await page.fill('#cats [data-f=area]', '2000'); await page.fill('#cats [data-f=osdArea]', '1600'); await page.fill('#cats tr[data-k=pre] [data-f=tc]', '10'); await page.fill('#sRL', '10');
    ok((await page.$eval('#byArea', e => e.textContent)) === '400', 'bypass area: the rest of the site');
    ok(/126\.6/.test(await page.$eval('[data-pre="1"]', e => e.textContent)), 'PSD 1%: 126.6 L/s');
    await page.click('#auto'); await page.waitForFunction(() => /Sized|Could/.test(document.getElementById('autoMsg').textContent), null, { timeout: 60000 });
    ok(/Sized/.test(await page.$eval('#autoMsg', e => e.textContent)), 'auto-sized');
    const sum = await page.$eval('.sum', e => e.textContent); ok(/All met/.test(sum), 'all met: ' + sum);
    const oris = await page.$$eval('#ori tr[data-o]', T => T.map(r => [r.querySelector('[data-g=d]').value, r.querySelector('[data-g=inv]').value, r.cells[3].textContent]));
    ok(oris.length === 3 && oris[0][1] === '0' && /^10\.000$/.test(oris[0][2]), 'three orifices, the first on the floor (RL 10.000): ' + JSON.stringify(oris));
    const res = await page.$$eval('#res tr', T => T.slice(1).map(r => r.cells[9].textContent)); ok(res.every(x => /✓/.test(x)), 'every AEP ✓');
    ok(await page.$('#chart svg') && /15 minute storm|10 minute storm|minute storm/.test(await page.$eval('#chart svg', s => s.textContent)), 'the hydrograph');
    const st = await dl(page, '#sst'); ok(/Depth \(m\),RL \(m AHD\),Storage \(m3\),Orifice 1/.test(st.text), 'stage-storage CSV');
    if (SHOTS) await page.screenshot({ path: SHOTS + '/holdback.png', fullPage: true });
    // a smaller orifice by hand: re-checked, now marked as entered
    await page.fill('#ori tr[data-o="0"] [data-g=d]', '400'); await page.waitForTimeout(100);
    ok(/over/.test(await page.$eval('.sum', e => e.textContent)) && (await page.$eval('#ori tr[data-o="0"]', r => r.cells[4].textContent)) === 'entered', 'a 400 mm first orifice lets too much out');
    await page.fill('#ori tr[data-o="0"] [data-g=d]', oris[0][0]); await page.waitForTimeout(100); ok(/All met/.test(await page.$eval('.sum', e => e.textContent)), 'back again');
    const sv = await dl(page, '#save'); const J = JSON.parse(sv.text); ok(J.tool === 'Holdback' && J.P.areaAuto > 0 && J.P.ori.length === 3 && J.P.author === 'JB', 'saved');
    await page.evaluate(() => window.__holdback.report()); const rep = await page.$eval('#report', e => e.textContent); ok(/preliminary sizing/.test(rep) && /JB/.test(rep) && !/object Object/.test(rep), 'the report');
    if (SHOTS) { await page.emulateMedia({ media: 'print' }); await page.pdf({ path: SHOTS + '/holdback.pdf', format: 'A4' }); await page.emulateMedia({ media: 'screen' }); }
    const b = await open('holdback', { relayDown: true }); await b.page.setInputFiles('#openFile', sv.file); await b.page.waitForFunction(() => document.querySelector('.sum'));
    ok(/All met/.test(await b.page.$eval('.sum', e => e.textContent)) && (await b.page.$eval('#sArea', e => e.placeholder)) === 'auto: ' + J.P.areaAuto.toLocaleString('en-AU', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), 'reopened: the same tank, still checked');
    ok(b.errs.length === 0, 'no errors (reopened): ' + b.errs.join(' | ')); await b.browser.close();
    // the bypass over the PSD on its own
    await page.click('#psdBox summary'); await page.fill('#psd [data-psd="1"]', '20'); await page.click('#auto'); await page.waitForFunction(() => /Sized|Could/.test(document.getElementById('autoMsg').textContent));
    ok(/bypasses the storage gives more than the PSD/.test(await page.$eval('#autoMsg', e => e.textContent)), 'a PSD the bypass alone exceeds: said so');
    ok(errs.length === 0, 'no errors: ' + errs.join(' | ')); await browser.close(); }

  // narrow screens
  { const { browser, page, errs } = await open('holdback', { viewport: { width: 400, height: 860 } }); await place(page); await page.waitForFunction(() => Site.now().table);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'fits a phone'); if (SHOTS) await page.screenshot({ path: SHOTS + '/holdback_phone.png' });
    ok(errs.length === 0, 'no errors (phone): ' + errs.join(' | ')); await browser.close(); }
  console.log('ui: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
