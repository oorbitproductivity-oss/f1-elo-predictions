// Experiment: career-fit rankings and the flagged teammate pairs.
'use strict';
const { fit } = require('./fit'); const { load } = require('./load'); const fs = require('fs');
const L = load(); const f = fit(L.events, JSON.parse(process.argv[2] || '{"lamD":0.001,"Wf":0.5}'));
const nRaces = {}, seasonsN = {}; for (const e of L.events) if (e.type === 'R') for (const x of e.entries) { nRaces[x.d] = (nRaces[x.d] || 0) + 1; const k = x.d + '|' + e.year; seasonsN[k] = (seasonsN[k] || 0) + 1; }
const by = {}; for (const s of f.seasons) (by[s.d] = by[s.d] || []).push(s); const best = [];
for (const [d, list] of Object.entries(by)) { const full = list.filter(s => (seasonsN[s.d + '|' + s.y] || 0) >= 6).sort((a, b) => a.y - b.y); let b3 = null;
  for (let i = 0; i + 2 < full.length; i++) { const v = (full[i].v + full[i + 1].v + full[i + 2].v) / 3; if (!b3 || v > b3.v) b3 = { v, from: full[i].y, to: full[i + 2].y }; }
  if (b3 && nRaces[d] >= 30) best.push({ d, ...b3 }); }
best.sort((a, b) => b.v - a.v); fs.writeFileSync(__dirname + '/../data/fit-rank.json', JSON.stringify(best));
console.log(best.slice(0, 40).map((x, i) => `${i + 1}.${L.driverName[x.d]} ${Math.round(1500 + x.v)} (${x.from}-${x.to % 100})`).join(' | '));
const pairs = [['george-russell','lewis-hamilton'],['nelson-piquet','nigel-mansell'],['oscar-piastri','lando-norris'],['carlos-sainz-jr','charles-leclerc'],['heinz-harald-frentzen','jacques-villeneuve'],['jacques-laffite','keke-rosberg'],['gilles-villeneuve','jody-scheckter'],['riccardo-patrese','nigel-mansell'],['niki-lauda','alain-prost'],['ayrton-senna','alain-prost'],['max-verstappen','sergio-perez'],['fernando-alonso','lewis-hamilton'],['sebastian-vettel','mark-webber'],['nico-rosberg','lewis-hamilton']];
const rk = d => best.findIndex(x => x.d === d) + 1;
for (const [a, b] of pairs) { const ys = []; for (let y = 1950; y <= 2026; y++) { const va = f.driver(a, y), vb = f.driver(b, y); if (va !== null && vb !== null) ys.push(`${y}:${Math.round(va - vb)}`); }
  console.log(`${L.driverName[a]} #${rk(a)} vs ${L.driverName[b]} #${rk(b)} | gap by season (first minus second, while both racing): ${ys.join(' ')}`); }
