'use strict';
const { load } = require('./load'); const { evaluate, tune } = require('./score'); const { makeWorld } = require('./synth'); const { runElo } = require('./engine');
const L = load(), ev = L.events; const HOLD = 2001;
const grid = { Kd: [0, 2, 4, 6, 8, 12, 16, 24], Ktm: [0, 1, 2, 3, 4, 6, 8, 12, 16], Kc: [24, 32, 40, 48, 56, 64, 80, 96], wInc: [0, 0.25, 0.5, 0.75, 1], wMech: [0, 0.5, 1, 1.5, 2],
  rhoD: [0.7, 0.8, 0.85, 0.9, 0.95, 1], rhoC: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8], rookie: [-100, -50, -25, 0, 25, 50], newCar: [-150, -100, -50, -25, 0], bD: [0, 0.5, 1, 2, 3, 4], bC: [0, 1, 2, 3, 4], wQ: [0, 0.25, 0.5, 0.75, 1, 1.5], wS: [0, 0.5, 1] };
const without = (g, ks) => Object.fromEntries(Object.entries(g).filter(([k]) => !ks.includes(k)));
function leak(params) {
  // est = a + b*trueSkill + c*avgCar  -> c is the leak (driver points wrongly gained per car point)
  let B = 0, C = 0, R = 0; const N = 20;
  for (let seed = 1; seed <= N; seed++) {
    const W = makeWorld(seed); const res = runElo(W.events, params);
    const ids = Object.keys(W.trueD).filter(d => W.count[d] >= 40);
    const y = ids.map(d => res.D.get(d)), x1 = ids.map(d => W.trueD[d]), x2 = ids.map(d => W.avgCar[d]);
    const m = a => a.reduce((p, q) => p + q) / a.length; const my = m(y), m1 = m(x1), m2 = m(x2);
    let s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0, syy = 0;
    for (let i = 0; i < y.length; i++) { const a = x1[i] - m1, b = x2[i] - m2, c = y[i] - my; s11 += a * a; s22 += b * b; s12 += a * b; s1y += a * c; s2y += b * c; syy += c * c; }
    const det = s11 * s22 - s12 * s12; B += (s1y * s22 - s2y * s12) / det; C += (s2y * s11 - s1y * s12) / det; R += s1y / Math.sqrt(s11 * syy);
  }
  return { skillSlope: B / N, leakPer100: 100 * C / N, r: R / N };
}
for (const from of [1955, 1980]) {
  const opts = { filter: e => e.year >= from && e.year !== HOLD, freezeYears: new Set([HOLD]) };
  const V = { mixed: tune(ev, {}, grid, opts), pure: tune(ev, { Kd: 0 }, without(grid, ['Kd']), opts) };
  for (const [k, v] of Object.entries(V)) { const r = evaluate(ev, v.params, opts); const P = Object.assign({}, require('./engine').DEFAULTS, v.params);
    console.log(from, k, JSON.stringify(P)); console.log('   all', r.all.logloss.toFixed(4), (100 * r.all.acc).toFixed(1), 'clean', (100 * r.clean.acc).toFixed(1), 'tm', r.teammates.logloss.toFixed(4), (100 * r.teammates.acc).toFixed(1), 'moved', r.moved.logloss.toFixed(4), 'winner', r.winner.logloss.toFixed(3), (100 * r.winner.favWon).toFixed(1), 'leak', JSON.stringify(leak(v.params))); }
}
