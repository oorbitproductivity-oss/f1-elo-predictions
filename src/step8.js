'use strict';
const { load } = require('./load'); const { evaluate } = require('./score'); const { runElo } = require('./engine'); const { makeWorld } = require('./synth');
const ev = load().events; const P0 = require('../data/results.json').params; const HID = new Set([2001, 2019, 2022]);
const o = { filter: e => e.year >= 1955 && !HID.has(e.year), freezeYears: HID };
const worlds = []; for (let s = 1; s <= 12; s++) worlds.push(makeWorld(s));
function leak(P) { let C = 0, R = 0; for (const W of worlds) { const res = runElo(W.events, P); const ids = Object.keys(W.trueD).filter(d => W.count[d] >= 40);
  const y = ids.map(d => res.D.get(d)), x1 = ids.map(d => W.trueD[d]), x2 = ids.map(d => W.avgCar[d]); const m = a => a.reduce((p, q) => p + q) / a.length; const my = m(y), m1 = m(x1), m2 = m(x2);
  let s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0, syy = 0; for (let i = 0; i < y.length; i++) { const a = x1[i] - m1, b = x2[i] - m2, c = y[i] - my; s11 += a * a; s22 += b * b; s12 += a * b; s1y += a * c; s2y += b * c; syy += c * c; }
  C += (s2y * s11 - s1y * s12) / (s11 * s22 - s12 * s12); R += s1y / Math.sqrt(s11 * syy); } return [(100 * C / worlds.length).toFixed(1), (R / worlds.length).toFixed(2)]; }
function real(P) { const r = evaluate(ev, P, Object.assign({ record: true }, o)); const H = r.res.hist; const rows = [], b3 = [];
  for (const [d, h] of H.drivers) { const s = {}; for (const p of h) { const y = H.races[p.i].year; (s[y] = s[y] || []).push(p); }
    const ys = Object.keys(s).map(Number).sort(); const av = ys.filter(y => s[y].length >= 6).map(y => s[y].reduce((a, p) => a + p.d, 0) / s[y].length);
    for (const y of ys) if (y >= 1980 && s[y].length >= 8) rows.push([s[y].reduce((a, p) => a + p.d, 0) / s[y].length, s[y].reduce((a, p) => a + p.c, 0) / s[y].length]);
    let best = null; for (let i = 0; i + 2 < av.length; i++) { const v = (av[i] + av[i + 1] + av[i + 2]) / 3; if (best === null || v > best) best = v; } if (best !== null && h.length >= 30) b3.push([d, best]); }
  b3.sort((a, b) => b[1] - a[1]); const rk = id => b3.findIndex(x => x[0] === id) + 1;
  const n = rows.length, ma = rows.reduce((a, x) => a + x[0], 0) / n, mb = rows.reduce((a, x) => a + x[1], 0) / n; let ab = 0, aa = 0, bb = 0; for (const x of rows) { ab += (x[0] - ma) * (x[1] - mb); aa += (x[0] - ma) ** 2; bb += (x[1] - mb) ** 2; }
  return { tm: r.teammates.logloss.toFixed(4), f5: r.tmFirst5.logloss.toFixed(4), f5acc: (100 * r.tmFirst5.acc).toFixed(1), all: r.all.logloss.toFixed(4), clean: (100 * r.clean.acc).toFixed(1), corrDC: (ab / Math.sqrt(aa * bb)).toFixed(2), ham: rk('lewis-hamilton'), ver: rk('max-verstappen'), rus: rk('george-russell'), top: b3.slice(0, 6).map(x => x[0].split('-').pop()).join(',') }; }
for (const rhoD of [0.9, 1]) for (const Kd of [0, 4, 8, 12, 16, 24]) { const P = Object.assign({}, P0, { rhoD, Kd }); console.log('rhoD', rhoD, 'Kd', Kd, JSON.stringify(real(P)), 'leak/skill', leak(P).join(' / ')); }
