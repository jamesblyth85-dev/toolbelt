// A stand-in for the Data Hub's point temporal pattern zip (the real one can't be fetched from here): Point_ECnorth.zip with ECnorth_Increments.csv
// in the Data Hub's layout (EventID, Duration, TimeStep, Region, AEP band, increments in %), 10 patterns a band and duration, front, middle and back loaded.
const fs = require('fs'), path = require('path'), C = require('../ifd-core.js');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const DURS = [10, 15, 20, 25, 30, 45, 60, 90, 120, 180, 270, 360, 540, 720, 1080, 1440, 2160, 2880, 4320];
const stepOf = d => d <= 60 ? 5 : d <= 180 ? 15 : d <= 720 ? 30 : d <= 1440 ? 60 : 180;
const rows = ['EventID,Duration,TimeStep,Region,AEP,Increments'];
let id = 4000;
for (const bin of ['frequent', 'intermediate', 'rare']) for (const d of DURS) for (let k = 0; k < 10; k++) {
  const st = stepOf(d), n = Math.round(d / st), peak = (k % 3 === 0 ? 0.2 : k % 3 === 1 ? 0.5 : 0.8) * (n - 1), w = [];
  for (let i = 0; i < n; i++) w.push(Math.exp(-Math.pow((i - peak) / Math.max(1, n / 5), 2)) + 0.15 * rnd());
  const s = w.reduce((a, b) => a + b, 0); let inc = w.map(x => +(x / s * 100).toFixed(2)); const err = +(100 - inc.reduce((a, b) => a + b, 0)).toFixed(2); inc[inc.indexOf(Math.max(...inc))] = +(Math.max(...inc) + err).toFixed(2);
  rows.push([++id, d, st, 'ECnorth', bin].concat(inc).join(',') + ',');
}
(async () => { const z = await C.zip([{ name: 'ECnorth_Increments.csv', data: rows.join('\r\n') + '\r\n' }, { name: 'ECnorth_AllStats.csv', data: 'EventID,Region\r\n' }], new Date(2026, 11, 15)); fs.writeFileSync(path.join(__dirname, 'Point_ECnorth_synthetic.zip'), z); console.log(rows.length - 1, 'patterns,', z.length, 'bytes'); })();
