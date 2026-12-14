// Copied from Raindown (toolbelt/raindown/src/core.js, iteration 5) so this tool needs nothing from Raindown to run.
// Raindown core: no page, no map. Reads the ARR Data Hub's text answer, turns it into tidy CSV tables, writes zip files and
// reads addresses. Used by the page (window.RaindownCore) and by the tests in Node (module.exports).
(function (root) {
  'use strict';

  // ---- the Data Hub layers (the names of the boxes on its own form) and the blocks each one brings back
  const LAYERS = {
    BoMIFD: { name: 'Default IFD depths', tags: ['RECIFD'] },
    AllIFDDatasets: { name: 'All IFD datasets', tags: ['ALLIFD'] },
    CCAdjIFDDatasets: { name: 'Climate change adjusted IFD datasets', tags: ['CCADJIFD'] },
    TemporalPatterns: { name: 'Temporal patterns (point)', tags: ['TP'] },
    ArealTemporalPatterns: { name: 'Temporal patterns (areal)', tags: ['ATP'] },
    StormLosses: { name: 'Storm losses', tags: ['LOSSES'] },
    CCAdjLosses: { name: 'Climate change adjusted losses', tags: ['CCADJLOSSES'] },
    Preburst: { name: 'Median pre-burst depths and ratios', tags: ['PREBURST'] },
    OtherPreburst: { name: 'Other pre-burst depths and ratios (10%, 25%, 75%, 90%)', tags: ['PREBURST10', 'PREBURST25', 'PREBURST75', 'PREBURST90'] },
    ARFParams: { name: 'ARF parameters', tags: ['LONGARF', 'SHORTARF', 'ARF'] },
    ClimateChange: { name: 'Climate change factors', tags: ['CCF'] },
    RiverRegion: { name: 'River region', tags: ['RIVREG'] }
  };
  const SETS = {
    ifd: ['BoMIFD', 'AllIFDDatasets'],
    all: ['BoMIFD', 'AllIFDDatasets', 'CCAdjIFDDatasets', 'TemporalPatterns', 'ArealTemporalPatterns', 'StormLosses', 'CCAdjLosses', 'Preburst', 'OtherPreburst', 'ARFParams', 'ClimateChange', 'RiverRegion']
  };
  const HUB = 'https://data.arr-software.org/';
  const WRAPPERS = ['RECIFD', 'ALLIFD', 'CCADJIFD', 'CCF'];

  function hubQuery(lat, lon, layers) { return '?lon_coord=' + (+lon).toFixed(5) + '&lat_coord=' + (+lat).toFixed(5) + '&type=text&' + layers.map(k => k + '=1').join('&'); }
  const hubUrl = (lat, lon, layers) => HUB + hubQuery(lat, lon, layers);

  // ---- the answer: blocks open with a [TAG] line and most close with [END_TAG]; [TAG_META] blocks (time accessed, version, notes) sit
  // inside the block they describe; a plain line just before a block is often its title. Read flat: each tag starts a block that runs to
  // the next tag line, so a block without its END line still reads, and wrappers (RECIFD, ALLIFD, CCADJIFD, CCF) become each block's group.
  function parseHub(text) {
    const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/), blocks = [], out = { version: '', lat: null, lon: null, blocks };
    let cur = null, group = null, title = '';
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, ''), m = /^\s*\[([^\]\r\n]+)\]\s*$/.exec(line);
      if (!m) { if (cur) cur.lines.push(line); else if (line.trim()) { title = line.trim(); const v = /^Data Hub Version,(.+)$/i.exec(title); if (v) out.version = v[1].trim(); } continue; }
      const tag = m[1].trim();
      if (/^END_/.test(tag)) { const t = tag.slice(4); if (WRAPPERS.includes(t)) group = null; cur = null; title = ''; continue; }
      if (tag === 'STARTTXT' || tag === 'ENDTXT') { cur = null; title = ''; continue; }
      // a title line left at the end of the block before (a wrapper, or a block whose END line is missing) belongs to this one
      if (cur && !/_META$/.test(tag)) { const L = cur.lines; let k = L.length - 1; while (k >= 0 && !L[k].trim()) k--; if (k >= 0 && !L[k].includes(',') && !L[k].includes(':')) { title = L[k].trim(); L.splice(k); } }
      if (/_META$/.test(tag)) { const base = tag.slice(0, -5), owner = [...blocks].reverse().find(b => b.tag === base) || cur; cur = { tag, meta: true, lines: [] }; if (owner) owner.metaBlock = cur; continue; }
      cur = { tag, title: title || '', group: WRAPPERS.includes(tag) ? null : group, lines: [] }; title = '';
      if (WRAPPERS.includes(tag)) { group = tag; cur.wrapper = true; }
      blocks.push(cur);
    }
    for (const b of blocks) {
      b.lines = b.lines.filter(l => l.trim());
      b.meta = {}; for (const l of (b.metaBlock ? b.metaBlock.lines : [])) { const i = l.indexOf(','); if (i > 0) { const k = l.slice(0, i).trim(), v = clean(l.slice(i + 1)); if (!(k in b.meta)) b.meta[k] = v; } }
      delete b.metaBlock;
      if (b.tag === 'INPUTDATA') for (const l of b.lines) { const p = l.split(','); if (/^latitude$/i.test(p[0])) out.lat = +p[1]; if (/^longitude$/i.test(p[0])) out.lon = +p[1]; }
    }
    return out;
  }
  // the notes carry HTML (<strong>, <br></br>): plain text in the files
  const clean = v => String(v).replace(/<br\s*\/?>\s*(<\/br>)?/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const kv = b => { const o = {}; for (const l of (b && b.lines) || []) { const i = l.indexOf(','), j = l.indexOf(':'), c = i > 0 && (j < 0 || i < j) ? i : j; if (c > 0) o[l.slice(0, c).trim()] = clean(l.slice(c + 1)); } return o; };
  const find = (H, tag) => H.blocks.find(b => b.tag === tag) || null;
  const has = (H, layer) => LAYERS[layer].tags.some(t => H.blocks.some(b => b.tag === t || b.group === t));
  // what was asked for and did not come back
  const missing = (H, layers) => layers.filter(k => !has(H, k));

  const TABLE_HEAD = /^min \(h\)\\AEP\(%\)/;
  const isTable = b => b && b.lines.length > 1 && TABLE_HEAD.test(b.lines[0]);
  const isPre = b => isTable(b) && /^\s*-?[\d.]+\s*\(\s*-?[\d.]+\s*\)\s*$/.test(b.lines[1].split(',')[1] || '');
  const isIfd = b => isTable(b) && !isPre(b) && /^\s*-?[\d.]+\s*$/.test(b.lines[1].split(',')[1] || '');
  // 'QRA_SEQ_IFD(2025)2030SSP1' -> 'QRA SEQ IFD (2025) 2030 SSP1'
  const prettyTag = t => String(t).replace(/_/g, ' ').replace(/\(/g, ' (').replace(/\)(?=\S)/g, ') ').replace(/(\d{4})(SSP)/g, '$1 $2').replace(/\s+/g, ' ').trim();
  const flat = s => String(s).replace(/[\s_]/g, '').toUpperCase();   // a title that only repeats the tag is no title
  const GROUP_NAME = { RECIFD: 'Default', ALLIFD: 'All datasets', CCADJIFD: 'Climate change adjusted' };
  // an IFD table: durations (min) down the side, AEPs (%) across, depths (mm) as the Data Hub wrote them
  function ifdTable(b) {
    const head = b.lines[0].split(','), aeps = head.slice(1).map(Number), durs = [], hours = [], depth = [], text = [];
    for (const l of b.lines.slice(1)) { const c = l.split(','), m = /^\s*([\d.]+)\s*(?:\(\s*([\d.]+)\s*\))?/.exec(c[0]); if (!m) continue; durs.push(+m[1]); hours.push(m[2] != null ? +m[2] : +m[1] / 60); text.push(c.slice(1).map(s => s.trim())); depth.push(c.slice(1).map(Number)); }
    return { tag: b.tag, name: b.title && flat(b.title) !== flat(b.tag) ? b.title : prettyTag(b.tag), group: b.group, groupName: GROUP_NAME[b.group] || '', aeps, durs, hours, depth, text, meta: b.meta };
  }
  const ifdTables = H => H.blocks.filter(isIfd).map(ifdTable);
  function preTable(b) {
    const head = b.lines[0].split(','), aeps = head.slice(1).map(Number), rows = [];
    for (const l of b.lines.slice(1)) { const c = l.split(','), m = /^\s*([\d.]+)\s*(?:\(\s*([\d.]+)\s*\))?/.exec(c[0]); if (!m) continue; rows.push({ min: +m[1], h: m[2] != null ? +m[2] : +m[1] / 60, cells: c.slice(1).map(s => { const q = /^\s*(-?[\d.]+)\s*\(\s*(-?[\d.]+)\s*\)/.exec(s) || []; return [q[1] || '', q[2] || '']; }) }); }
    return { tag: b.tag, aeps, rows, meta: b.meta };
  }
  // the depth at a duration and AEP, by log-log reading between tabulated values (for the summary figures only)
  function depthAt(t, min, aep) {
    const ai = t.aeps.findIndex(a => Math.abs(a - aep) < 1e-6); if (ai < 0) return null;
    const i = t.durs.findIndex(d => Math.abs(d - min) < 1e-6); if (i >= 0) return t.depth[i][ai];
    let k = 0; while (k < t.durs.length - 1 && t.durs[k + 1] < min) k++; if (min < t.durs[0] || min > t.durs[t.durs.length - 1]) return null;
    const d0 = t.depth[k][ai], d1 = t.depth[k + 1][ai], f = Math.log(min / t.durs[k]) / Math.log(t.durs[k + 1] / t.durs[k]); return Math.exp(Math.log(d0) + f * (Math.log(d1) - Math.log(d0)));
  }

  // ---- CSV
  const q = v => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = rows => rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
  const aepHead = a => (+a.toFixed(2)) + '% AEP';
  const hrs = h => +(+h).toFixed(4);
  function ifdCsv(t, kind) {
    const rows = [['Duration (min)', 'Duration (h)'].concat(t.aeps.map(a => aepHead(a) + (kind === 'intensity' ? ' (mm/h)' : ' (mm)')))];
    t.durs.forEach((d, i) => rows.push([d, hrs(t.hours[i])].concat(kind === 'intensity' ? t.depth[i].map(v => isFinite(v) ? (v / (d / 60)).toFixed(2) : '') : t.text[i])));
    return csv(rows);
  }
  function preCsv(p) {
    const head = ['Duration (min)', 'Duration (h)']; for (const a of p.aeps) head.push(aepHead(a) + ' depth (mm)', aepHead(a) + ' ratio');
    return csv([head].concat(p.rows.map(r => [r.min, hrs(r.h)].concat(...r.cells))));
  }
  const linesCsv = b => b.lines.map(l => l).join('\r\n') + '\r\n';   // the block's own lines: already comma separated

  // ---- the files for a download. H: the parsed answer; raw: the answer as received; set: 'ifd' | 'all'; zips: { point, areal } ({ name, bytes } or { error });
  // place: { label, lat, lon, address, lotplan }; drains: { bom: [{ name, bytes }], coef: coefficientTable() or null }. Returns [{ name, data (string | Uint8Array), store }] (paths inside the zip folder)
  function files(H, raw, set, zips, place, drains) {
    const F = [], add = (name, data, store) => F.push({ name, data, store: !!store }), used = new Set(), uniq = n => { let k = n, i = 2; while (used.has(k.toLowerCase())) k = n.replace(/(\.\w+)$/, ' (' + i++ + ')$1'); used.add(k.toLowerCase()); return k; };
    const safe = s => String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90);
    add('ARR Data Hub ' + (+place.lat).toFixed(5) + ' ' + (+place.lon).toFixed(5) + '.txt', raw);   // the point as it was sent
    for (const t of ifdTables(H)) { const dir = 'IFD/' + (t.groupName ? t.groupName + '/' : ''), n = safe(t.name); add(uniq(dir + n + ' - depths (mm).csv'), ifdCsv(t, 'depth')); add(uniq(dir + n + ' - intensities (mm per h).csv'), ifdCsv(t, 'intensity')); }
    if (set === 'all') {
      const PRE = { PREBURST: 'Median', PREBURST10: '10th percentile', PREBURST25: '25th percentile', PREBURST75: '75th percentile', PREBURST90: '90th percentile' };
      for (const b of H.blocks) if (isPre(b)) add(uniq('Pre-burst/' + (PRE[b.tag] || prettyTag(b.tag)) + ' depths and ratios.csv'), preCsv(preTable(b)));
      const L = find(H, 'LOSSES'); if (L) add('Losses/Storm losses.csv', linesCsv(L));
      const CL = find(H, 'CCADJLOSSES'); if (CL) add('Losses/Climate change adjusted losses.csv', linesCsv(CL));
      for (const t of ['LONGARF', 'SHORTARF', 'ARF']) { const b = find(H, t); if (b) add('ARF parameters' + (t === 'LONGARF' ? ' (long duration)' : t === 'SHORTARF' ? ' (short duration)' : '') + '.csv', linesCsv(b)); }
      const R = find(H, 'RIVREG'); if (R) add('River region.csv', linesCsv(R));
      // climate change: the rainfall factors of every SSP stacked in one table; loss factors and temperature changes as they come
      const cc = H.blocks.filter(b => b.group === 'CCF'), ssp = cc.filter(b => /^SSP/i.test(b.tag) && b.lines.length > 1);
      if (ssp.length) { const head = ['Scenario', 'Year'].concat(ssp[0].lines[0].split(',').slice(1)); add('Climate change/Rainfall factors.csv', csv([head].concat(...ssp.map(b => b.lines.slice(1).map(l => [b.tag].concat(l.split(','))))))); }
      const CCN = { CLIMATE_CHANGE_INITIAL_LOSS: 'Initial loss factors', CLIMATE_CHANGE_CONTINUING_LOSS: 'Continuing loss factors', TEMPERATURE_CHANGES: 'Temperature changes' };
      for (const b of cc) if (!ssp.includes(b) && b.lines.length) { const t = prettyTag(b.tag).replace(/^Climate Change /i, '').toLowerCase(); add(uniq('Climate change/' + safe(CCN[b.tag.toUpperCase()] || t.charAt(0).toUpperCase() + t.slice(1)) + '.csv'), linesCsv(b)); }
      for (const k of ['point', 'areal']) { const z = zips && zips[k]; if (z && z.bytes) add('Temporal patterns/' + z.name, z.bytes, true); }
      // anything else the Data Hub sent (a layer added later): kept as it came
      const known = new Set(['INPUTDATA', 'TP', 'ATP', 'LOSSES', 'CCADJLOSSES', 'LONGARF', 'SHORTARF', 'ARF', 'RIVREG'].concat(WRAPPERS));
      for (const b of H.blocks) if (!known.has(b.tag) && !b.wrapper && !isTable(b) && b.group !== 'CCF' && b.lines.length) add(uniq('Other/' + safe(prettyTag(b.tag)) + '.csv'), linesCsv(b));
    }
    // DRAINS: the files its hydrology import reads, named and laid out as it knows them
    if (set === 'all') { const sl = drainsLosses(raw, place.lat, place.lon); if (sl) add('DRAINS/Storm_Losses.txt', sl); const z = zips && zips.point; if (z && z.bytes) add('DRAINS/Temporal_Patterns.zip', z.bytes, true); }
    for (const b of (drains && drains.bom) || []) add(uniq('DRAINS/' + safe(b.name)), b.bytes, false);
    if (drains && drains.coef && drains.coef.missing.length < COEF_OUT.length) add(drains.coef.fitted ? 'DRAINS/IFD_coefficients_fitted.csv' : 'DRAINS/IFD_coefficients.csv', drains.coef.csv);
    return F;
  }

  // ---- DRAINS: the files its hydrology import takes, laid out exactly as the ones it is known to read
  // the lines of a block as they came (from its [TAG] line to its [END_TAG] line, which may carry text after it)
  function rawBlock(raw, tag) {
    const L = String(raw || '').replace(/\r\n?/g, '\n').split('\n'), i = L.findIndex(l => l.trim() === '[' + tag + ']'); if (i < 0) return null;
    const j = L.findIndex((l, k) => k > i && l.trim().startsWith('[END_' + tag + ']')); if (j < 0) return null;
    return { lines: L.slice(i + 1, j), end: L[j].trim() };
  }
  // Storm_Losses.txt: the input point, the storm losses and the median pre-burst, as the Data Hub wrote them in the file DRAINS reads
  // (no version line; pre-burst AEPs as whole numbers, from 60 minutes; the end of the pre-burst block as that file has it)
  function drainsLosses(raw, lat, lon) {
    const I = rawBlock(raw, 'INPUTDATA'), L = rawBlock(raw, 'LOSSES'), P = rawBlock(raw, 'PREBURST'); if (!L || !P) return null;
    const ll = I ? I.lines.filter(l => /^(Latitude|Longitude),/.test(l.trim())).map(l => l.trim()) : [];
    const input = ll.length === 2 ? ll : ['Latitude,' + (+lat).toFixed(6), 'Longitude,' + (+lon).toFixed(6)];
    const loss = L.lines.map(l => l.trim()).filter(Boolean).map(l => /^Note,/.test(l) ? 'Note,' + clean(l.slice(5)) : l), pre = [];
    let meta = false;
    for (const l0 of P.lines) {
      const l = l0.trim(); if (!l) continue;
      if (l === '[PREBURST_META]') { meta = true; pre.push(l); continue; }
      if (meta) { pre.push(/^Note,/.test(l) ? 'Note,' + clean(l.slice(5)) : l); continue; }
      if (TABLE_HEAD.test(l)) { const c = l.split(','); pre.push([c[0]].concat(c.slice(1).map(v => String(+v))).join(',')); continue; }
      const m = /^\s*([\d.]+)\s*\(/.exec(l); if (m && +m[1] < 60) continue; pre.push(l);
    }
    return ['Results - ARR Data Hub', '[STARTTXT]', '', 'Input Data Information', '[INPUTDATA]'].concat(input, ['[END_INPUTDATA]', '', 'Storm Losses', '[LOSSES]'], loss,
      ['[END_LOSSES]', '', 'Median Preburst Depths and Ratios', '[PREBURST]'], pre, ['[END_PREBURST]From preburst class', '', '', '', '[ENDTXT]']).join('\n');
  }
  // the BoM 2016 design rainfall page for the point (the user downloads its CSV files and copies its coefficients there: the Bureau does not allow its site to be scraped)
  const bomCell = (lat, lon) => [Math.floor(Math.abs(lat) / 0.025), Math.floor(Math.abs(lon) / 0.025)].join(',');
  const bomPage = (lat, lon) => 'https://www.bom.gov.au/water/designRainfalls/revised-ifd/?coordinate_type=dd&latitude=' + (+lat).toFixed(4) + '&longitude=' + (+lon).toFixed(4) + '&sdmin=true&sdhr=true&sdday=true&user_label=&values=depths&update=&year=2016&design=ifds';
  // a CSV saved from that page: what it is and where it is for
  function bomCsv(text) {
    const t = String(text || ''), L = t.replace(/\r\n?/g, '\n').split('\n');
    if (!/^Copyright Commonwealth of Australia \d{4} Bureau of Meteorology/.test(L[0] || '')) return null;
    const rc = L.find(l => /^Requested coordinate:/.test(l)), m = rc && /Latitude,(-?[\d.]+),Longitude,(-?[\d.]+)/.exec(rc), title = (L.find(l => /Design Rainfall (Depth|Intensity)/i.test(l)) || '').trim();
    const head = L.find(l => /^Duration,Duration in min,/.test(l)) || '', cols = head.split(',').slice(2).filter(Boolean);
    return { title, lat: m ? +m[1] : null, lon: m ? +m[2] : null, issued: ((L.find(l => /^Issued:/.test(l)) || '').split(',')[1] || '').trim(), cols, rows: L.filter(l => /^\d[\d.]* (min|hour)/.test(l)).length, depth: /Depth/i.test(title), all: /^All Design/i.test(title) };
  }
  // coefficient tables copied from the BoM page (IFD and very frequent, one paste or two): the C0 to C6 rows under each header of AEPs or EYs
  const COEF_IFD = ['63.2%', '50%', '20%', '10%', '5%', '2%', '1%'], COEF_VF = ['12EY', '6EY', '4EY', '3EY', '2EY', '0.5EY', '0.2EY'], COEF_OUT = ['63.2%', '0.5EY', '0.2EY', '10%', '5%', '2%', '1%'];
  const coefLabel = s => { const t = String(s).replace(/[#*\s]/g, '').toUpperCase(); let m = /^(\d+(?:\.\d+)?)%$/.exec(t); if (m) return (+m[1]) + '%'; m = /^(\d+(?:\.\d+)?)EY$/.exec(t); return m ? (+m[1]) + 'EY' : null; };
  function parseCoefficients(text) {
    const cols = {}, notes = []; let labels = null, block = 0, rowsHere = 0;
    const split = l => l.split(/\t|,|\s{2,}|\s(?=[-+]?\d)/).map(x => x.trim()).filter(Boolean);
    for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
      const c = split(raw); if (!c.length) continue;
      const labs = c.map(coefLabel).filter(Boolean);
      if (labs.length >= 3 && labs.length >= c.length - 1) { labels = labs; block++; rowsHere = 0; continue; }
      const m = /^C([0-6])$/i.exec(c[0]); if (!m) continue;
      const vals = c.slice(1).filter(v => /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v)); if (!vals.length) continue;
      if (+m[1] === 0 && rowsHere) { labels = null; block++; rowsHere = 0; }   // a second table without its header
      if (!rowsHere && !labels) { if (!block) block = 1; labels = vals.length === 7 ? (block === 1 ? COEF_IFD : COEF_VF) : null; if (labels) notes.push('No header row: the ' + (block === 1 ? 'first' : 'second') + ' table is taken as ' + (block === 1 ? 'IFD (63.2% to 1%)' : 'very frequent (12EY to 0.2EY)') + '.'); }
      if (!labels) continue; rowsHere++;
      labels.forEach((lab, k) => { if (vals[k] != null) (cols[lab] = cols[lab] || [])[+m[1]] = vals[k]; });
    }
    const full = Object.keys(cols).filter(k => cols[k].filter(v => v != null).length === 7);
    return { cols, full, notes };
  }
  // the block DRAINS's hydrology import takes: 63.2%, then 0.5EY and 0.2EY from the very frequent table (not 50% and 20%), then 10% to 1%
  function coefficientTable(P) {
    const missing = COEF_OUT.filter(k => !P.full.includes(k)), rows = [['Coefficient'].concat(COEF_OUT)];
    for (let i = 0; i <= 6; i++) rows.push(['C' + i].concat(COEF_OUT.map(k => (P.cols[k] || [])[i] || '')));
    return { rows, missing, fitted: !!P.fitted, worst: P.worst, table: P.table, csv: rows.map(r => r.join(',')).join('\r\n') + '\r\n', tsv: rows.map(r => r.join('\t')).join('\n') };
  }

  // ---- IFD coefficients fitted to the BoM 2016 depths the Data Hub carries (its BoM IFD table: BoM's published depths to one decimal, 5 min to 7 days;
  // 39.35% and 18.13% are BoM's 0.5EY and 0.2EY). BoM's form: depth = e^(C0 + C1 ln T + ... + C6 (ln T)^6), T in minutes. Weighted least squares on ln(depth),
  // each value weighted by the rounding it carries (0.05 mm below 100 mm, 0.5 mm from 100 mm). Not BoM's published numbers: the curve, not the digits, is what matches.
  const FIT_NOTE = "within 0.75% of BoM's own coefficient curves from 5 minutes to 7 days in testing (BoM's own coefficients are within 0.5% of its published depths); below 5 minutes they can differ by a few per cent";
  const FIT_AEP = { '63.2%': 63.2, '0.5EY': 39.35, '0.2EY': 18.13, '10%': 10, '5%': 5, '2%': 2, '1%': 1 };
  function lsq(A, b) {   // least squares by Householder QR (A: m rows x n columns, scaled columns), returns x
    const m = A.length, n = A[0].length, R = A.map(r => r.slice()), y = b.slice();
    for (let k = 0; k < n; k++) {
      let nrm = 0; for (let i = k; i < m; i++) nrm += R[i][k] * R[i][k]; nrm = Math.sqrt(nrm); if (!nrm) continue;
      const a = R[k][k] > 0 ? -nrm : nrm, v = []; for (let i = k; i < m; i++) v.push(R[i][k]); v[0] -= a; let vv = 0; for (const t of v) vv += t * t; if (!vv) continue;
      for (let j = k; j < n; j++) { let d = 0; for (let i = k; i < m; i++) d += v[i - k] * R[i][j]; d *= 2 / vv; for (let i = k; i < m; i++) R[i][j] -= d * v[i - k]; }
      let d = 0; for (let i = k; i < m; i++) d += v[i - k] * y[i]; d *= 2 / vv; for (let i = k; i < m; i++) y[i] -= d * v[i - k];
    }
    const x = new Array(n).fill(0); for (let k = n - 1; k >= 0; k--) { let s2 = y[k]; for (let j = k + 1; j < n; j++) s2 -= R[k][j] * x[j]; x[k] = s2 / R[k][k]; }
    return x;
  }
  function fitPoly(mins, depths) {
    const rows = [], rhs = []; mins.forEach((t, i) => { const d = depths[i]; if (!(d > 0 && t > 0)) return; const w = d / (d >= 100 ? 0.5 : 0.05), x = Math.log(t); rows.push([0, 1, 2, 3, 4, 5, 6].map(p => w * Math.pow(x, p))); rhs.push(w * Math.log(d)); });
    if (rows.length < 8) return null;
    const sc = [0, 1, 2, 3, 4, 5, 6].map(j => Math.sqrt(rows.reduce((s2, r) => s2 + r[j] * r[j], 0)) || 1), c = lsq(rows.map(r => r.map((v, j) => v / sc[j])), rhs);
    return c.map((v, j) => v / sc[j]);
  }
  const bomNum = v => Math.abs(v) < 1e-4 && v !== 0 ? v.toExponential(7).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(parseFloat(v.toPrecision(8)));   // as BoM writes them: 0.90187329, 7.9207377e-5
  const coefDepth = (C, t) => Math.exp(C.reduce((s2, c, i) => s2 + c * Math.pow(Math.log(t), i), 0));
  // the coefficient block, fitted: { cols, full, notes, fitted: true, table, worst } (the same shape as parseCoefficients, for coefficientTable)
  function fitCoefficients(H) {
    const t = ifdTables(H).find(x => /^BOMIFD/i.test(x.tag)); if (!t) return null;
    const cols = {}, num = {}; let worst = 0;
    for (const [lab, aep] of Object.entries(FIT_AEP)) {
      const ai = t.aeps.findIndex(a => Math.abs(a - aep) < 1e-6); if (ai < 0) continue;
      const mins = t.durs.filter((d, i) => isFinite(t.depth[i][ai])), deps = t.durs.map((d, i) => t.depth[i][ai]).filter(isFinite), C = fitPoly(mins, deps); if (!C) continue;
      num[lab] = C; cols[lab] = C.map(bomNum);
      mins.forEach((m, i) => { worst = Math.max(worst, Math.abs(coefDepth(C, m) / deps[i] - 1)); });
    }
    return { cols, num, full: Object.keys(cols), notes: [], fitted: true, table: t.name, from: t.durs[0], to: t.durs[t.durs.length - 1], worst };
  }

  // ---- zip: deflated where the browser can (CompressionStream), stored otherwise and for files already compressed
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  const utf8 = s => new TextEncoder().encode(s);
  async function deflate(u) {
    if (typeof CompressionStream === 'undefined') return null;
    try { const cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter(); w.write(u); w.close(); return new Uint8Array(await new Response(cs.readable).arrayBuffer()); } catch (e) { return null; }
  }
  function dosTime(d) { return [((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF]; }
  // list: [{ name, data, store }] -> Uint8Array of the zip
  async function zip(list, when) {
    const d = when || new Date(), [tm, dt] = dosTime(d), parts = [], central = []; let off = 0;
    for (const f of list) {
      const name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : new Uint8Array(f.data), crc = crc32(data);
      let body = data, method = 0; if (!f.store) { const z = await deflate(data); if (z && z.length < data.length) { body = z; method = 8; } }
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true); h.setUint16(10, tm, true); h.setUint16(12, dt, true);
      h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, body);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, method, true); c.setUint16(12, tm, true); c.setUint16(14, dt, true);
      c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name); off += 30 + name.length + body.length;
    }
    const cdSize = central.reduce((s, p) => s + p.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, list.length, true); e.setUint16(10, list.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
    const all = parts.concat(central, [new Uint8Array(e.buffer)]), out = new Uint8Array(all.reduce((s, p) => s + p.length, 0)); let k = 0; for (const p of all) { out.set(p, k); k += p.length; }
    return out;
  }

  // ---- places
  const inAus = (lat, lon) => lat <= -9 && lat >= -44.5 && lon >= 110 && lon <= 155;
  const inQld = (lat, lon) => lat <= -9 && lat >= -29.2 && lon >= 137.9 && lon <= 153.6;
  // "-27.4698, 153.0251" (either order, comma or space, with or without S / E)
  function parseLatLon(s) {
    const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?\s*$/i.exec(String(s || '')); if (!m) return null;
    let a = +m[1], b = +m[3]; if (/s/i.test(m[2] || '')) a = -Math.abs(a); if (/w/i.test(m[4] || '')) b = -Math.abs(b);
    if (inAus(a, b)) return [a, b]; if (inAus(b, a)) return [b, a]; if (a > 9 && a <= 44.5 && b >= 110 && b <= 155) return [-a, b]; return null;
  }
  // "Lot 3 RP12345", "3RP12345", "3 on SP 200455"
  function parseLotPlan(s) { const m = /^\s*(?:lot\s*)?(\d+[A-Z]?)\s*(?:on\s*)?([A-Z]{1,4})\s*(\d{1,7})\s*$/i.exec(String(s || '')); return m ? (m[1] + m[2] + m[3]).toUpperCase() : null; }
  const STATES = /\b(NSW|VIC|SA|WA|TAS|NT|ACT|New South Wales|Victoria|South Australia|Western Australia|Tasmania|Northern Territory|Australian Capital Territory)\b/i;
  const TYPES = { RD: 'ROAD', ST: 'STREET', AVE: 'AVENUE', AV: 'AVENUE', DR: 'DRIVE', CT: 'COURT', CRT: 'COURT', PL: 'PLACE', CRES: 'CRESCENT', CR: 'CRESCENT', TCE: 'TERRACE', PDE: 'PARADE', HWY: 'HIGHWAY', LN: 'LANE', BVD: 'BOULEVARD', BLVD: 'BOULEVARD', CL: 'CLOSE', CCT: 'CIRCUIT', ESP: 'ESPLANADE', GR: 'GROVE', WAY: 'WAY', PKWY: 'PARKWAY', SQ: 'SQUARE', ST_: 'STREET' };
  // a Queensland street address to the State's address points: "12/34 Smith St Suburb" -> the query, and the words the rest of the address must start
  function addrWhere(raw) {
    const m = /^(?:(?:unit|u|apt|apartment|flat|shop)?\s*(\w+)\s*\/\s*)?(\d+[A-Za-z]?)(?:\s*-\s*(\d+[A-Za-z]?))?\s+(.+)$/i.exec(String(raw || '').trim()); if (!m) return null;
    const unit = m[1] || null, num = (m[3] ? m[2] + '-' + m[3] : m[2]).toUpperCase(), toks = m[4].replace(STATES, ' ').replace(/\bQ(?:LD|ueensland)\b/i, ' ').replace(/\b\d{4}\b/g, ' ').split(/[\s,]+/).filter(Boolean).map(t => t.replace(/\./g, '').toUpperCase());
    if (!toks.length || toks[0].length < 2) return null;
    const sq = s => s.replace(/'/g, "''");
    let w = "(UPPER(street_number)='" + sq(num) + "' OR street_no_1='" + sq(num) + "' OR street_no_2='" + sq(num) + "') AND UPPER(street_name) LIKE '" + sq(toks[0]) + "%'";
    if (unit) w += " AND UPPER(unit_number)='" + sq(unit.toUpperCase()) + "'";
    // the rest of the address in the query too, each word at the start of a word ("RD" or "ROAD"): the service answers at most 60, and a common number and street fill that
    for (const t of toks.slice(1)) if (t.length >= 2 && /^[A-Z0-9'-]+$/.test(t)) w += TYPES[t] ? " AND (UPPER(address) LIKE '% " + sq(t) + "%' OR UPPER(address) LIKE '% " + TYPES[t] + "%')" : " AND UPPER(address) LIKE '% " + sq(t) + "%'";
    return { where: w, words: toks.slice(1).map(t => [t, TYPES[t] || '']) };
  }
  // keep the candidates whose address has the remaining typed words, in order, each at the start of a word ("rd" also matches "Road")
  function addrKeep(recs, words) {
    return recs.filter(r => { const ws = String(r.address || '').toUpperCase().split(/[\s,]+/); let i = 0; for (const [t, full] of words) { let found = false; while (i < ws.length) { const w = ws[i++]; if (w.startsWith(t) || (full && w === full)) { found = true; break; } } if (!found) return false; } return true; });
  }

  // ---- MGA (GDA2020): Krüger series, as in Griddy and Groundwork
  const TM = (() => { const a = 6378137, f = 1 / 298.257222101, n = f / (2 - f), n2 = n * n, n3 = n2 * n, A = a / (1 + n) * (1 + n2 / 4 + n2 * n2 / 64);
    return { n, A, k0: 0.9996, al: [n / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240] }; })();
  const zoneOf = lon => Math.floor((lon + 180) / 6) + 1;
  function tmFwd(lat, lon, zone) {
    const z = zone || zoneOf(lon), p = lat * Math.PI / 180, dl = (lon - (z * 6 - 183)) * Math.PI / 180, c = 2 * Math.sqrt(TM.n) / (1 + TM.n);
    const t = Math.sinh(Math.atanh(Math.sin(p)) - c * Math.atanh(c * Math.sin(p))), xi = Math.atan(t / Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
    let E = eta, N = xi; for (let j = 1; j <= 3; j++) { E += TM.al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); N += TM.al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
    return [500000 + TM.k0 * TM.A * E, 10000000 + TM.k0 * TM.A * N, z];
  }

  const api = { FIT_NOTE, fitCoefficients, fitPoly, coefDepth, bomNum, FIT_AEP, rawBlock, drainsLosses, bomCell, bomPage, bomCsv, parseCoefficients, coefficientTable, COEF_OUT, LAYERS, SETS, HUB, hubQuery, hubUrl, parseHub, clean, kv, find, has, missing, isTable, isPre, isIfd, prettyTag, ifdTable, ifdTables, preTable, depthAt, csv, ifdCsv, preCsv, files, crc32, zip, inAus, inQld, parseLatLon, parseLotPlan, addrWhere, addrKeep, zoneOf, tmFwd };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RaindownCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
