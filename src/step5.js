'use strict';
const { load } = require('./load'); const { evaluate, tune } = require('./score');
const L = load(), ev = L.events; const HOLD = 2001;
const o = { filter: e => e.year >= 1955 && e.year !== HOLD, freezeYears: new Set([HOLD]), target: 'teammates' };
const g = { Ktm: [2, 4, 6, 8, 12, 16, 24, 32, 48, 64], rhoD: [0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.98, 1], rookie: [-150, -100, -75, -50, -25, 0, 25], bD: [0, 0.5, 1, 2, 3, 4], wQ: [0, 0.25, 0.5, 0.75, 1, 1.5, 2], wS: [0, 0.5, 1], wInc: [0, 0.25, 0.5, 0.75, 1] };
const one = tune(ev, { Kd: 0, Ktm: 24, rhoD: 0.7 }, g, o); console.log('one speed', one.logloss.toFixed(5), JSON.stringify(one.params));
const two = tune(ev, Object.assign({}, one.params, { Ktm: 6, Kf: 24, rhoD: 0.95 }), Object.assign({ Kf: [0, 8, 16, 24, 32, 48, 64], rhoF: [0, 0.15, 0.3, 0.45, 0.6, 0.8] }, g), o); console.log('two speed', two.logloss.toFixed(5), JSON.stringify(two.params));
for (const from of [1990, 2010]) { const f = { filter: e => e.year >= from && e.year !== HOLD, freezeYears: new Set([HOLD]) }; for (const [k, v] of [['one', one], ['two', two]]) { const r = evaluate(ev, v.params, f); console.log(from, k, r.teammates.logloss.toFixed(4), (100 * r.teammates.acc).toFixed(1), r.teammates.n); } }
require('fs').writeFileSync(__dirname + '/../data/step5.json', JSON.stringify({ one, two }, null, 1));
