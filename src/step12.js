// Experiment: for flagged teammate pairs, what skill did the model give each driver WHILE they were teammates?
'use strict';
const R = require('../data/results.json');
const pairs = JSON.parse(process.argv[2]);
const byId = id => R.drivers.find(x => x.id === id);
for (const [a, b] of pairs) {
  const A = byId(a), B = byId(b); const ra = new Map(A.h.map(x => [x[0], x])), out = [];
  const years = {};
  for (const x of B.h) { const y = ra.get(x[0]); if (y && y[3] === x[3]) { const yr = R.races[x[0]][0]; (years[yr] = years[yr] || []).push([y[1], x[1]]); } }
  for (const [yr, v] of Object.entries(years)) out.push(`${yr}: ${Math.round(v.reduce((s, p) => s + p[0], 0) / v.length) + 1500} v ${Math.round(v.reduce((s, p) => s + p[1], 0) / v.length) + 1500}`);
  console.log(`${A.name} (best3 ${1500 + A.best3} ${A.best3From}-${A.best3To}) vs ${B.name} (best3 ${1500 + B.best3} ${B.best3From}-${B.best3To}) | together: ${out.join(', ')}`);
}
