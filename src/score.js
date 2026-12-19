// Scoring helpers: how good were the predictions the engine made BEFORE each race happened?
'use strict';
const { runElo, winChances } = require('./engine');

// Runs the engine and collects prediction quality. filter(ev) picks which races to score.
function evaluate(events, params, opts = {}) {
  const filter = opts.filter || (() => true);
  const mk = () => ({ n: 0, ll: 0, ok: 0 });
  const all = mk(), tm = mk(), tmNew = mk(), moved = mk(), clean = mk(), byYear = {};
  const pairFirst = new Map(); // teammate pairing -> first season together
  const pairRaces = new Map(), tmFirst5 = mk(); // races a pairing has had together so far
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, y: 0 }));
  const win = { n: 0, ll: 0, fav: 0, top3: 0 }, pos = { n: 0, sum: 0, in2: 0, exact: 0 };
  const add = (m, p) => { m.n++; m.ll -= Math.log(Math.max(p, 1e-9)); m.ok += p > 0.5 ? 1 : p === 0.5 ? 0.5 : 0; };
  const res = runElo(events, params, {
    record: opts.record,
    freezeYears: opts.freezeYears,
    onPair(ev, p, isTm, isMoved, isRookie, i, j) {
      let fresh = false;
      if (isTm) { const a = ev.entries[i].d, b = ev.entries[j].d, k = a < b ? a + '|' + b : b + '|' + a; if (!pairFirst.has(k)) pairFirst.set(k, ev.year); fresh = pairFirst.get(k) === ev.year; }
      let early = false;
      if (isTm) { const a = ev.entries[i].d, b = ev.entries[j].d, k = a < b ? a + '|' + b : b + '|' + a; const c = pairRaces.get(k) || 0; early = c < 5; pairRaces.set(k, c + 1); }
      if (!filter(ev)) return;
      if (isTm && early && !isRookie && ev.entries[i].cls !== 'mech' && ev.entries[j].cls !== 'mech') add(tmFirst5, p);
      if (isTm && fresh && !isRookie && ev.entries[i].cls !== 'mech' && ev.entries[j].cls !== 'mech') add(tmNew, p);
      add(all, p);
      if (ev.entries[i].cls === 'fin' && ev.entries[j].cls === 'fin') add(clean, p);
      if (isTm && ev.entries[i].cls !== 'mech' && ev.entries[j].cls !== 'mech') add(tm, p); // a teammate duel only counts if neither car broke
      if (isMoved) add(moved, p);
      add(byYear[ev.year] = byYear[ev.year] || mk(), p);
      // calibration: fold so we always look at the favourite's chance
      const q = p >= 0.5 ? p : 1 - p, y = p >= 0.5 ? 1 : 0;
      const b = bins[Math.min(9, Math.floor((q - 0.5) * 20))];
      b.n++; b.p += q; b.y += y;
    },
    onRace(ev, st) {
      if (!filter(ev)) return;
      { // how many places off was each finisher's predicted finishing place?
        const fin = []; ev.entries.forEach((e, i) => { if (e.cls === 'fin') fin.push(i); });
        const byPred = fin.slice().sort((a, b) => st[b] - st[a]);
        fin.forEach((i, actual) => { const miss = Math.abs(byPred.indexOf(i) - actual); pos.n++; pos.sum += miss; if (miss <= 2) pos.in2++; if (miss === 0) pos.exact++; });
      }
      if (ev.entries[0].pos !== 1) return;
      const pw = winChances(st, params.scale || 400);
      win.n++; win.ll -= Math.log(Math.max(pw[0], 1e-9));
      const rank = pw.filter(x => x > pw[0]).length;
      if (rank === 0) win.fav++;
      if (rank < 3) win.top3++;
      if (opts.onRace) opts.onRace(ev, st, pw);
    },
  });
  const fin = m => ({ n: m.n, logloss: m.n ? m.ll / m.n : null, acc: m.n ? m.ok / m.n : null });
  return {
    res, all: fin(all), clean: fin(clean), teammates: fin(tm), tmNew: fin(tmNew), tmFirst5: fin(tmFirst5), moved: fin(moved),
    byYear: Object.fromEntries(Object.entries(byYear).map(([y, m]) => [y, fin(m)])),
    bins: bins.map(b => ({ n: b.n, predicted: b.n ? b.p / b.n : null, actual: b.n ? b.y / b.n : null })),
    places: { avgMiss: pos.n ? pos.sum / pos.n : null, within2: pos.n ? pos.in2 / pos.n : null, exact: pos.n ? pos.exact / pos.n : null },
    winner: { n: win.n, logloss: win.n ? win.ll / win.n : null, favWon: win.n ? win.fav / win.n : null, top3: win.n ? win.top3 / win.n : null },
  };
}

// Try each allowed value of each setting in turn and keep whatever predicts best. Repeat until nothing improves.
function tune(events, start, grid, opts = {}) {
  let best = Object.assign({}, start);
  const score = p => evaluate(events, p, opts)[opts.target || 'all'].logloss;
  let bestScore = score(best);
  for (let pass = 0; pass < 6; pass++) {
    let improved = false;
    for (const [key, values] of Object.entries(grid)) {
      for (const v of values) {
        if (v === best[key]) continue;
        const trial = Object.assign({}, best, { [key]: v });
        const s = score(trial);
        if (s < bestScore - 1e-7) { best = trial; bestScore = s; improved = true; }
      }
    }
    if (!improved) break;
  }
  return { params: best, logloss: bestScore };
}

module.exports = { evaluate, tune };
