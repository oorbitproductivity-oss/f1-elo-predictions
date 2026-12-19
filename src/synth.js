// A made-up F1 world where we KNOW every driver's true skill and every car's true speed.
// If the engine is fed this world's results, it should hand back those true numbers.
'use strict';
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function makeWorld(seed = 1, o = {}) {
  const R = rng(seed), norm = () => Math.sqrt(-2 * Math.log(R() || 1e-12)) * Math.cos(2 * Math.PI * R());
  const seasons = o.seasons || 40, teams = o.teams || 10, races = o.races || 20;
  const sdD = o.sdD || 125, sdC = o.sdC || 160, luck = o.luck || 1; // luck multiplies the random part
  const trueD = {}, trueC = {}, avgCar = {}, count = {};
  let nextId = 0;
  const newDriver = rookie => { const id = 'drv' + (nextId++); trueD[id] = (rookie ? -30 : 0) + sdD * norm(); avgCar[id] = 0; count[id] = 0; return id; };
  let seats = Array.from({ length: teams }, () => [newDriver(false), newDriver(false)]);
  let car = Array.from({ length: teams }, () => sdC * norm());
  const events = [];
  for (let y = 0; y < seasons; y++) {
    if (y > 0) {
      for (const t of seats) for (const d of t) trueD[d] += 12 * norm(); // skill drifts a little each year
      car = car.map(c => 0.65 * c + Math.sqrt(1 - 0.65 * 0.65) * sdC * norm());
      // retirements + rookies
      for (let k = 0; k < 2; k++) { const t = Math.floor(R() * teams), s = Math.floor(R() * 2); seats[t][s] = newDriver(true); }
      // the driver market: stronger drivers tend to be pulled into faster cars (this is the trap for leak)
      for (let k = 0; k < 4; k++) {
        const a = Math.floor(R() * teams), b = Math.floor(R() * teams); if (a === b) continue;
        const sa = Math.floor(R() * 2), sb = Math.floor(R() * 2);
        const fast = car[a] > car[b] ? a : b, slow = fast === a ? b : a, sf = fast === a ? sa : sb, ss = fast === a ? sb : sa;
        if (trueD[seats[slow][ss]] + 40 * norm() > trueD[seats[fast][sf]]) { const tmp = seats[slow][ss]; seats[slow][ss] = seats[fast][sf]; seats[fast][sf] = tmp; }
      }
    }
    for (let t = 0; t < teams; t++) trueC[`team${t}|works#${y}`] = car[t];
    for (let r = 1; r <= races; r++) {
      for (const type of ['Q', 'R']) {
        const list = [];
        for (let t = 0; t < teams; t++) for (let s = 0; s < 2; s++) {
          const d = seats[t][s];
          const perf = (trueD[d] + car[t]) * Math.LN10 / 400 - luck * Math.log(-Math.log(R() || 1e-12));
          let cls = 'fin';
          if (type === 'R') { const u = R(); if (u < 0.12) cls = 'mech'; else if (u < 0.18) cls = 'inc'; }
          list.push({ d, cons: 'team' + t, lin: 'team' + t, ent: 'works', car: `team${t}|works`, cls, perf: cls === 'fin' ? perf : -100 - R(), pos: null, txt: '' });
          if (type === 'R') { avgCar[d] += car[t]; count[d]++; }
        }
        list.sort((a, b) => b.perf - a.perf);
        list.forEach((e, i) => { e.ord = i; if (e.cls === 'fin') { e.pos = i + 1; e.txt = String(i + 1); } else e.txt = 'DNF'; });
        events.push({ raceId: y * 100 + r, year: 2000 + y, round: r, date: '', type, gp: 'Synthetic', entries: list });
      }
    }
  }
  for (const d in avgCar) if (count[d]) avgCar[d] /= count[d];
  return { events, trueD, trueC, avgCar, count };
}
module.exports = { makeWorld };
