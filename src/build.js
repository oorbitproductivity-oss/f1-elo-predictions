// Tunes the model, runs every check, and writes data/results.json for the page.
'use strict';
const fs = require('fs'); const path = require('path');
const { load } = require('./load'); const { evaluate, tune } = require('./score');
const { runElo, DEFAULTS, expect } = require('./engine'); const { fit } = require('./fit'); const { makeWorld } = require('./synth');
const L = load(), ev = L.events;
const races = ev.filter(e => e.type === 'R');
const years = [...new Set(races.map(e => e.year))];
const log = (...a) => console.log(...a);
const pct = x => +(100 * x).toFixed(1), r4 = x => +x.toFixed(4);

// ---------- 0. check the loader against the database's own totals ----------
const checks = [];
{
  const csv = fs.readFileSync(path.join(__dirname, '../data/raw/f1db-drivers.csv'), 'utf8').split('\n');
  const head = csv[0].replace(/"/g, '').split(','); const iId = head.indexOf('id'), iW = head.indexOf('totalRaceWins');
  const wins = {}; for (const r of races) if (r.entries[0].pos === 1) wins[r.entries[0].d] = (wins[r.entries[0].d] || 0) + 1;
  let bad = 0, tested = 0;
  for (const line of csv.slice(1)) { const c = line.replace(/"/g, '').split(','); if (!c[iId]) continue; const w = +c[c.length - (head.length - iW)]; if (w >= 5) { tested++; if ((wins[c[iId]] || 0) !== w) { bad++; if (bad <= 6) log('  win mismatch', c[iId], wins[c[iId]] || 0, 'vs', w); } } }
  checks.push({ name: 'Race wins per driver match the database totals (drivers with 5+ wins)', pass: bad <= 3, detail: `${tested - bad} of ${tested} match exactly` });
}

// ---------- 1. the most average season ----------
const feat = {};
{
  const seen = new Set(), lastLin = {};
  for (const y of years) {
    const rs = races.filter(e => e.year === y); const wins = {}, winners = new Set(), first = new Set(); let ent = 0, dnf = 0, rook = 0, mov = 0;
    for (const r of rs) { const w = r.entries[0]; if (w.pos === 1) { wins[w.lin] = (wins[w.lin] || 0) + 1; winners.add(w.d); }
      for (const e of r.entries) { ent++; if (e.cls !== 'fin') dnf++; if (!seen.has(e.d)) first.add(e.d); if (first.has(e.d)) rook++; else if (lastLin[e.d] !== e.lin) mov++; } }
    for (const r of rs) for (const e of r.entries) seen.add(e.d);
    const end = {}; for (const r of rs) for (const e of r.entries) end[e.d] = e.lin; Object.assign(lastLin, end);
    feat[y] = { races: rs.length, grid: ent / rs.length, dominance: Math.max(...Object.values(wins)) / rs.length, winners: winners.size / rs.length, dnfRate: dnf / ent, rookieShare: rook / ent, movedShare: mov / ent };
  }
}
const fKeys = Object.keys(feat[years[0]]), fStats = {};
for (const k of fKeys) { const v = years.map(y => feat[y][k]); const m = v.reduce((a, b) => a + b) / v.length; fStats[k] = { m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) }; }
const avgRank = years.filter(y => y > 1955 && y < 2026).map(y => ({ y, d: Math.sqrt(fKeys.reduce((a, k) => a + ((feat[y][k] - fStats[k].m) / fStats[k].sd) ** 2, 0)) })).sort((a, b) => a.d - b.d);
const HOLD = 2001; // chosen as the most average season before any results were seen; kept fixed so the test stays honest log('hidden season:', HOLD);

// ---------- 2. tuning (the hidden season is never used) ----------
// Three seasons are kept completely out of the tuning: 2001 plus the two benchmark seasons.
const HIDDEN = new Set([HOLD, 2019, 2022]);
const base = { filter: e => e.year >= 1955 && !HIDDEN.has(e.year), freezeYears: HIDDEN };
// Limits: a yearly pull-back below 1 and a mild rookie start keep the scale anchored, so ratings cannot drift over the decades.
// A small amount of learning from other cars' drivers. Teammates-only (0) under-rates two strong drivers sharing a top car
// and makes ratings rise when the car gets worse; 4 sits between the two bias tests (made-up world and real trend).
const KD = 2; // was 4 before the skill + form split; with a calmer skill rating, 4 let car speed leak in (bias tests in src/step11.js)
// Two layers per driver: a slow SKILL rating (Ktm, what the graphs and rankings show) and a fast FORM rating (Kf, how they are going lately,
// fades between seasons by rhoF). Predictions use both. Without form, the tuner makes skill itself jumpy (100+ point swings in a season).
const dGrid = { gamma: [0.5, 1], Ktm: [4, 6, 8, 12, 16, 24, 32, 48], Kf: [0, 16, 32, 48, 64], rhoF: [0, 0.3, 0.5], rhoD: [0.5, 0.6, 0.7, 0.8, 0.9], bD: [0.5, 1, 1.5, 2, 3, 4], wQ: [0, 0.25, 0.5, 0.75, 1, 1.5], wS: [0, 0.5, 1], wInc: [0, 0.25, 0.5, 0.75, 1] };
const cGrid = { beta: [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], Kc: [16, 24, 32, 40, 48, 64, 80, 96, 128], wMech: [0, 0.5, 1, 1.5, 2], rhoC: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], newCar: [-200, -150, -100, -50, -25, 0], bC: [0, 1, 2, 3, 4], wQc: [0, 0.25, 0.5, 0.75, 1, 1.5], wSc: [0, 0.5, 1], wIncC: [0, 0.25, 0.5, 0.75, 1] };
const dT = tune(ev, { Kd: KD, Ktm: 8, Kf: 48, rhoF: 0.3, rhoD: 0.7, gamma: 1, rookie: 0, bD: 1 }, dGrid, Object.assign({ target: 'teammates' }, base));
// Stability rule for skill: use the slowest skill step (at least 4 x Kd) whose accuracy is within 0.001 of the best (form handles the short-term ups and downs).
{ const best = evaluate(ev, Object.assign({}, DEFAULTS, dT.params), base).teammates.logloss;
  // Floor of 4 x Kd: the teammate duel must clearly outweigh the rest of the grid, or car speed leaks into the driver rating.
  for (const k of dGrid.Ktm) { if (k < 4 * KD) continue; if (k >= dT.params.Ktm) break; const s = evaluate(ev, Object.assign({}, DEFAULTS, dT.params, { Ktm: k }), base).teammates.logloss; if (s <= best + 0.001) { dT.params = Object.assign({}, dT.params, { Ktm: k }); dT.logloss = s; break; } } }
// Stability rule: use the longest memory whose accuracy is within 0.001 of the best.
let dParams = dT.params; const tol = 0.001; const rhoTrail = [];
for (const rho of dGrid.rhoD) { const s = evaluate(ev, Object.assign({}, dT.params, { rhoD: rho }), base).teammates.logloss; rhoTrail.push({ rho, logloss: r4(s) }); if (rho > dParams.rhoD && s <= dT.logloss + tol) dParams = Object.assign({}, dT.params, { rhoD: rho }); }
log('driver settings', JSON.stringify(dParams), 'best logloss', r4(dT.logloss), JSON.stringify(rhoTrail));
const cT = tune(ev, Object.assign({ wQc: 0.5, wSc: 1, wIncC: 0.75 }, dParams), cGrid, base);
const FINAL = Object.assign({}, DEFAULTS, cT.params);
// Second prediction mode: after qualifying, the starting grid is known. Tune how much a grid place is worth.
const gT = tune(ev, Object.assign({}, FINAL, { gridK: 10 }), { gridK: [4, 6, 8, 10, 12, 15, 18, 22, 26, 30, 36, 44] }, base);
const GRID = gT.params; log('grid setting', GRID.gridK);
const modeStats = {};
for (const [k, P] of [['before', FINAL], ['afterQuali', GRID]]) {
  const sets = { all: base, modern: { filter: e => e.year >= 2014 && !HIDDEN.has(e.year), freezeYears: HIDDEN }, hidden: { filter: e => HIDDEN.has(e.year), freezeYears: HIDDEN } };
  modeStats[k] = {};
  for (const [n, o] of Object.entries(sets)) { const r = evaluate(ev, P, o); modeStats[k][n] = { acc: pct(r.all.acc), accClean: pct(r.clean.acc), teammateAcc: pct(r.teammates.acc), favWon: pct(r.winner.favWon), top3: pct(r.winner.top3), avgMiss: +r.places.avgMiss.toFixed(2), within2: pct(r.places.within2), exact: pct(r.places.exact) }; }
  log(k, JSON.stringify(modeStats[k]));
} log('final settings', JSON.stringify(FINAL));
const without = (g, ks) => Object.fromEntries(Object.entries(g).filter(([k]) => !ks.includes(k)));
const allGrid = Object.assign({ Kd: [0, 4, 8, 12, 16, 24, 32, 48] }, without(dGrid, ['gamma']), without(cGrid, ['wQc', 'wSc', 'wIncC']));
const variants = {
  final: { label: 'Driver Elo mostly from teammates + car Elo (the system)', params: FINAL },
  pure: { label: 'Driver Elo from teammates only (the previous version)', params: Object.assign({}, FINAL, { Kd: 0 }) },
  shared: { label: 'Driver and car share the credit for every result', params: tune(ev, {}, allGrid, base).params },
  driverOnly: { label: 'One Elo per driver, car ignored', params: tune(ev, { Kc: 0, wMech: 0, bC: 0 }, without(allGrid, ['Kc', 'wMech', 'bC', 'rhoC', 'newCar']), base).params },
  carOnly: { label: 'One Elo per car, driver ignored', params: tune(ev, { Kd: 0, Ktm: 0 }, without(allGrid, ['Kd', 'Ktm', 'rhoD', 'rookie', 'bD']), base).params },
};

// Friend's trend test on real data: when a driver's car gets worse from one season to the next, does the driver's rating go up?
// -1 = always, 0 = no link, +1 = the opposite.
function trendTest(params) {
  const H = runElo(ev, params, { record: true }).hist; const rows = [];
  for (const [, h] of H.drivers) { const s = {}; for (const p of h) { const y = H.races[p.i].year; (s[y] = s[y] || []).push(p); }
    const avg = (y, k) => s[y].reduce((a, p) => a + p[k], 0) / s[y].length;
    for (const y of Object.keys(s).map(Number)) if (y >= 1980 && s[y + 1] && s[y].length >= 8 && s[y + 1].length >= 8) rows.push([avg(y + 1, 'd') - avg(y, 'd'), avg(y + 1, 'c') - avg(y, 'c')]); }
  const n = rows.length, ma = rows.reduce((a, x) => a + x[0], 0) / n, mb = rows.reduce((a, x) => a + x[1], 0) / n; let ab = 0, aa = 0, bb = 0;
  for (const x of rows) { ab += (x[0] - ma) * (x[1] - mb); aa += (x[0] - ma) ** 2; bb += (x[1] - mb) ** 2; }
  return { corr: +(ab / Math.sqrt(aa * bb)).toFixed(2), n };
}
// ---------- 3. leak test in a made-up world with known answers ----------
function leakTest(params) {
  let B = 0, C = 0, R = 0, RC = 0, RES = 0; const N = 30;
  for (let seed = 1; seed <= N; seed++) {
    const W = makeWorld(seed); const res = runElo(W.events, params);
    const ids = Object.keys(W.trueD).filter(d => W.count[d] >= 40);
    const y = ids.map(d => res.D.get(d)), x1 = ids.map(d => W.trueD[d]), x2 = ids.map(d => W.avgCar[d]);
    const m = a => a.reduce((p, q) => p + q) / a.length; const my = m(y), m1 = m(x1), m2 = m(x2);
    let s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0, syy = 0;
    for (let i = 0; i < y.length; i++) { const a = x1[i] - m1, b = x2[i] - m2, c = y[i] - my; s11 += a * a; s22 += b * b; s12 += a * b; s1y += a * c; s2y += b * c; syy += c * c; }
    const det = s11 * s22 - s12 * s12; B += (s1y * s22 - s2y * s12) / det; C += (s2y * s11 - s1y * s12) / det; R += s1y / Math.sqrt(s11 * syy);
    { const slope = s1y / s11; let ss = 0; for (let i = 0; i < y.length; i++) ss += ((y[i] - my) - slope * (x1[i] - m1)) ** 2; RES += Math.sqrt(ss / y.length); }
    // car recovery in the last season
    const ce = [], ct = []; for (const [k, c] of res.cars) { ce.push(c.r); ct.push(W.trueC[k + '#39']); }
    const mce = m(ce), mct = m(ct); let a = 0, b = 0, c2 = 0; ce.forEach((v, i) => { a += (v - mce) * (ct[i] - mct); b += (v - mce) ** 2; c2 += (ct[i] - mct) ** 2; }); RC += a / Math.sqrt(b * c2);
  }
  const W1 = makeWorld(1); const tmAcc = pct(evaluate(W1.events, params, { filter: e => e.year >= 2005 }).teammates.acc);
  return { tmAcc, noise: Math.round(RES / N), skillCorr: +(R / N).toFixed(3), carCorr: +(RC / N).toFixed(3), leakPer100: +(100 * C / N).toFixed(1), worlds: N };
}

// ---------- 4. scores for each version ----------
const from1955 = base;
const compare = {};
for (const [k, v] of Object.entries(variants)) {
  const r = evaluate(ev, v.params, from1955), m = evaluate(ev, v.params, { filter: e => e.year >= 2006 && e.year !== HOLD, freezeYears: new Set([HOLD]) });
  compare[k] = { label: v.label, acc: pct(r.all.acc), accClean: pct(r.clean.acc), logloss: r4(r.all.logloss), teammateAcc: pct(r.teammates.acc), teammateLL: r4(r.teammates.logloss), movedAcc: pct(r.moved.acc), movedLL: r4(r.moved.logloss), first5Acc: pct(r.tmFirst5.acc), first5LL: r4(r.tmFirst5.logloss), first5N: r.tmFirst5.n, favWon: pct(r.winner.favWon), winnerTop3: pct(r.winner.top3), modernAcc: pct(m.all.acc), modernClean: pct(m.clean.acc), modernTm: pct(m.teammates.acc), leak: k === 'carOnly' ? null : leakTest(v.params), trend: k === 'carOnly' ? null : trendTest(v.params).corr };
  log(k, JSON.stringify(compare[k]));
}

// ---------- 5. the hidden season ----------
const standings = {};
{
  const rows = fs.readFileSync(path.join(__dirname, '../data/raw/f1db-seasons-driver-standings.csv'), 'utf8').split('\n').slice(1);
  for (const line of rows) { const c = line.replace(/"/g, '').split(','); if (+c[0] === HOLD && /^\d+$/.test(c[2])) standings[c[4]] = { pos: +c[2], pts: +c[5] }; }
}
function hiddenTest(events, label) {
  const seasonStrength = {}; let firstRace = true;
  const r = evaluate(events, FINAL, { filter: e => e.year === HOLD, freezeYears: new Set([HOLD]), onRace(e, st) { if (firstRace) { firstRace = false; } e.entries.forEach((x, i) => { (seasonStrength[x.d] = seasonStrength[x.d] || []).push(st[i]); }); } });
  return { label, acc: pct(r.all.acc), accClean: pct(r.clean.acc), logloss: r4(r.all.logloss), teammateAcc: pct(r.teammates.acc), favWon: pct(r.winner.favWon), winnerTop3: pct(r.winner.top3), races: r.winner.n, pairs: r.all.n, seasonStrength };
}
const hidF = hiddenTest(ev, 'Forwards: using only seasons before it');
const hidB = hiddenTest(ev.slice().reverse(), 'Backwards: using only seasons after it');
const hidLive = (() => { const r = evaluate(ev, FINAL, { filter: e => e.year === HOLD }); return { label: 'Race by race: learning as the season goes', acc: pct(r.all.acc), accClean: pct(r.clean.acc), logloss: r4(r.all.logloss), teammateAcc: pct(r.teammates.acc), favWon: pct(r.winner.favWon), winnerTop3: pct(r.winner.top3), races: r.winner.n, pairs: r.all.n }; })();
const predOrder = Object.entries(hidF.seasonStrength).filter(([d, a]) => a.length >= 8).map(([d, a]) => ({ d, name: L.driverName[d], strength: a.reduce((x, y) => x + y) / a.length })).sort((a, b) => b.strength - a.strength).map((x, i) => Object.assign(x, { predicted: i + 1, actual: standings[x.d] ? standings[x.d].pos : null, points: standings[x.d] ? standings[x.d].pts : null, strength: Math.round(x.strength) }));
{ // rank correlation between predicted and actual championship order
  const a = predOrder.filter(x => x.actual); const act = a.slice().sort((x, y) => x.actual - y.actual); a.forEach(x => x.actualRank = act.indexOf(x) + 1);
  const n = a.length; const d2 = a.reduce((s, x, i) => s + (x.predicted - x.actualRank) ** 2, 0); hidF.rankCorr = +(1 - 6 * d2 / (n * (n * n - 1))).toFixed(2);
}
delete hidF.seasonStrength; delete hidB.seasonStrength;
log('hidden', JSON.stringify([hidF, hidB, hidLive])); log(predOrder.slice(0, 10).map(x => `${x.predicted}.${x.name}(actual ${x.actual})`).join(' '));
// every season hidden in turn (shows the chosen season is not a lucky pick)
const everySeason = [];
for (const y of years.filter(y => y >= 1956)) { const r = evaluate(ev, FINAL, { filter: e => e.year === y, freezeYears: new Set([y]) }); everySeason.push({ year: y, acc: pct(r.all.acc), accClean: pct(r.clean.acc), favWon: pct(r.winner.favWon) }); }
// simple yardstick: "whoever scored more points last season finishes ahead"
function naive(filter) { const pts = {}; let ok = 0, n = 0; let cur = null, prev = {}, acc = {}; const P = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  for (const r of races) { if (r.year !== cur) { prev = acc; acc = {}; cur = r.year; } if (filter(r)) for (let i = 0; i < r.entries.length; i++) for (let j = i + 1; j < r.entries.length; j++) { const a = prev[r.entries[i].d] || 0, b = prev[r.entries[j].d] || 0; n++; ok += a > b ? 1 : a === b ? 0.5 : 0; } r.entries.forEach(e => { if (e.pos && e.pos <= 10) acc[e.d] = (acc[e.d] || 0) + P[e.pos - 1]; }); }
  return pct(ok / n); }
const naiveAll = naive(e => e.year >= 1955 && e.year !== HOLD), naiveHold = naive(e => e.year === HOLD);

// ---------- 6. start with the last 2 seasons, then add older data ----------
const full = runElo(ev, FINAL, { record: true });
const lastRace = races[races.length - 1];
const grid2026 = [...new Set(races.filter(r => r.year === 2026).flatMap(r => r.entries.map(e => e.d)))].filter(d => races.filter(r => r.year === 2026 && r.entries.some(e => e.d === d)).length >= 8);
const expanding = [];
for (const start of [2025, 2024, 2022, 2020, 2017, 2014, 2010, 2006, 2000, 1990, 1980, 1970, 1960, 1950]) {
  const sub = ev.filter(e => e.year >= start); const res = runElo(sub, FINAL);
  const a = grid2026.map(d => res.D.get(d)), b = grid2026.map(d => full.D.get(d));
  const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length;
  const diffs = a.map((x, i) => Math.abs((x - ma) - (b[i] - mb)));
  const rank = arr => { const s = arr.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]); const r = []; s.forEach(([v, i], k) => r[i] = k + 1); return r; };
  const ra = rank(a), rb = rank(b), n = a.length; const rho = 1 - 6 * ra.reduce((s, x, i) => s + (x - rb[i]) ** 2, 0) / (n * (n * n - 1));
  const sc = evaluate(sub, FINAL, { filter: e => e.year === 2026 });
  const top = grid2026.map((d, i) => ({ d, v: a[i] })).sort((x, y) => y.v - x.v).slice(0, 5).map(x => L.driverName[x.d]);
  expanding.push({ start, seasons: 2026 - start + 1, meanShift: +(diffs.reduce((x, y) => x + y) / n).toFixed(1), maxShift: +Math.max(...diffs).toFixed(1), rankMatch: +rho.toFixed(3), acc2026: pct(sc.all.acc), accClean2026: pct(sc.clean.acc), top5: top });
}
log(expanding.map(x => `${x.start}: shift ${x.meanShift}/${x.maxShift} rank ${x.rankMatch} acc26 ${x.acc2026}`).join('\n'));

// ---------- 7. calibration and accuracy by season ----------
const finalEval = evaluate(ev, FINAL, { filter: e => e.year >= 1955 });
const calibration = finalEval.bins.filter(b => b.n > 200).map(b => ({ predicted: pct(b.predicted), actual: pct(b.actual), n: b.n }));
const byYear = Object.entries(finalEval.byYear).map(([y, m]) => ({ year: +y, acc: pct(m.acc) }));

// ---------- 8. more self-checks ----------
{
  let nan = 0; for (const v of full.D.values()) if (!Number.isFinite(v)) nan++;
  checks.push({ name: 'Every rating is a real number (no broken maths)', pass: nan === 0, detail: `${full.D.size} drivers checked` });
  const again = runElo(ev, FINAL); let same = true; for (const [d, v] of full.D) if (again.D.get(d) !== v) same = false;
  checks.push({ name: 'Running it twice gives exactly the same ratings', pass: same, detail: '' });
  // teammate duels are zero-sum: with no yearly pull-back and no rookie boost, total driver points must not change
  const z = runElo(ev.filter(e => e.year === 2023), Object.assign({}, FINAL, { rhoD: 1, bD: 0, rookie: 0 })); let sum = 0; for (const v of z.D.values()) sum += v;
  checks.push({ name: 'A teammate duel moves the same number of points up as down', pass: Math.abs(sum) < 1e-6, detail: `net change over the 2023 season: ${sum.toFixed(9)}` });
  // a driver's rating must not move in a race where their car broke down
  let moved = 0, n = 0; for (const h of full.hist.drivers.values()) for (const p of h) if (p.cls === 'mech') { n++; if (Math.abs(p.d + p.f - p.pre) > 1e-9) moved++; } // pre = skill + form before the race
  checks.push({ name: 'A breakdown never changes the driver\'s rating', pass: moved === 0, detail: `${n} breakdowns checked` });
  // the car must cancel exactly between teammates
  const p1 = expect(100 + 300 - (50 + 300), 400), p2 = expect(100 - 50, 400);
  checks.push({ name: 'Between teammates the car cancels out exactly', pass: Math.abs(p1 - p2) < 1e-12, detail: `${(100 * p1).toFixed(2)}% either way` });
  const lk = compare.final.leak, lp = compare.pure.leak; checks.push({ name: 'Made-up world: car speed barely leaks into the driver rating, in either direction', pass: Math.abs(lk.leakPer100) < 15, detail: `${lk.leakPer100 > 0 ? '+' : ''}${lk.leakPer100} driver points per 100 car points. Zero is perfect. Teammates-only version: ${lp.leakPer100}; credit-sharing version: +${compare.shared.leak.leakPer100}; driver-only version: +${compare.driverOnly.leak.leakPer100}.` });
  checks.push({ name: 'Real data: a driver\'s rating does not rise just because their car got worse', pass: Math.abs(compare.final.trend) < 0.1, detail: `link between a car getting worse and its driver's rating rising: ${compare.final.trend} (0 = no link, -1 = always). Teammates-only version: ${compare.pure.trend}.` });
  checks.push({ name: 'Made-up world: true car speed is recovered', pass: lk.carCorr > 0.85, detail: `match with the true car speed: ${lk.carCorr} (1 = perfect)` });
  { const dec = {}; for (const h of full.hist.drivers.values()) for (const p of h) { const k = Math.floor(full.hist.races[p.i].year / 10) * 10; (dec[k] = dec[k] || []).push(p.d); }
    const means = Object.entries(dec).map(([k, v]) => [k, Math.round(1500 + v.reduce((a, b) => a + b) / v.length)]);
    checks.push({ name: 'The scale does not drift: the average driver is near 1500 in every decade', pass: means.every(m => Math.abs(m[1] - 1500) < 60), detail: means.map(m => m[0] + 's: ' + m[1]).join(', ') }); }
  const w = races.find(r => r.year === 2021 && r.gp === 'Abu Dhabi'); checks.push({ name: 'Spot check: 2021 Abu Dhabi GP winner is Max Verstappen', pass: w && w.entries[0].d === 'max-verstappen', detail: w ? L.driverName[w.entries[0].d] : 'race not found' });
}
for (const c of checks) log(c.pass ? 'PASS' : 'FAIL', c.name, '-', c.detail);

// ---------- 9. data for the page ----------
const H = full.hist; const R = x => Math.round(x * 10) / 10;
// ---------- 9. career fit: the driver and car numbers shown on the site ----------
// The race-by-race Elo above makes the predictions (it only knows the past). For careers, graphs and rankings we use the
// career fit (src/fit.js), which uses every race at once, so a rating matches what the teammate results actually say.
// Settings chosen in src/step13.js: best held-out teammate accuracy while staying unbiased in the made-up world.
const FIT = { lamD: 0.001, Wf: 0.5, lam0: 0.00002, wQ: 1.5, wS: 0, wInc: 0.75, young: 2, youngF: 0.1 }; // young: a driver's first 2 seasons may change 10x more freely (rookies improve fast); better on held-out real races
const CF = fit(ev, FIT);
for (const [d, h] of H.drivers) for (const p of h) { const y = H.races[p.i].year; p.d = CF.driver(d, y); p.c = CF.car(y, p.car); }
{ // made-up world: the career fit must find the true skills at least as well as the Elo, without car speed leaking in
  let rF = 0, rE = 0, lk = 0; const N = 4; const corr = (a, b) => { const m = v => v.reduce((p, q) => p + q) / v.length, ma = m(a), mb = m(b); let x = 0, sa = 0, sb = 0; a.forEach((v, i) => { x += (v - ma) * (b[i] - mb); sa += (v - ma) ** 2; sb += (b[i] - mb) ** 2; }); return x / Math.sqrt(sa * sb); };
  for (let seed = 1; seed <= N; seed++) { const W = makeWorld(seed), f = fit(W.events, FIT), e = runElo(W.events, FINAL); const ids = Object.keys(W.trueD).filter(d => W.count[d] >= 40);
    const last = d => { for (let y = 2039; y >= 2000; y--) { const v = f.driver(d, y); if (v !== null) return v; } return 0; };
    const fv = ids.map(last), tv = ids.map(d => W.trueD[d]), car = ids.map(d => W.avgCar[d]); rF += corr(fv, tv); rE += corr(ids.map(d => e.D.get(d)), tv);
    const res = fv.map((v, i) => v - tv[i]), mc = car.reduce((p, q) => p + q) / car.length, mr = res.reduce((p, q) => p + q) / res.length; let a1 = 0, a2 = 0; car.forEach((v, i) => { a1 += (v - mc) * (res[i] - mr); a2 += (v - mc) ** 2; }); lk += 100 * a1 / a2; }
  checks.push({ name: 'Made-up world: the career ratings find true driver skill at least as well as the race-by-race Elo', pass: rF >= rE, detail: `match with true skill: career ${(rF / N).toFixed(3)}, race-by-race ${(rE / N).toFixed(3)} (1 = perfect)` });
  checks.push({ name: 'Made-up world: car speed barely leaks into the career ratings', pass: Math.abs(lk / N) < 15, detail: `${(lk / N).toFixed(1)} driver points per 100 car points. Zero is perfect.` });
}
{ // real data: in each season, the teammate who clearly won the head-to-head should have the higher career rating that season
  const tally = {}; for (const e of ev) { if (e.type === 'S') continue; const E = e.entries; for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const a = E[i], b = E[j]; if (a.car !== b.car || a.cls === 'mech' || b.cls === 'mech') continue;
    const [x, y, sgn] = a.d < b.d ? [a.d, b.d, 1] : [b.d, a.d, -1]; const k = e.year + '|' + x + '|' + y; const t = tally[k] = tally[k] || { w: 0, n: 0 }; t.n++; if (sgn > 0) t.w++; } }
  let ok = 0, n = 0; const bad = [];
  for (const [k, t] of Object.entries(tally)) { if (t.n < 12) continue; const share = t.w / t.n; if (share > 0.35 && share < 0.65) continue; const [y, x, z] = k.split('|'); const gap = CF.driver(x, +y) - CF.driver(z, +y); n++; if ((gap > 0) === (share > 0.5)) ok++; else bad.push(`${y} ${L.driverName[x]} v ${L.driverName[z]}`); }
  checks.push({ name: 'Real data: the teammate who clearly won a season\'s head-to-head is rated higher that season', pass: ok / n >= 0.95, detail: `${ok} of ${n} clear-cut teammate seasons agree${bad.length ? '. Exceptions: ' + bad.slice(0, 5).join('; ') : ''}` });
}
for (const c of checks.slice(-3)) log(c.pass ? 'PASS' : 'FAIL', c.name, '-', c.detail);
const entCount = {}; for (const r of races) { const s = {}; for (const e of r.entries) s[e.cons + '|' + e.ent] = 1; for (const k of Object.keys(s)) { const key = r.year + '|' + k.split('|')[0]; (entCount[key] = entCount[key] || new Set()).add(k.split('|')[1]); } }
const carLabel = (year, cons, ent) => (entCount[year + '|' + cons] && entCount[year + '|' + cons].size > 1 && L.entName[ent]) ? `${L.consName[cons]} (${L.entName[ent]})` : L.consName[cons];
const carNames = [], carIdx = {};

