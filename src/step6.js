'use strict';
const { load } = require('./load'); const { evaluate } = require('./score');
const L = load(), ev = L.events; const HOLD = 2001;
const o = { filter: e => e.year >= 1955 && e.year !== HOLD, freezeYears: new Set([HOLD]) };
const cols = [0.5, 0.7, 0.8, 0.9, 0.95, 1];
console.log('NEW pairings (first season together, no rookies): logloss x1000 | rows Ktm, cols rhoD', cols.join(' '));
for (const Ktm of [4, 8, 12, 16, 24, 32]) console.log(String(Ktm).padStart(3), cols.map(rhoD => { const r = evaluate(ev, { Kd: 0, Ktm, rhoD, rookie: -50, bD: 1, wQ: 1, wS: 0.5, wInc: 0.75 }, o); return (1000 * r.tmNew.logloss).toFixed(1) + '/' + (1000 * r.teammates.logloss).toFixed(1); }).join('  '), ' n=', evaluate(ev, { Kd: 0, Ktm }, o).tmNew.n);
