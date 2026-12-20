// Career fit ("hindsight" ratings). Unlike the race-by-race Elo, this looks at EVERY race at once, before and after,
// and finds the driver-per-season and car-per-season ratings that best explain all the results together.
// A driver's rating may change from one season to the next, but each change costs a penalty (lamD), so careers stay smooth
// unless the results really say otherwise. Teammate duels say who is the better driver (same car); the rest of the grid
// says how fast each car was. Used for the career graphs and rankings. Predictions still use the race-by-race Elo (no hindsight).
'use strict';
const K = Math.LN10 / 400; // rating gap of 400 = 10-to-1 odds, same scale as the Elo

function fit(events, o = {}) {
  const P = Object.assign({ lamD: 0.002, lamC: 0.0001, lam0: 0.00002, Wf: 1, wQ: 1.5, wS: 0, wInc: 0.75, iters: 400, holdout: null, beta: 1, young: 0, youngF: 1 }, o);
  const dIdx = new Map(), cIdx = new Map(), dKeys = [], cKeys = [];
  const di = (d, y) => { const k = d + '|' + y; let i = dIdx.get(k); if (i === undefined) { i = dKeys.length; dIdx.set(k, i); dKeys.push([d, y]); } return i; };
  const ci = (y, c) => { const k = y + '|' + c; let i = cIdx.get(k); if (i === undefined) { i = cKeys.length; cIdx.set(k, i); cKeys.push([y, c]); } return i; };
  const T = [], F = [], testT = [], testF = []; const nSeen = [];
  events.forEach((ev, evI) => {
    const w0 = ev.type === 'R' ? 1 : ev.type === 'Q' ? P.wQ : P.wS; if (!w0) return;
    const held = P.holdout && P.holdout(ev, evI);
    const E = ev.entries, n = E.length, D = E.map(e => di(e.d, ev.year)), C = E.map(e => ci(ev.year, e.car));
    for (const i of D) nSeen[i] = (nSeen[i] || 0) + 1;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = E[i], b = E[j]; if (a.cls === 'mech' || b.cls === 'mech') continue;
      const w = w0 * (a.cls === 'inc' || b.cls === 'inc' ? P.wInc : 1); if (!w) continue;
      if (a.car === b.car) (held ? testT : T).push([D[i], D[j], w]);
      else (held ? testF : F).push([D[i], D[j], C[i], C[j], P.Wf * w / (n - 1)]);
    }
  });
  // smoothness links: same driver, consecutive seasons they raced
  const byDriver = new Map(); dKeys.forEach(([d, y], i) => { if (!byDriver.has(d)) byDriver.set(d, []); byDriver.get(d).push([y, i]); });
  const links = []; for (const list of byDriver.values()) { list.sort((a, b) => a[0] - b[0]); for (let k = 1; k < list.length; k++) links.push([list[k - 1][1], list[k][1], (k <= P.young ? P.youngF : 1) * P.lamD / Math.max(1, list[k][0] - list[k - 1][0])]); }
  const x = new Float64Array(dKeys.length), c = new Float64Array(cKeys.length);
  const gx = new Float64Array(x.length), hx = new Float64Array(x.length), gc = new Float64Array(c.length), hc = new Float64Array(c.length);
  let loss = 0;
  for (let it = 0; it < P.iters; it++) {
    gx.fill(0); hx.fill(0); gc.fill(0); hc.fill(0); loss = 0;
    for (const [a, b, w] of T) { const z = K * (x[a] - x[b]), p = 1 / (1 + Math.exp(-z)); loss -= w * Math.log(p); const g = -w * K * (1 - p), h = w * K * K * p * (1 - p); gx[a] += g; gx[b] -= g; hx[a] += h; hx[b] += h; }
    const B = P.beta; for (const [a, b, ca, cb, w] of F) { const z = K * (B * (x[a] - x[b]) + c[ca] - c[cb]), p = 1 / (1 + Math.exp(-z)); loss -= w * Math.log(p); const g = -w * K * (1 - p), h = w * K * K * p * (1 - p); gx[a] += B * g; gx[b] -= B * g; hx[a] += B * B * h; hx[b] += B * B * h; gc[ca] += g; gc[cb] -= g; hc[ca] += h; hc[cb] += h; }
    for (const [a, b, l] of links) { const d = x[a] - x[b]; loss += l * d * d; gx[a] += 2 * l * d; gx[b] -= 2 * l * d; hx[a] += 2 * l; hx[b] += 2 * l; }
    for (let i = 0; i < x.length; i++) { loss += P.lam0 * x[i] * x[i]; gx[i] += 2 * P.lam0 * x[i]; hx[i] += 2 * P.lam0; x[i] -= 0.7 * gx[i] / hx[i]; }
    for (let i = 0; i < c.length; i++) { loss += P.lamC * c[i] * c[i]; gc[i] += 2 * P.lamC * c[i]; hc[i] += 2 * P.lamC; c[i] -= 0.7 * gc[i] / hc[i]; }
  }
  const B = P.beta;
  // re-centre each season so that season's drivers average 0 (shown as 1500); cars take the opposite shift, so no prediction changes
  // weighted by how many sessions each driver took part in, so one-off entries (and the separate Indy 500 field of the 1950s) barely count
  const yrSum = {}; dKeys.forEach(([, y], i) => { const s = yrSum[y] = yrSum[y] || [0, 0]; s[0] += x[i] * nSeen[i]; s[1] += nSeen[i]; });
  dKeys.forEach(([, y], i) => { x[i] -= yrSum[y][0] / yrSum[y][1]; }); cKeys.forEach(([y], i) => { c[i] += B * yrSum[y][0] / yrSum[y][1]; });
  const ll = (L, fn) => { let s = 0, n = 0, ok = 0; for (const r of L) { const z = fn(r), p = 1 / (1 + Math.exp(-K * z)); s -= Math.log(p); n++; ok += z > 0 ? 1 : z === 0 ? 0.5 : 0; } return n ? { logloss: s / n, acc: ok / n, n } : null; };
  return {
    loss, driver: (d, y) => { const i = dIdx.get(d + '|' + y); return i === undefined ? null : x[i]; }, car: (y, k) => { const i = cIdx.get(y + '|' + k); return i === undefined ? null : c[i]; },
    seasons: dKeys.map(([d, y], i) => ({ d, y, v: x[i] })),
    test: P.holdout ? { teammates: ll(testT, r => x[r[0]] - x[r[1]]), field: ll(testF, r => B * (x[r[0]] - x[r[1]]) + c[r[2]] - c[r[3]]) } : null,
  };
}
module.exports = { fit };
