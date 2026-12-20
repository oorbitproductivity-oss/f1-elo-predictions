// Sense-check sheet: for famous drivers, what the model says next to the hard record (titles, wins, teammate head-to-heads).
// Writes audit.md. Used to spot ratings that look wrong, then check whether the maths backs them up.
'use strict';
const fs = require('fs'); const path = require('path');
const { load } = require('./load');
const R = require('../data/results.json'); const L = load();
const FAMOUS = ['lewis-hamilton','ayrton-senna','alain-prost','michael-schumacher','fernando-alonso','sebastian-vettel','kimi-raikkonen','mika-hakkinen','niki-lauda','jackie-stewart','jim-clark','juan-manuel-fangio','stirling-moss','nigel-mansell','nelson-piquet','nico-rosberg','keke-rosberg','jenson-button','mark-webber','valtteri-bottas','daniel-ricciardo','charles-leclerc','lando-norris','oscar-piastri','george-russell','max-verstappen','james-hunt','gilles-villeneuve','jacques-villeneuve','damon-hill','graham-hill','jack-brabham','emerson-fittipaldi','alberto-ascari','jochen-rindt','ronnie-peterson','rubens-barrichello','david-coulthard','felipe-massa','sergio-perez','carlos-sainz-jr','heinz-harald-frentzen','gerhard-berger','jean-alesi','juan-pablo-montoya','robert-kubica','mario-andretti','jody-scheckter','alan-jones','kimi-antonelli'];
const titles = {};
for (const line of fs.readFileSync(path.join(__dirname, '../data/raw/f1db-seasons-driver-standings.csv'), 'utf8').split('\n').slice(1)) { const c = line.replace(/"/g, '').split(','); if (c[6] === 'true') titles[c[4]] = (titles[c[4]] || 0) + 1; }
// teammate head-to-heads: quali (any), race (both classified finishers, no breakdowns)
const h2h = {}; const add = (a, b, k) => { const x = (h2h[a] = h2h[a] || {}); const y = (x[b] = x[b] || { qW: 0, qL: 0, rW: 0, rL: 0 }); y[k]++; };
for (const ev of L.events) { if (ev.type === 'S') continue; const E = ev.entries;
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { if (E[i].car !== E[j].car) continue;
    if (ev.type === 'Q') { add(E[i].d, E[j].d, 'qW'); add(E[j].d, E[i].d, 'qL'); }
    else if (E[i].cls === 'fin' && E[j].cls === 'fin') { add(E[i].d, E[j].d, 'rW'); add(E[j].d, E[i].d, 'rL'); } } }
const ranked = R.drivers.filter(x => x.best3 !== null && x.n >= 30).sort((p, q) => q.best3 - p.best3);
const rankOf = id => ranked.findIndex(x => x.id === id) + 1;
const ids = [...new Set([...ranked.slice(0, 30).map(x => x.id), ...FAMOUS])].filter(id => R.drivers.some(x => x.id === id));
const rows = ids.map(id => { const d = R.drivers.find(x => x.id === id); const t = h2h[id] || {};
  const tot = Object.values(t).reduce((a, y) => ({ qW: a.qW + y.qW, qL: a.qL + y.qL, rW: a.rW + y.rW, rL: a.rL + y.rL }), { qW: 0, qL: 0, rW: 0, rL: 0 });
  const mates = Object.entries(t).sort((a, b) => (b[1].qW + b[1].qL + b[1].rW + b[1].rL) - (a[1].qW + a[1].qL + a[1].rW + a[1].rL)).slice(0, 4)
    .map(([m, y]) => `${(L.driverName[m] || m).split(' ').pop()}(#${rankOf(m) || '-'}) Q${y.qW}-${y.qL} R${y.rW}-${y.rL}`).join('; ');
  return { rank: rankOf(id) || 999, line: `| ${rankOf(id) || '-'} | ${d.name} | ${d.best3 !== null ? 1500 + d.best3 : '-'} (${d.best3From || ''}-${d.best3To || ''}) | ${d.first}-${d.last} | ${d.n} | ${d.wins} | ${titles[id] || 0} | Q ${tot.qW}-${tot.qL}, R ${tot.rW}-${tot.rL} | ${mates} |` }; })
  .sort((a, b) => a.rank - b.rank);
const out = `# Driver sense-check (built ${R.meta.built})\n\nRank = model all-time rank by best 3 seasons in a row (drivers with 30+ races). Teammate record: Q = qualifying wins-losses, R = races where both finished. (#n) = that teammate's own rank.\n\n| Rank | Driver | Best-3 Elo (years) | Career | Races | Wins | Titles | Teammate record (all) | Main teammates |\n|---|---|---|---|---|---|---|---|---|\n` + rows.map(r => r.line).join('\n') + '\n';
fs.writeFileSync(path.join(__dirname, '../audit.md'), out); console.log(out.length, 'chars,', rows.length, 'drivers');
{ const cars = R.cars.slice().sort((a, b) => b.avg - a.avg).slice(0, 20).map((c, i) => `| ${i + 1} | ${c.year} ${c.name} | ${Math.round(1500 + c.avg)} | ${c.wins} | ${c.drivers.join(', ')} |`).join('\n');
  fs.appendFileSync(path.join(__dirname, '../audit.md'), `\n## Top 20 cars (car rating with the drivers taken out)\n\n| Rank | Car | Rating | Wins | Drivers |\n|---|---|---|---|---|\n${cars}\n`); }
