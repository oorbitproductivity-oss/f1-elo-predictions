'use strict';
const { load } = require('./load'); const { evaluate } = require('./score');
const L = load(), ev = L.events; const HOLD = 2001;
for (const from of [1955, 1990]) {
  const o = { filter: e => e.year >= from && e.year !== HOLD, freezeYears: new Set([HOLD]) };
  console.log('teammate logloss x1000 from', from, ' rows Ktm, cols rhoD 0.5 0.6 0.7 0.8 0.9 0.95 1');
  for (const Ktm of [4, 8, 12, 16, 24, 32]) console.log(String(Ktm).padStart(3), [0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1].map(rhoD => (1000 * evaluate(ev, { Kd: 0, Ktm, rhoD, rookie: -25, bD: 0, wQ: 0.75, wS: 1, wInc: 0.75 }, o).teammates.logloss).toFixed(1)).join('  '));
}
