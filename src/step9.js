'use strict';
const { load } = require('./load'); const { evaluate } = require('./score'); const { runElo } = require('./engine'); const { makeWorld } = require('./synth');
const ev = load().events; const P0 = require('../data/results.json').params; const HID = new Set([2001, 2019, 2022]);
const o = { filter: e => e.year >= 1955 && !HID.has(e.year), freezeYears: HID };
const worlds = []; for (let s = 1; s <= 12; s++) worlds.push(makeWorld(s));
function leak(P) { let C = 0, R = 0; for (const W of worlds) { const res = runElo(W.events, P); const ids = Object.keys(W.trueD).filter(d => W.count[d] >= 40);
  const y = ids.map(d => res.D.get(d)), x1 = ids.map(d => W.trueD[d]), x2 = ids.map(d => W.avgCar[d]); const m = a => a.reduce((p, q) => p + q) / a.length; const my = m(y), m1 = m(x1), m2 = m(x2);
  let s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0, syy = 0; for (let i = 0; i < y.length; i++) { const a = x1[i] - m1, b = x2[i] - m2, c = y[i] - my; s11 += a * a; s22 += b * b; s12 += a * b; s1y += a * c; s2y += b * c; syy += c * c; }
  C += (s2y * s11 - s1y * s12) / (s11 * s22 - s12 * s12); R += s1y / Math.sqrt(s11 * syy); } return [(100 * C / worlds.length).toFixed(1), (R / worlds.length).toFixed(2)]; }
function corr(rows) { const n = rows.length, ma = rows.reduce((a, x) => a + x[0], 0) / n, mb = rows.reduce((a, x) => a + x[1], 0) / n; let ab = 0, aa = 0, bb = 0; for (const x of rows) { ab += (x[0] - ma) * (x[1] - mb); aa += (x[0] - ma) ** 2; bb += (x[1] - mb) ** 2; } return (ab / Math.sqrt(aa * bb)).toFixed(2); }
function real(P) { const r = evaluate(ev, P, Object.assign({ record: true }, o)); const H = r.res.hist; const dl = [], b3 = [];
  for (const [d, h] of H.drivers) { const s = {}; for (const p of h) { const y = H.races[p.i].year; (s[y] = s[y] || []).push(p); }
    const ys = Object.keys(s).map(Number).sort(); const A = k => y => s[y].reduce((a, p) => a + p[k], 0) / s[y].length; const aD = A('d'), aC = A('c');
    const av = ys.filter(y => s[y].length >= 6).map(aD);
    for (const y of ys) if (y >= 1980 && s[y] && s[y + 1] && s[y].length >= 8 && s[y + 1].length >= 8) dl.push([aD(y + 1) - aD(y), aC(y + 1) - aC(y)]);
    let best = null; for (let i = 0; i + 2 < av.length; i++) { const v = (av[i] + av[i + 1] + av[i + 2]) / 3; if (best === null || v > best) best = v; } if (best !== null && h.length >= 30) b3.push([d, best]); }
  b3.sort((a, b) => b[1] - a[1]); const rk = id => b3.findIndex(x => x[0] === id) + 1;
  return [r.teammates.logloss.toFixed(4), r.tmFirst5.logloss.toFixed(4), r.all.logloss.toFixed(4), (100 * r.clean.acc).toFixed(1), 'trend', corr(dl), 'ham', rk('lewis-hamilton'), 'ver', rk('max-verstappen'), b3.slice(0, 5).map(x => x[0].split('-').pop()).join(',')].join(' '); }
for (const gamma of [0, 1]) for (const rhoD of [0.9, 1]) for (const Kd of [0, 2, 4, 6]) { const P = Object.assign({}, P0, { rhoD, Kd, gamma }); console.log('g', gamma, 'rho', rhoD, 'Kd', Kd, '|', real(P), '| leak/skill', leak(P).join(' / ')); }
