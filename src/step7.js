'use strict';
const { load } = require('./load'); const { evaluate } = require('./score');
const L = load(), ev = L.events; const HOLD = 2001;
const o = { filter: e => e.year >= 1955 && e.year !== HOLD, freezeYears: new Set([HOLD]) };
const b = { Kd: 0, rookie: -50, bD: 1, wQ: 1, wS: 0.5, wInc: 0.75 };
const rows = [];
for (const Ktm of [4, 8, 16, 24]) for (const rhoD of [0.5, 0.7, 0.9, 1]) rows.push(['one ' + Ktm + '/' + rhoD, { Ktm, rhoD }]);
for (const Ktm of [4, 8]) for (const rhoD of [0.8, 0.9, 1]) for (const rhoF of [0, 0.3]) rows.push(['two ' + Ktm + '/' + rhoD + ' form24/' + rhoF, { Ktm, rhoD, Kf: 24, rhoF }]);
for (const [name, p] of rows) { const r = evaluate(ev, Object.assign({}, b, p), o); console.log(name.padEnd(26), 'first5', (1000 * r.tmFirst5.logloss).toFixed(1), (100 * r.tmFirst5.acc).toFixed(1), 'n', r.tmFirst5.n, '| all duels', (1000 * r.teammates.logloss).toFixed(1)); }
