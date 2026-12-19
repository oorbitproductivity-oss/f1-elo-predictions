'use strict';
const { load } = require('./load'); const { evaluate, tune } = require('./score'); const { makeWorld } = require('./synth'); const { runElo } = require('./engine');
const fs = require('fs');
const L = load(), ev = L.events;
// ---- the most average season ----
const races = ev.filter(e => e.type === 'R'); const years = [...new Set(races.map(e => e.year))];
const seen = new Set(), lastLin = {}; const feat = {};
for (const y of years) {
  const rs = races.filter(e => e.year === y); const wins = {}, winners = new Set(); let ent = 0, dnf = 0, rook = 0, mov = 0; const firstSeen = new Set();
  for (const r of rs) { const w = r.entries[0]; if (w.pos === 1) { wins[w.lin] = (wins[w.lin] || 0) + 1; winners.add(w.d); }
    for (const e of r.entries) { ent++; if (e.cls !== 'fin') dnf++; if (!seen.has(e.d)) { firstSeen.add(e.d); } if (firstSeen.has(e.d)) rook++; else if (lastLin[e.d + '_y'] !== y && lastLin[e.d] !== e.lin) mov++; } }
  for (const r of rs) for (const e of r.entries) { seen.add(e.d); }
  const endLin = {}; for (const r of rs) for (const e of r.entries) endLin[e.d] = e.lin; Object.assign(lastLin, endLin);
  feat[y] = { races: rs.length, grid: ent / rs.length, dominance: Math.max(...Object.values(wins)) / rs.length, winners: winners.size / rs.length, dnfRate: dnf / ent, rookieShare: rook / ent, movedShare: mov / ent };
}
const keys = Object.keys(feat[years[0]]); const stats = {};
for (const k of keys) { const v = years.map(y => feat[y][k]); const m = v.reduce((a, b) => a + b) / v.length; const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); stats[k] = { m, sd }; }
const dist = years.filter(y => y > 1955 && y < 2026).map(y => ({ y, d: Math.sqrt(keys.reduce((a, k) => a + ((feat[y][k] - stats[k].m) / stats[k].sd) ** 2, 0)) })).sort((a, b) => a.d - b.d);
console.log('most average seasons:', dist.slice(0, 6).map(x => x.y + ' (' + x.d.toFixed(2) + ')').join(', '));
console.log('averages', Object.fromEntries(keys.map(k => [k, +stats[k].m.toFixed(3)])), 'pick', feat[dist[0].y]);
const HOLD = dist[0].y;
// ---- tuning, with the hidden season kept out ----
const grid = { Kd: [0, 4, 8, 12, 16, 24, 32, 48], Ktm: [0, 4, 8, 12, 16, 24, 32, 48, 64], Kc: [16, 24, 32, 48, 64, 96, 128, 160], wInc: [0, 0.25, 0.5, 0.75, 1], wMech: [0, 0.25, 0.5, 1],
  rhoD: [0.9, 0.95, 0.98, 1], rhoC: [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], rookie: [-250, -200, -150, -100, -50, 0], newCar: [-300, -200, -150, -100, -50, 0], bD: [0, 0.5, 1, 2, 3], bC: [0, 0.5, 1, 2, 3], wQ: [0, 0.25, 0.5, 0.75, 1, 1.5], wS: [0, 0.5, 1] };
const opts = { filter: e => e.year >= 1955 && e.year !== HOLD, freezeYears: new Set([HOLD]) };
const without = (g, ks) => Object.fromEntries(Object.entries(g).filter(([k]) => !ks.includes(k)));
const variants = {
  mixed: tune(ev, {}, grid, opts),
  pure: tune(ev, { Kd: 0 }, without(grid, ['Kd']), opts),
  driverOnly: tune(ev, { Kc: 0, wMech: 0, bC: 0 }, without(grid, ['Kc', 'wMech', 'bC', 'rhoC', 'newCar']), opts),
  carOnly: tune(ev, { Kd: 0, Ktm: 0 }, without(grid, ['Kd', 'Ktm', 'rhoD', 'rookie', 'bD']), opts),
};
for (const [k, v] of Object.entries(variants)) { const r = evaluate(ev, v.params, opts); console.log(k, JSON.stringify(v.params)); console.log('   all', r.all.logloss.toFixed(4), (100 * r.all.acc).toFixed(1), 'clean', (100 * r.clean.acc).toFixed(1), 'tm', r.teammates.logloss.toFixed(4), (100 * r.teammates.acc).toFixed(1), 'moved', r.moved.logloss.toFixed(4), (100 * r.moved.acc).toFixed(1), 'winner', r.winner.logloss.toFixed(3), (100 * r.winner.favWon).toFixed(1)); }
// ---- leak test in a made-up world ----
const corr = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n; let sab = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sab / Math.sqrt(sa * sb); };
for (const k of ['mixed', 'pure', 'driverOnly']) {
  const out = { skill: [], leak: [], slope: [] };
  for (let seed = 1; seed <= 20; seed++) {
    const W = makeWorld(seed); const res = runElo(W.events, variants[k].params);
    const ids = Object.keys(W.trueD).filter(d => W.count[d] >= 40);
    const est = ids.map(d => res.D.get(d)), tru = ids.map(d => W.trueD[d]), car = ids.map(d => W.avgCar[d]);
    const me = est.reduce((a, b) => a + b) / est.length, mt = tru.reduce((a, b) => a + b) / tru.length;
    const err = est.map((e, i) => (e - me) - (tru[i] - mt));
    out.skill.push(corr(est, tru)); out.leak.push(corr(err, car));
    const mc = car.reduce((a, b) => a + b) / car.length; let num = 0, den = 0; car.forEach((c, i) => { num += (c - mc) * err[i]; den += (c - mc) ** 2; }); out.slope.push(num / den);
  }
  const avg = a => a.reduce((x, y) => x + y) / a.length;
  console.log(k, 'skill recovered r=', avg(out.skill).toFixed(3), ' leak r=', avg(out.leak).toFixed(3), ' leak slope (driver pts per 100 car pts)=', (100 * avg(out.slope)).toFixed(1));
}
fs.writeFileSync(__dirname + '/../data/step1.json', JSON.stringify({ HOLD, dist: dist.slice(0, 10), feat, stats, variants }, null, 1));
