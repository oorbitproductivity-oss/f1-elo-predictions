// The F1 Elo engine. Replays events in order and keeps two ratings:
//   D = driver rating (follows the person)   C = car rating (one per team car, per season)
// Strength of an entry = D + C. Ratings are stored centred on 0; the page adds 1500 for display.
'use strict';

const DEFAULTS = {
  Kd: 20,        // step size for a driver, from results against drivers in OTHER cars
  Ktm: 10,       // step size for a driver, from the head-to-head with a TEAMMATE (same car)
  Kc: 40,        // step size for a car
  wInc: 0.5,     // how much a crash/spin retirement counts (1 = like a normal result)
  wMech: 0.5,    // how much a breakdown counts against the car (never against the driver)
  rhoD: 1,       // share of a driver's gap to the grid average kept from one season to the next
  rhoC: 0.7,     // share of a car's gap to the grid average kept from one season to the next
  rookie: -100,  // where a new driver starts, relative to the grid average
  newCar: -100,  // where a brand-new team's car starts, relative to the grid average
  bD: 1,         // extra step size for drivers with few races (their rating is still uncertain)
  bC: 1,         // extra step size for cars early in a season (the car is new)
  wQ: 0.5,       // weight of a qualifying session compared with a race
  wS: 0.5,       // weight of a sprint compared with a race
  wQc: null,     // same three weights, but for what the CAR learns (null = use the driver's value)
  wSc: null,
  wIncC: null,
  beta: 1,       // how much of a driver's edge over a teammate carries into fights with OTHER cars
  gridK: 0,      // rating points each starting-grid place is worth when predicting AFTER qualifying (0 = predict before the weekend)
  gamma: 0,      // how strongly a win over a much weaker teammate is discounted (0 = not at all)
  Kf: 0,         // step size for a driver's short-term FORM (how well they are going this season)
  rhoF: 0.3,     // share of form kept into the next season
  gapTau: 0,     // if above 0: teammate qualifying duels are scored by lap-time gap (in %), not just win/lose
  scale: 400,    // rating gap that means 10-to-1 odds
};

// Lap-time gap between two teammates in qualifying, in percent (positive = a was faster).
// Uses the last part of qualifying that BOTH drivers set a time in, so track conditions match.
function qualiGap(a, b) {
  if (a.q && b.q) for (let k = 2; k >= 0; k--) if (a.q[k] && b.q[k]) return 100 * (b.q[k] - a.q[k]) / Math.min(a.q[k], b.q[k]);
  if (a.t && b.t && !(a.q && a.q.some(Boolean)) && !(b.q && b.q.some(Boolean))) return 100 * (b.t - a.t) / Math.min(a.t, b.t);
  return null;
}

// Where a car starts. A car with no grid slot (pit-lane start) is treated as starting last.
const gridPos = (e, n) => (e.grid ? e.grid : n + 1);

const expect = (diff, scale) => 1 / (1 + Math.pow(10, -diff / scale));

