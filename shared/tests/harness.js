// Headless Chrome for Rationale, Holdback and Scrape (opt.route answers a tool's own requests first): the relay answers from the Brisbane fixture, map tiles and searches from canned answers.
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const FX = fs.readFileSync(path.join(__dirname, 'brisbane_ifd.txt'), 'utf8'), TPZ = fs.readFileSync(path.join(__dirname, 'Point_ECnorth_synthetic.zip'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
async function open(tool, opt) {
  opt = opt || {};
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: opt.viewport || { width: 1440, height: 1000 }, acceptDownloads: true }), errs = [], log = { relay: 0 };
  page.on('pageerror', e => errs.push(String(e).slice(0, 400))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route(u => !/^(file|blob|data|about):/.test(u.protocol), async r => {
    const u = new URL(r.request().url()), cors = { 'Access-Control-Allow-Origin': '*' };
    if (opt.http && r.request().url().startsWith(opt.http)) return r.continue();   // the page itself, served over http (for what file:// can't fetch)
    if (opt.route) { const ans = await opt.route(u, log); if (ans === 'abort') return r.abort(); if (ans) return r.fulfill(Object.assign({ status: 200, headers: cors, contentType: 'application/json' }, ans)); }
    if (u.hostname === 'arr-ifd.jamesblyth85.workers.dev') { if (/^\/tp\//.test(u.pathname)) { log.tp = (log.tp || 0) + 1; if (opt.relayDown || opt.tpDown) return r.abort(); return r.fulfill({ status: 200, headers: cors, contentType: 'application/zip', body: TPZ }); } log.relay++; log.q = u.search; if (opt.relayDown) return r.abort(); return r.fulfill({ status: 200, headers: Object.assign({ 'X-Relay': 'arr-ifd/3' }, cors), contentType: 'text/plain', body: FX }); }
    if (/png|tile|export/.test(u.pathname) || u.hostname.includes('tile')) return r.fulfill({ status: 200, headers: cors, contentType: 'image/png', body: PNG });
    if (u.hostname === 'spatial-gis.information.qld.gov.au') return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ features: [{ attributes: { address: '343 Progress Road, Wacol', lotplan: '1SP1', latitude: -27.5953, longitude: 152.9300, address_status: 'P' } }] }) });
    return r.abort();
  });
  if (!opt.locked) await page.addInitScript(k => { try { sessionStorage.setItem(k, '1'); localStorage.clear(); } catch (e) {} }, tool + '.open');
  await page.goto((opt.http ? opt.http + tool + '/index.html' : 'file://' + path.join(__dirname, '..', '..', tool, 'index.html')) + (opt.query || ''));
  await page.waitForFunction(() => window.Site && document.querySelector('.leaflet-container'));
  return { browser, page, errs, log };
}
module.exports = { open, FX, TPZ };