// ---------- 8b. benchmark: the two most average seasons of the last ten, hidden and predicted ----------
const recent = years.filter(y => y >= 2016 && y <= 2025), rStats = {};
for (const k of fKeys) { const v = recent.map(y => feat[y][k]); const m = v.reduce((a, b) => a + b) / v.length; rStats[k] = { m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1 }; }
const recentRank = recent.map(y => ({ year: y, distance: +Math.sqrt(fKeys.reduce((a, k) => a + ((feat[y][k] - rStats[k].m) / rStats[k].sd) ** 2, 0)).toFixed(2) })).sort((a, b) => a.distance - b.distance);
const benchYears = recentRank.slice(0, 2).map(x => x.year).sort();
log('benchmark seasons', JSON.stringify(recentRank));
function benchRun(events, year, frozen, P = FINAL) {
  const byRace = {};
  runElo(events, P, { freezeYears: frozen ? new Set([year]) : new Set(),
    onPair(e, p, tm, mv, rk, i, j) { if (e.year !== year) return; const r = byRace[e.raceId] = byRace[e.raceId] || { n: 0, ok: 0, nc: 0, okc: 0 }; const ok = p > 0.5 ? 1 : p === 0.5 ? 0.5 : 0; r.n++; r.ok += ok; if (e.entries[i].cls === 'fin' && e.entries[j].cls === 'fin') { r.nc++; r.okc += ok; } },
    onRace(e, st, dr, cr) { if (e.year !== year) return; const r = byRace[e.raceId] = byRace[e.raceId] || { n: 0, ok: 0, nc: 0, okc: 0 }; r.d = dr.map(Math.round); r.c = cr.map(Math.round); r.g = e.entries.map(x => x.grid || e.entries.length + 1); } });
  return byRace;
}
const benchmark = { years: benchYears, ranking: recentRank, seasons: {} };
for (const y of benchYears) {
  const modes = { before: benchRun(ev, y, true), after: benchRun(ev.slice().reverse(), y, true), live: benchRun(ev, y, false), grid: benchRun(ev, y, true, GRID), liveGrid: benchRun(ev, y, false, GRID) };
  benchmark.seasons[y] = races.filter(r => r.year === y).map(r => ({ round: r.round, date: r.date, gp: r.gp, place: r.place,
    entries: r.entries.map(e => [L.driverName[e.d], carLabel(y, e.cons, e.ent), e.pos || 0, e.cls === 'fin' ? '' : (e.cls === 'mech' ? 'Car broke' : 'Crashed')]),
    modes: Object.fromEntries(Object.entries(modes).map(([k, m]) => { const x = m[r.raceId]; return [k, { n: x.n, ok: x.ok, nc: x.nc, okc: x.okc, d: x.d, c: x.c }]; })), grid: modes.before[r.raceId].g }));
  const tot = k => { let a = 0, b = 0; for (const r of benchmark.seasons[y]) { a += r.modes[k].okc; b += r.modes[k].nc; } return pct(a / b); };
  log('benchmark', y, 'before', tot('before'), 'after', tot('after'), 'live', tot('live'), 'grid', tot('grid'), 'liveGrid', tot('liveGrid'));
}
 const carId = name => (carIdx[name] !== undefined ? carIdx[name] : (carNames.push(name), carIdx[name] = carNames.length - 1));