// opts: { record, freezeYears:Set (predict but never learn from these years), onPair(fn), onRace(fn) }
function runElo(events, params, opts = {}) {
  const P = Object.assign({}, DEFAULTS, params);
  const freeze = opts.freezeYears || new Set();
  const D = new Map();            // driver -> rating
  const F = new Map();            // driver -> short-term form, added on top of D for predictions
  const nRaces = new Map();       // driver -> races started so far
  let cars = new Map();           // this season: car key -> { r, n, lin }
  let prevCars = new Map(), prevCarMean = 0, prevLin = new Map();
  let seasonDrivers = new Map();  // driver -> entries this season
  let gridMean = 0;               // average driver rating of last season's grid
  let curYear = null, lastLearnYear = null;
  const hist = opts.record ? { drivers: new Map(), cars: new Map(), races: [] } : null;
  const lastTeam = new Map();     // driver -> lineage they last raced for (to spot moves)
  const moveYear = new Map();     // driver -> year they joined their current team

  function startSeason(year) {
    if (curYear !== null && !freeze.has(curYear)) {
      prevCars = cars;
      let s = 0, n = 0;
      for (const c of prevCars.values()) { s += c.r * c.n; n += c.n; }
      prevCarMean = n ? s / n : 0;
      prevLin = new Map();
      for (const c of prevCars.values()) {
        if (!c.n) continue; // only seen in qualifying: no race evidence
        const L = prevLin.get(c.lin) || { s: 0, n: 0 };
        L.s += c.r * c.n; L.n += c.n; prevLin.set(c.lin, L);
      }
      let ds = 0, dn = 0;
      for (const [d, k] of seasonDrivers) { ds += D.get(d) * k; dn += k; }
      if (dn) {
        gridMean = ds / dn;
        if (P.rhoD !== 1) for (const d of seasonDrivers.keys()) D.set(d, gridMean + P.rhoD * (D.get(d) - gridMean));
        // Re-centre: slide every driver by the same amount so last season's grid averages 0 (shown as 1500).
        // Sliding everyone together changes no prediction; it only stops the scale drifting over the decades.
        for (const [d, v] of D) D.set(d, v - gridMean);
        gridMean = 0;
      }
      for (const [d, f] of F) F.set(d, f * P.rhoF);
      lastLearnYear = curYear;
    }
    cars = new Map();
    seasonDrivers = new Map();
    curYear = year;
  }

  function carOf(e) {
    let c = cars.get(e.car);
    if (c) return c;
    const gap = lastLearnYear === null ? 1 : Math.max(1, Math.abs(curYear - lastLearnYear));
    const keep = Math.pow(P.rhoC, gap);
    let r;
    const same = prevCars.get(e.car), L = prevLin.get(e.lin);
    if (same) r = keep * (same.r - prevCarMean);
    else if (L) r = keep * (L.s / L.n - prevCarMean);
    else r = lastLearnYear === null ? 0 : P.newCar;
    c = { r, n: 0, races: 0, lin: e.lin, isNew: !same && !L };
    cars.set(e.car, c);
    return c;
  }

  for (const ev of events) {
    if (ev.year !== curYear) startSeason(ev.year);
    const frozen = freeze.has(ev.year);
    const w = ev.type === 'R' ? 1 : ev.type === 'Q' ? P.wQ : P.wS;
    const wC = ev.type === 'R' ? 1 : ev.type === 'Q' ? (P.wQc === null ? P.wQ : P.wQc) : (P.wSc === null ? P.wS : P.wSc);
    const wIncC = P.wIncC === null ? P.wInc : P.wIncC;
    const E = ev.entries, n = E.length;
    const dr = new Array(n), cr = new Array(n), st = new Array(n), rookieFlag = new Array(n);

    for (let i = 0; i < n; i++) {
      const e = E[i];
      rookieFlag[i] = !D.has(e.d);
      if (rookieFlag[i]) { D.set(e.d, D.size === 0 || lastLearnYear === null ? 0 : gridMean + P.rookie); nRaces.set(e.d, 0); }
      dr[i] = D.get(e.d) + (F.get(e.d) || 0);
      cr[i] = carOf(e);
      st[i] = P.beta * dr[i] + cr[i].r;
    }

    if (ev.type === 'R') {
      const moved = new Array(n);
      for (let i = 0; i < n; i++) {
        const e = E[i], prev = lastTeam.get(e.d);
        if (prev !== undefined && prev !== e.lin) moveYear.set(e.d, ev.year);
        moved[i] = !rookieFlag[i] && moveYear.get(e.d) === ev.year;
      }
      if (opts.onPair) {
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const tm = E[i].car === E[j].car;
          const gridEdge = P.gridK ? P.gridK * (gridPos(E[j], n) - gridPos(E[i], n)) : 0; // only used for predicting, never for learning
          const p = expect((tm ? dr[i] - dr[j] : st[i] - st[j]) + gridEdge, P.scale); // chance the one who really finished ahead does so
          opts.onPair(ev, p, tm, moved[i] || moved[j], rookieFlag[i] || rookieFlag[j], i, j);
        }
      }
      if (opts.onRace) opts.onRace(ev, P.gridK ? st.map((v, i) => v - P.gridK * gridPos(E[i], n)) : st, dr, cr.map(c => c.r), moved);
    }

    if (frozen || (w === 0 && wC === 0)) {
      if (frozen) for (let i = 0; i < n; i++) if (rookieFlag[i]) { D.delete(E[i].d); nRaces.delete(E[i].d); }
      continue;
    }

    // ---- learn from the result ----
    const dField = new Float64Array(n), dTeam = new Float64Array(n), nTeam = new Int32Array(n);
    const cDelta = new Map(), cCount = new Map();
    for (let i = 0; i < n; i++) cCount.set(cr[i], (cCount.get(cr[i]) || 0) + 1);
    const addCar = (c, v) => cDelta.set(c, (cDelta.get(c) || 0) + v);
    for (let i = 0; i < n; i++) {
      const a = E[i];
      for (let j = i + 1; j < n; j++) {
        const b = E[j]; // i finished ahead of j
        const tm = a.car === b.car;
        if (a.cls === 'mech' || b.cls === 'mech') {
          // A breakdown: only the cars learn from it, and only against a car that finished.
          if (tm || P.wMech === 0) continue;
          if (b.cls === 'mech' && a.cls === 'fin') {
            const v = P.wMech * (1 - expect(st[i] - st[j], P.scale));
            addCar(cr[i], v); addCar(cr[j], -v);
          }
          continue;
        }
        const hasInc = a.cls === 'inc' || b.cls === 'inc';
        if (tm) {
          const wp = hasInc ? P.wInc : 1;
          if (wp === 0) continue;
          let s = 1; // actual score of the one ahead
          if (P.gapTau > 0 && ev.type === 'Q') {
            const g = qualiGap(a, b);
            if (g !== null) s = 1 / (1 + Math.exp(-g / P.gapTau));
          }
          const ex = expect(dr[i] - dr[j], P.scale);
          let v = wp * (s - ex);
          // The favourite beating a much weaker teammate proves little, so it counts for less. An upset counts in full.
          if (P.gamma > 0 && ex > 0.5) v *= Math.pow(2 * (1 - ex), P.gamma);
          dTeam[i] += v; dTeam[j] -= v; nTeam[i]++; nTeam[j]++;
        } else {
          const wp = hasInc ? wIncC : 1;
          if (wp === 0) continue;
          const v = wp * (1 - expect(st[i] - st[j], P.scale));
          dField[i] += v; dField[j] -= v;
          addCar(cr[i], v); addCar(cr[j], -v);
        }
      }
    }
    const norm = Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const e = E[i];
      if (e.cls !== 'mech') {
        const boost = 1 + P.bD * Math.exp(-(nRaces.get(e.d) || 0) / 15);
        const step = P.Kd * dField[i] / norm + (nTeam[i] ? P.Ktm * dTeam[i] / nTeam[i] : 0);
        D.set(e.d, D.get(e.d) + w * boost * step);
        if (P.Kf && nTeam[i]) F.set(e.d, (F.get(e.d) || 0) + w * P.Kf * dTeam[i] / nTeam[i]);
      }
    }
    for (const [c, v] of cDelta) {
      const boost = 1 + P.bC * Math.exp(-c.races / 3);
      c.r += wC * boost * P.Kc * v / (norm * cCount.get(c));
    }
    if (ev.type === 'R') {
      const doneCars = new Set();
      for (let i = 0; i < n; i++) {
        const e = E[i];
        nRaces.set(e.d, (nRaces.get(e.d) || 0) + 1);
        seasonDrivers.set(e.d, (seasonDrivers.get(e.d) || 0) + 1);
        lastTeam.set(e.d, e.lin);
        cr[i].n++;
        if (!doneCars.has(cr[i])) { doneCars.add(cr[i]); cr[i].races++; }
      }
      if (hist) {
        const idx = hist.races.length;
        hist.races.push({ raceId: ev.raceId, year: ev.year, round: ev.round, date: ev.date, gp: ev.gp });
        for (let i = 0; i < n; i++) {
          const e = E[i];
          if (!hist.drivers.has(e.d)) hist.drivers.set(e.d, []);
          hist.drivers.get(e.d).push({ i: idx, d: D.get(e.d), f: F.get(e.d) || 0, c: cr[i].r, car: e.car, cons: e.cons, ent: e.ent, lin: e.lin, pos: e.pos, txt: e.txt, cls: e.cls, pre: dr[i] });
        }
      }
    }
  }
  return { D, F, cars, nRaces, gridMean, hist, params: P };
}

