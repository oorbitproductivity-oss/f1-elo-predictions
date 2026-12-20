// Experiment: why are driver ratings so jumpy, and can a slow "skill" + fast "form" split fix it without losing accuracy?
'use strict';
const { load } = require('./load'); const { evaluate } = require('./score'); const { DEFAULTS } = require('./engine');
const cur = require('../data/results.json').params;
const ev = load().events;
const HIDDEN = new Set([2001, 2019, 2022]);
const base = { filter: e => e.year >= 1955 && !HIDDEN.has(e.year), freezeYears: HIDDEN };
function report(label, p) {
  const P = Object.assign({}, DEFAULTS, cur, p);
  const t0 = Date.now(); const r = evaluate(ev, P, Object.assign({ record: true }, base));
  const H = r.res.hist; let jump = 0, nj = 0; const best = [];
  for (const [d, h] of H.drivers) {
    const s = {}; for (const x of h) { const y = H.races[x.i].year; (s[y] = s[y] || []).push(x.d); }
    const avgs = Object.entries(s).filter(([, a]) => a.length >= 6).map(([y, a]) => a.reduce((u, v) => u + v) / a.length);
    for (const a of Object.values(s)) if (a.length >= 10) { jump += Math.max(...a) - Math.min(...a); nj++; }
    let b3 = null; for (let i = 0; i + 2 < avgs.length; i++) { const v = (avgs[i] + avgs[i + 1] + avgs[i + 2]) / 3; if (b3 === null || v > b3) b3 = v; }
    if (b3 !== null) best.push([d, b3]);
  }
  best.sort((a, b) => b[1] - a[1]);
  const rank = id => best.findIndex(x => x[0] === id) + 1;
  console.log(label.padEnd(28), 'tmLL', r.teammates.logloss.toFixed(4), 'tmAcc', (100 * r.teammates.acc).toFixed(1), 'allLL', r.all.logloss.toFixed(4), 'acc', (100 * r.all.acc).toFixed(1),
    '| swing/season', Math.round(jump / nj), '| HAM#', rank('lewis-hamilton'), 'top:', best.slice(0, 8).map(x => x[0].split('-').pop()).join(','), (Date.now() - t0) + 'ms');
}
const runs = JSON.parse(process.argv[2] || '[["current",{}]]');
for (const [l, p] of runs) report(l, p);
