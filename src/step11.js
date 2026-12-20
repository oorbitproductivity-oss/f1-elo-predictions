// Experiment: with the skill + form split, how much should drivers learn from OTHER cars (Kd)? Checks the two bias tests and accuracy.
'use strict';
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/build.js', 'utf8');
const grab = name => { const i = src.indexOf('function ' + name); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
const { load } = require('./load'); const { evaluate } = require('./score'); const { runElo, DEFAULTS } = require('./engine'); const { makeWorld } = require('./synth');
const ev = load().events; const pct = x => +(100 * x).toFixed(1);
eval(grab('trendTest') + ';' + grab('leakTest') + '; global.trendTest = trendTest; global.leakTest = leakTest;');
const cur = require('../data/results.json').params; const H = new Set([2001, 2019, 2022]);
const base = { filter: e => e.year >= 1955 && !H.has(e.year), freezeYears: H };
for (const [Kd, Ktm] of JSON.parse(process.argv[2])) {
  const P = Object.assign({}, DEFAULTS, cur, { Kd, Ktm }); const r = evaluate(ev, P, base), h = evaluate(ev, P, { filter: e => H.has(e.year), freezeYears: H });
  const lk = leakTest(P);
  console.log('Kd', Kd, 'Ktm', Ktm, '| leak', lk.leakPer100, 'trend', trendTest(P).corr, 'skillCorr', lk.skillCorr, '| tmLL', r.teammates.logloss.toFixed(4), 'tmAcc', pct(r.teammates.acc), 'acc', pct(r.all.acc), '| hidden tmAcc', pct(h.teammates.acc), 'acc', pct(h.all.acc));
}