// Chance each entry wins, from strengths (this is what the pairwise Elo formula implies for a whole field).
function winChances(strengths, scale = 400) {
  const m = Math.max(...strengths);
  const s = strengths.map(x => Math.pow(10, (x - m) / scale));
  const tot = s.reduce((a, b) => a + b, 0);
  return s.map(x => x / tot);
}

// Run a race many times with luck added. Returns, per entry, how often it finished in each place.
function simulate(strengths, runs = 20000, scale = 400, rand = Math.random) {
  const n = strengths.length, k = Math.LN10 / scale;
  const places = strengths.map(() => new Float64Array(n));
  const perf = new Float64Array(n), idx = new Int32Array(n);
  for (let r = 0; r < runs; r++) {
    for (let i = 0; i < n; i++) { perf[i] = strengths[i] * k - Math.log(-Math.log(rand() || 1e-12)); idx[i] = i; }
    const order = Array.from(idx).sort((a, b) => perf[b] - perf[a]);
    for (let p = 0; p < n; p++) places[order[p]][p]++;
  }
  return places.map(row => Array.from(row, v => v / runs));
}

const api = { DEFAULTS, expect, runElo, winChances, simulate };
if (typeof module !== 'undefined') module.exports = api;
if (typeof window !== 'undefined') window.F1Elo = api;
