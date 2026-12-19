'use strict';
const { load } = require('./load'); const { evaluate, tune } = require('./score'); const { DEFAULTS } = require('./engine');
const L = load(), ev = L.events; const HOLD = 2001;
const q = ev.filter(e => e.type === 'Q'); let withT = 0, withQ = 0, tot = 0; for (const e of q) for (const x of e.entries) { tot++; if (x.t) withT++; if (x.q.some(Boolean)) withQ++; } console.log('quali entries', tot, 'with time', withT, 'with q1-3', withQ);
const base = { filter: e => e.year >= 1955 && e.year !== HOLD, freezeYears: new Set([HOLD]) };
const dGrid = { Ktm: [2, 3, 4, 6, 8, 12, 16, 24, 32], rhoD: [0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.98, 1], rookie: [-150, -100, -75, -50, -25, 0, 25], bD: [0, 0.5, 1, 2, 3, 4, 6], wQ: [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3], wS: [0, 0.5, 1], wInc: [0, 0.25, 0.5, 0.75, 1] };
const show = (name, p, o) => { const r = evaluate(ev, p, o); console.log(name, JSON.stringify(Object.assign({}, DEFAULTS, p))); console.log('   all', r.all.logloss.toFixed(4), (100 * r.all.acc).toFixed(1), 'tm', r.teammates.logloss.toFixed(4), (100 * r.teammates.acc).toFixed(1), 'n', r.teammates.n); return r; };
const d1 = tune(ev, { Kd: 0 }, dGrid, Object.assign({ target: 'teammates' }, base)); show('driver binary', d1.params, base);
const d2 = tune(ev, { Kd: 0, gapTau: 0.3 }, Object.assign({ gapTau: [0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 0.8] }, dGrid), Object.assign({ target: 'teammates' }, base)); show('driver gap', d2.params, base);
for (const from of [1980, 2006]) { const o = Object.assign({}, base, { filter: e => e.year >= from && e.year !== HOLD }); show('  d1 from ' + from, d1.params, o); show('  d2 from ' + from, d2.params, o); }
require('fs').writeFileSync(__dirname + '/../data/step3.json', JSON.stringify({ d1, d2 }, null, 1));