const drivers = [];
for (const [d, h] of H.drivers) {
  if (h.length < 1) continue;
  const seasons = {}; for (const p of h) { const y = H.races[p.i].year; (seasons[y] = seasons[y] || []).push(p); }
  const ys = Object.keys(seasons).map(Number).sort((a, b) => a - b);
  const sAvg = ys.map(y => ({ y, n: seasons[y].length, d: seasons[y].reduce((a, p) => a + p.d, 0) / seasons[y].length }));
  let best3 = null; const fullS = sAvg.filter(s => s.n >= 6);
  for (let i = 0; i + 2 < fullS.length; i++) { const v = (fullS[i].d + fullS[i + 1].d + fullS[i + 2].d) / 3; if (!best3 || v > best3.v) best3 = { v, from: fullS[i].y, to: fullS[i + 2].y }; }
  let peak = -1e9, peakI = 0; h.forEach(p => { if (p.d > peak) { peak = p.d; peakI = p.i; } });
  drivers.push({ id: d, name: L.driverName[d], nat: L.driverInfo[d].nat, n: h.length, first: ys[0], last: ys[ys.length - 1], cur: R(h[h.length - 1].d), peak: R(peak), peakYear: H.races[peakI].year,
    best3: best3 ? R(best3.v) : null, best3From: best3 ? best3.from : null, best3To: best3 ? best3.to : null, wins: h.filter(p => p.pos === 1).length,
    h: h.map(p => [p.i, Math.round(p.d), Math.round(p.c), carId(carLabel(H.races[p.i].year, p.cons, p.ent)), p.pos || 0]) });
}
drivers.sort((a, b) => b.cur - a.cur);
// car seasons
const carSeasons = {};
for (const [d, h] of H.drivers) for (const p of h) { const y = H.races[p.i].year, k = y + '|' + p.car; const c = carSeasons[k] = carSeasons[k] || { year: y, name: carLabel(y, p.cons, p.ent), byRace: {}, drivers: {}, wins: 0 }; c.byRace[p.i] = p.c; c.drivers[d] = (c.drivers[d] || 0) + 1; if (p.pos === 1) c.wins++; }
const cars = Object.values(carSeasons).map(c => { const v = Object.values(c.byRace); return { year: c.year, name: c.name, n: v.length, avg: R(v.reduce((a, b) => a + b) / v.length), end: R(v[v.length - 1]), wins: c.wins, drivers: Object.entries(c.drivers).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => L.driverName[x[0]]) }; }).filter(c => c.n >= 5);
const gridNow = lastRace.entries.map(e => { const h = H.drivers.get(e.d); const p = h[h.length - 1]; return { id: e.d, name: L.driverName[e.d], car: carLabel(2026, e.cons, e.ent), d: R(p.d), c: R(p.c) }; });
const out = {
  meta: { built: new Date().toISOString().slice(0, 10), source: 'F1DB v2026.23.0', races: races.length, firstYear: years[0], lastYear: years[years.length - 1], lastRace: `${lastRace.year} ${lastRace.gp} Grand Prix`, drivers: drivers.length, events: { quali: ev.filter(e => e.type === 'Q').length, sprint: ev.filter(e => e.type === 'S').length } },
  params: FINAL, fitParams: FIT, fitBeta: 1, rhoTrail, races: H.races.map(r => [r.year, r.round, r.gp]), carNames, drivers, cars, gridNow,
  benchmark, modeStats, gridK: GRID.gridK,
  validation: { hold: HOLD, avgRank: avgRank.slice(0, 5).map(x => ({ year: x.y, distance: +x.d.toFixed(2) })), avgFeatures: { season: feat[HOLD], average: Object.fromEntries(fKeys.map(k => [k, fStats[k].m])) }, compare, hidden: [hidF, hidB, hidLive], predOrder, everySeason, naiveAll, naiveHold, expanding, calibration, byYear, checks, overall: { acc: pct(finalEval.all.acc), accClean: pct(finalEval.clean.acc), teammateAcc: pct(finalEval.teammates.acc), favWon: pct(finalEval.winner.favWon), top3: pct(finalEval.winner.top3), pairs: finalEval.all.n } },
};
fs.writeFileSync(path.join(__dirname, '../data/results.json'), JSON.stringify(out));
log('wrote results.json', (fs.statSync(path.join(__dirname, '../data/results.json')).size / 1024).toFixed(0), 'KB');
log('TOP NOW', gridNow.slice().sort((a, b) => b.d - a.d).map(x => `${x.name} ${Math.round(1500 + x.d)} [${x.car} ${Math.round(1500 + x.c)}]`).join(' | '));
log('TOP BEST3', drivers.filter(d => d.best3 !== null).sort((a, b) => b.best3 - a.best3).slice(0, 25).map(x => `${x.name} ${Math.round(1500 + x.best3)} (${x.best3From}-${x.best3To})`).join(' | '));
log('TOP CARS', cars.slice().sort((a, b) => b.avg - a.avg).slice(0, 15).map(x => `${x.year} ${x.name} ${Math.round(1500 + x.avg)}`).join(' | '));
