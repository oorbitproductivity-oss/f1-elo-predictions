// Experiment: does the career fit (a) recover true skill in the made-up world better than the Elo, (b) predict held-out real races?
'use strict';
const { fit } = require('./fit'); const { makeWorld } = require('./synth'); const { runElo, DEFAULTS } = require('./engine'); const { load } = require('./load');
const params = require('../data/results.json').params; const grid = JSON.parse(process.argv[2] || '[{}]');
const corr = (a, b) => { const m = v => v.reduce((p, q) => p + q) / v.length, ma = m(a), mb = m(b); let s = 0, sa = 0, sb = 0; a.forEach((v, i) => { s += (v - ma) * (b[i] - mb); sa += (v - ma) ** 2; sb += (b[i] - mb) ** 2; }); return s / Math.sqrt(sa * sb); };
const ev = process.argv[3] === 'real' ? load().events : null;
for (const g of grid) {
  let rF = 0, rE = 0, lF = 0; const N = 8;
  for (let seed = 1; seed <= N; seed++) {
    const W = makeWorld(seed); const f = fit(W.events, g); const e = runElo(W.events, Object.assign({}, DEFAULTS, params));
    const ids = Object.keys(W.trueD).filter(d => W.count[d] >= 40);
    const last = d => { let best = null; for (let y = 2039; y >= 2000; y--) { const v = f.driver(d, y); if (v !== null) { best = v; break; } } return best; };
    const tv = ids.map(d => W.trueD[d]), fv = ids.map(last), evv = ids.map(d => e.D.get(d)), car = ids.map(d => W.avgCar[d]);
    rF += corr(fv, tv); rE += corr(evv, tv);
    // leak: does fitted minus true skill rise with car speed? slope per 100 car points
    const res = fv.map((v, i) => v - tv[i]); const mc = car.reduce((p, q) => p + q) / car.length, mr = res.reduce((p, q) => p + q) / res.length; let s = 0, ss = 0; car.forEach((v, i) => { s += (v - mc) * (res[i] - mr); ss += (v - mc) ** 2; }); lF += 100 * s / ss;
  }
  let real = '';
  if (ev) { const f = fit(ev.filter(e => e.year >= 1955), Object.assign({}, g, { holdout: (e, i) => i % 10 === 3 })); real = `| real held-out: teammates LL ${f.test.teammates.logloss.toFixed(4)} acc ${(100 * f.test.teammates.acc).toFixed(1)} (n ${f.test.teammates.n}), field LL ${f.test.field.logloss.toFixed(4)} acc ${(100 * f.test.field.acc).toFixed(1)}`; }
  console.log(JSON.stringify(g), `| made-up world: fit skill match ${(rF / N).toFixed(3)} vs Elo ${(rE / N).toFixed(3)}, fit leak ${(lF / N).toFixed(1)}/100`, real);
}
