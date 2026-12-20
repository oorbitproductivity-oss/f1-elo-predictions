// F1 Elo page. All ratings come from data.json (built by src/build.js). Ratings are stored centred on 0;
// the page adds 1500 for display.
'use strict';
let DATA, byId = {}, view = document.getElementById('view');
const saved = (window.claude && window.claude.hot && window.claude.hot.data) || {};
const state = Object.assign({ rankMode: 'grid', driver: 'max-verstappen', a: 'max-verstappen', b: 'lewis-hamilton', cmpMode: 'best', seats: null, bYear: null, bMode: 'before', bRace: 0 }, saved);
if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => state);

const elo = x => Math.round(1500 + x);
const pc = (x, d = 0) => (100 * x).toFixed(d) + '%';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
const chance = diff => 1 / (1 + Math.pow(10, -diff / 400));
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
// A past driver is placed at their best three-season level; a current driver at their latest rating.
const level = d => (d.last === DATA.meta.lastYear ? d.cur : (d.best3 !== null ? d.best3 : d.peak));

// ---------- a small line chart with a hover read-out ----------
function lineChart(host, o) {
  const W = 720, H = o.height || 300, m = { l: 46, r: 14, t: 12, b: 28 };
  const xs = o.series.flatMap(s => s.pts.map(p => p[0])), ys = o.series.flatMap(s => s.pts.map(p => p[1])).concat(o.include || []);
  if (!xs.length) { host.textContent = 'No data.'; return; }
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (x1 === x0) x1 = x0 + 1; const pad = (y1 - y0) * 0.08 || 10; y0 -= pad; y1 += pad;
  const X = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = v => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200].find(s => (y1 - y0) / s <= 6) || 500;
  let g = '';
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="var(--muted)">${o.yFmt ? o.yFmt(v) : v}</text>`;
  for (const t of (o.xTicks || [])) if (t[0] >= x0 && t[0] <= x1) g += `<text x="${X(t[0])}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--muted)">${t[1]}</text>`;
  if (o.ref !== undefined) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(o.ref)}" y2="${Y(o.ref)}" stroke="var(--muted)" stroke-dasharray="4 4"/>`;
  if (o.diag) g += `<line x1="${X(Math.max(x0, y0))}" y1="${Y(Math.max(x0, y0))}" x2="${X(Math.min(x1, y1))}" y2="${Y(Math.min(x1, y1))}" stroke="var(--muted)" stroke-dasharray="4 4"/>`;
  for (const s of o.series) {
    g += `<path d="${s.pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
    if (s.dots) g += s.pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`).join('');
  }
  host.classList.add('chart');
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label)}">${g}<line id="cross" y1="${m.t}" y2="${H - m.b}" stroke="var(--muted)" visibility="hidden"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent"/></svg><div class="tip"></div>`;
  const svg = host.querySelector('svg'), tip = host.querySelector('.tip'), cross = host.querySelector('#cross');
  const all = [...new Set(xs)].sort((a, b) => a - b);
  const move = e => {
    const r = svg.getBoundingClientRect(), px = ((e.touches ? e.touches[0].clientX : e.clientX) - r.left) / r.width * W;
    const xv = x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0);
    const near = all.reduce((a, b) => Math.abs(b - xv) < Math.abs(a - xv) ? b : a);
    const lines = o.series.map(s => { const p = s.pts.find(q => q[0] === near); return p ? `${s.name}: ${o.yFmt ? o.yFmt(p[1]) : p[1]}` : null; }).filter(Boolean);
    cross.setAttribute('x1', X(near)); cross.setAttribute('x2', X(near)); cross.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(o.xFmt ? o.xFmt(near) : near)}</b><br>${lines.map(esc).join('<br>')}`;
    tip.style.display = 'block'; tip.style.left = Math.min(Math.max(X(near) / W * r.width, 70), r.width - 70) + 'px'; tip.style.top = (m.t / H * r.height + 34) + 'px';
  };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => { tip.style.display = 'none'; cross.setAttribute('visibility', 'hidden'); });
}
const legend = items => `<div class="legend">${items.map(i => `<span><span class="dot" style="background:${i[1]}"></span>${esc(i[0])}</span>`).join('')}</div>`;
const raceX = i => DATA.races[i][0] + (DATA.races[i][1] - 1) / 26;
const raceName = x => { const y = Math.floor(x + 1e-6), rd = Math.round((x - y) * 26) + 1; const r = DATA.races.find(q => q[0] === y && q[1] === rd); return r ? `${y} ${r[2]}` : String(y); };
const yearTicks = (a, b) => { const span = b - a, st = span > 40 ? 10 : span > 16 ? 5 : span > 7 ? 2 : 1; const t = []; for (let y = Math.ceil(a / st) * st; y <= b; y += st) t.push([y, String(y)]); return t; };
// A click-to-open driver picker: a button that opens a search box with a list that narrows as you type.
const driverInput = (id, label, val, aria) => `<div class="pick" data-pick="${id}">${label ? `<span class="picklabel">${label}</span>` : ''}<button type="button" class="pickbtn" aria-haspopup="listbox"${aria ? ` aria-label="${esc(aria)}"` : ''}><span>${esc(byId[val] ? byId[val].name : 'Choose a driver')}</span><span aria-hidden="true">&#9662;</span></button></div>`;
let PANEL = null;
function closePicker() { if (PANEL) { PANEL.remove(); PANEL = null; } }
function openPicker(btn, onPick) {
  closePicker();
  const r = btn.getBoundingClientRect(), w = Math.min(300, innerWidth - 16);
  PANEL = document.createElement('div'); PANEL.className = 'pickpanel';
  PANEL.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px'; PANEL.style.width = w + 'px';
  if (innerHeight - r.bottom > 300 || r.top < 300) PANEL.style.top = (r.bottom + 4) + 'px'; else PANEL.style.bottom = (innerHeight - r.top + 4) + 'px';
  PANEL.innerHTML = '<input type="text" id="pickSearch" placeholder="Search drivers" autocomplete="off" aria-label="Search drivers"><ul role="listbox"></ul>';
  document.body.appendChild(PANEL);
  const inp = PANEL.querySelector('input'), ul = PANEL.querySelector('ul');
  const now = DATA.meta.lastYear, all = DATA.drivers.slice().sort((p, q) => (q.last === now) - (p.last === now) || a2z(p, q));
  let shown = [];
  const fill = () => {
    const q = inp.value.trim().toLowerCase();
    // names where a word STARTS with what was typed come first, then names that contain it anywhere
    const starts = [], has = [];
    for (const d of all) { const n = plain(d.name); if (!q) starts.push(d); else if (n.split(/[\s-]+/).some(wd => wd.startsWith(q)) || n.startsWith(q)) starts.push(d); else if (n.includes(q)) has.push(d); }
    shown = starts.concat(has).slice(0, 60);
    ul.innerHTML = shown.length ? shown.map((d, i) => `<li role="option" data-i="${i}"><span>${esc(d.name)}</span><span class="muted small">${d.first === d.last ? d.first : d.first + ' to ' + d.last}</span></li>`).join('') : '<li class="muted">No driver matches that.</li>';
  };
  const choose = d => { closePicker(); onPick(d); };
  inp.oninput = fill;
  inp.onkeydown = e => { if (e.key === 'Enter' && shown[0]) choose(shown[0]); if (e.key === 'Escape') { closePicker(); btn.focus(); } };
  ul.onclick = e => { const li = e.target.closest('li[data-i]'); if (li) choose(shown[+li.dataset.i]); };
  fill(); inp.focus();
}
const plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const a2z = (p, q) => p.name.localeCompare(q.name);
addEventListener('pointerdown', e => { if (PANEL && !PANEL.contains(e.target) && !e.target.closest('.pickbtn')) closePicker(); });
addEventListener('hashchange', closePicker);
// Connects every picker on the page: handlers is { pickerId: function(driver) }, or one function(id, driver).
function wirePickers(handler) { view.querySelectorAll('.pick').forEach(el => { const btn = el.querySelector('.pickbtn'); btn.onclick = () => (PANEL ? closePicker() : openPicker(btn, d => handler(el.dataset.pick, d))); }); }
const findDriver = name => DATA.drivers.find(d => d.name.toLowerCase() === name.trim().toLowerCase());

// ---------- Rankings ----------
// One row per driver, per season, per car they drove: average driver Elo and car Elo over those races.
let SEASON_ROWS = null;
function seasonRows() {
  if (SEASON_ROWS) return SEASON_ROWS;
  const out = [];
  for (const d of DATA.drivers) {
    const g = {};
    for (const p of d.h) { const y = DATA.races[p[0]][0], k = y + '|' + p[3]; const r = g[k] = g[k] || { id: d.id, name: d.name, year: y, car: DATA.carNames[p[3]], n: 0, d: 0, c: 0, wins: 0 }; r.n++; r.d += p[1]; r.c += p[2]; if (p[4] === 1) r.wins++; }
    for (const r of Object.values(g)) { r.d /= r.n; r.c /= r.n; r.combo = r.c + DATA.fitBeta * r.d; out.push(r); }
  }
  return (SEASON_ROWS = out);
}
function rankings() {
  const whats = [['driver', 'Best driver'], ['car', 'Best car'], ['combo', 'Best driver + car pairing']];
  const last = DATA.meta.lastYear, whens = [[String(last), String(last)], [String(last - 1), String(last - 1)], ['all', 'All time']];
  if (!whats.some(x => x[0] === state.rankWhat)) state.rankWhat = 'driver';
  if (!whens.some(x => x[0] === state.rankWhen)) state.rankWhen = String(last);
  const what = state.rankWhat, when = state.rankWhen, year = when === 'all' ? null : +when;
  const bar = (v, lo, hi, cls) => `<td style="width:18%"><div class="bar ${cls}" style="width:${Math.max(4, 100 * (v - lo) / ((hi - lo) || 1))}%"></div></td>`;
  let head = '', rows = '', note = '', click = false;
  const worst = !!state.rankWorst, cut = (arr, n) => (worst ? arr.reverse() : arr).slice(0, n), ends = (list, k) => { const v = list.map(x => x[k]); return [Math.max(...v), Math.min(...v)]; };
  if (what === 'driver' && year) {
    const r = seasonRows().filter(x => x.year === year), by = {};
    for (const x of r) { const m = by[x.id] = by[x.id] || { id: x.id, name: x.name, n: 0, d: 0, cars: [], wins: 0 }; m.d += x.d * x.n; m.n += x.n; m.cars.push(x.car); m.wins += x.wins; }
    const list = Object.values(by).filter(m => m.n >= 5).map(m => (m.d /= m.n, m)).sort((p, q) => q.d - p.d); if (worst) list.reverse(); const [hi, lo] = ends(list, 'd');
    head = '<th>#</th><th>Driver</th><th class="n">Driver Elo</th><th></th><th class="n">Races</th><th class="n">Wins</th><th>Drove for</th>';
    rows = list.map((m, i) => `<tr class="click" data-d="${m.id}"><td>${i + 1}</td><td>${esc(m.name)}</td><td class="n"><b>${elo(m.d)}</b></td>${bar(m.d, lo, hi, '')}<td class="n">${m.n}</td><td class="n">${m.wins}</td><td class="muted">${esc(m.cars.join(' / '))}</td></tr>`).join('');
    note = `Driver skill alone, averaged over the ${year} season. The car is taken out, so a driver in a slow car can top this list. "Drove for" is only there to show where they raced; it does not affect the ranking.`; click = true;
  } else if (what === 'driver') {
    const list = cut(DATA.drivers.filter(x => x.best3 !== null && x.n >= 30).sort((p, q) => q.best3 - p.best3), 50), [hi, lo] = ends(list, 'best3');
    head = '<th>#</th><th>Driver</th><th class="n">Driver Elo</th><th></th><th>Best 3 seasons</th><th class="n">Races</th><th class="n">Wins</th>';
    rows = list.map((x, i) => `<tr class="click" data-d="${x.id}"><td>${i + 1}</td><td>${esc(x.name)}</td><td class="n"><b>${elo(x.best3)}</b></td>${bar(x.best3, lo, hi, '')}<td>${x.best3From} to ${x.best3To}</td><td class="n">${x.n}</td><td class="n">${x.wins}</td></tr>`).join('');
    note = 'Driver skill alone, with the car taken out: each driver\'s best three seasons in a row, averaged, so one lucky run cannot win it. Drivers with at least 30 races.'; click = true;
  } else if (what === 'car') {
    const list = cut(DATA.cars.filter(c => !year || c.year === year).sort((p, q) => q.avg - p.avg), 40), [hi, lo] = ends(list, 'avg');
    head = `<th>#</th>${year ? '' : '<th>Season</th>'}<th>Car</th><th class="n">Car Elo</th><th></th><th class="n">Wins</th><th>Main drivers</th>`;
    rows = list.map((x, i) => `<tr><td>${i + 1}</td>${year ? '' : `<td>${x.year}</td>`}<td>${esc(x.name)}</td><td class="n"><b>${elo(x.avg)}</b></td>${bar(x.avg, lo, hi, 'car')}<td class="n">${x.wins}</td><td class="muted">${esc(x.drivers.join(', '))}</td></tr>`).join('');
    note = `The speed of the car alone, averaged over ${year ? 'the ' + year + ' season' : 'each season'}, with its drivers' skill subtracted. ${year ? '' : 'Each car is compared with the rest of its own grid.'}`;
  } else {
    const list = cut(seasonRows().filter(x => (year ? x.year === year && x.n >= 5 : x.n >= 8)).sort((p, q) => q.combo - p.combo), year ? 40 : 50), [hi, lo] = ends(list, 'combo');
    head = `<th>#</th>${year ? '' : '<th>Season</th>'}<th>Driver</th><th>Car</th><th class="n">Pairing strength</th><th></th><th class="n">Driver Elo</th><th class="n">Car Elo</th><th class="n">Wins</th>`;
    rows = list.map((x, i) => `<tr class="click" data-d="${x.id}"><td>${i + 1}</td>${year ? '' : `<td>${x.year}</td>`}<td>${esc(x.name)}</td><td>${esc(x.car)}</td><td class="n"><b>${elo(x.combo)}</b></td>${bar(x.combo, lo, hi, '')}<td class="n">${elo(x.d)}</td><td class="n">${elo(x.c)}</td><td class="n">${x.wins}</td></tr>`).join('');
    note = `The strongest driver and car together: the package you would least want to race against${year ? ' in ' + year : ', from any season'}. Pairing strength is the car rating plus ${Math.round(DATA.fitBeta * 100)}% of the driver's edge, the same sum the race predictor uses. A great driver in a slow car ranks low here; that is what the "Best driver" view is for.`; click = true;
  }
  const seg = (list, cur, attr) => `<div class="seg">${list.map(x => `<button data-${attr}="${x[0]}" aria-pressed="${x[0] === cur}">${x[1]}</button>`).join('')}</div>`;
  const gd = DATA.drivers.filter(x => x.best3 !== null && x.n >= 30).sort((p, q) => q.best3 - p.best3), gc = DATA.cars.slice().sort((p, q) => q.avg - p.avg);
  const gw = (tag, name, v, sub, col) => `<div class="tile"><span>${tag}</span><b style="font-size:1.5rem;color:${col}">${esc(name)}</b><span>${elo(v)} · ${esc(sub)}</span></div>`;
  const G = gd[0], W = gd[gd.length - 1], GC = gc[0], WC = gc[gc.length - 1];
  const tiles = `<div class="tiles">${gw('GOAT driver (best of all time)', G.name, G.best3, G.best3From + ' to ' + G.best3To, 'var(--driver)')}${gw('WOAT driver (worst of all time)', W.name, W.best3, W.best3From + ' to ' + W.best3To, 'var(--driver)')}${gw('GOAT car', GC.year + ' ' + GC.name, GC.avg, GC.drivers.slice(0, 2).join(', '), 'var(--car)')}${gw('WOAT car', WC.year + ' ' + WC.name, WC.avg, WC.drivers.slice(0, 2).join(', '), 'var(--car)')}</div><p class="muted small">Drivers are judged on their best three seasons in a row and need at least 30 races, so the WOAT is the lowest-rated driver who still lasted that long. Plenty of drivers were worse but did not last long enough to rate fairly. Tap "Worst first" below to see the bottom of any list.</p>`;
  view.replaceChildren(h(`<section class="panel"><h2>Rankings</h2>${tiles}<div class="row"><span class="muted small" style="width:3.5em">Show</span>${seg(whats, what, 'what')}</div><div class="row"><span class="muted small" style="width:3.5em">When</span>${seg(whens, when, 'when')}</div><div class="row"><span class="muted small" style="width:3.5em">Order</span>${seg([['best', 'Best first'], ['worst', 'Worst first']], worst ? 'worst' : 'best', 'ord')}</div><p class="muted small">${note}</p><div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>${click ? '<p class="muted small">Tap a row to open that driver\'s career.</p>' : ''}<p class="note">Read small gaps with care. Tests in a made-up world put the typical error of a driver rating at roughly ${DATA.validation.compare.final.leak.noise} points, so two drivers within about ${Math.round(DATA.validation.compare.final.leak.noise / 10) * 10} points are too close to call. Ratings also compare a driver with the rivals of their own era. 1500 is the grid average for drivers and for cars.</p></section>`));
  view.querySelectorAll('[data-what]').forEach(b => b.onclick = () => { state.rankWhat = b.dataset.what; rankings(); });
  view.querySelectorAll('[data-ord]').forEach(b => b.onclick = () => { state.rankWorst = b.dataset.ord === 'worst'; rankings(); });
  view.querySelectorAll('[data-when]').forEach(b => b.onclick = () => { state.rankWhen = b.dataset.when; rankings(); });
  view.querySelectorAll('[data-d]').forEach(r => r.onclick = () => { state.driver = r.dataset.d; location.hash = 'driver'; });
}

// ---------- Driver ----------
function driver() {
  const d = byId[state.driver] || DATA.drivers[0];
  const seasons = {};
  for (const p of d.h) { const y = DATA.races[p[0]][0]; (seasons[y] = seasons[y] || []).push(p); }
  const rows = Object.entries(seasons).map(([y, ps]) => {
    const carsUsed = [...new Set(ps.map(p => DATA.carNames[p[3]]))].join(' / '); const avg = k => ps.reduce((a, p) => a + p[k], 0) / ps.length;
    const fin = ps.map(p => p[4]).filter(Boolean); const wins = fin.filter(x => x === 1).length;
    return `<tr><td>${y}</td><td>${esc(carsUsed)}</td><td class="n">${ps.length}</td><td class="n"><b>${elo(avg(1))}</b></td><td class="n">${elo(avg(2))}</td><td class="n">${fin.length ? Math.min(...fin) : 'none'}</td><td class="n">${wins}</td></tr>`;
  }).join('');
  view.replaceChildren(h(`<section class="panel"><h2>Driver career</h2><div class="row">${driverInput('pick', 'Driver', d.id)}</div>
    <div class="tiles"><div class="tile"><b>${elo(d.cur)}</b><span>Driver Elo after their last race (${d.last})</span></div><div class="tile"><b>${d.best3 !== null ? elo(d.best3) : 'n/a'}</b><span>${d.best3 !== null ? `Best 3 seasons (${d.best3From} to ${d.best3To})` : 'Needs 3 full seasons'}</span></div><div class="tile"><b>${d.n}</b><span>Races counted, ${d.wins} wins</span></div></div>
    <h3>${esc(d.name)}: the driver against the cars they were given</h3>${legend([['Driver Elo (skill, car removed)', css('--driver')], ['Car Elo (the car they had)', css('--car')]])}<div id="c1"></div>
    <p class="muted small">Both lines use the same scale, where 1500 is the grid average. When the orange line is high and the blue line is ordinary, the car was doing the work.</p>
    <div class="scroll"><table><thead><tr><th>Season</th><th>Car</th><th class="n">Races</th><th class="n">Driver Elo</th><th class="n">Car Elo</th><th class="n">Best finish</th><th class="n">Wins</th></tr></thead><tbody>${rows}</tbody></table></div></section>`));
  const xr = d.h.map(p => raceX(p[0]));
  lineChart(view.querySelector('#c1'), { label: `${d.name}: driver Elo and car Elo by race`, ref: 1500, yFmt: v => Math.round(v), xFmt: raceName, xTicks: yearTicks(d.first, d.last + 1),
    series: [{ name: 'Car Elo', color: css('--car'), pts: d.h.map((p, i) => [xr[i], 1500 + p[2]]) }, { name: 'Driver Elo', color: css('--driver'), pts: d.h.map((p, i) => [xr[i], 1500 + p[1]]) }] });
  wirePickers((id, f) => { state.driver = f.id; driver(); });
}

// ---------- Compare ----------
function compare() {
  const A = byId[state.a] || DATA.drivers[0], B = byId[state.b] || DATA.drivers[1];
  const val = d => state.cmpMode === 'best' ? (d.best3 !== null ? d.best3 : d.peak) : d.cur;
  const beta = DATA.fitBeta, colA = css('--driver'), colB = css('--car');
  // Cars to choose from: this season's grid, then the fastest cars ever.
  const now = []; for (const x of DATA.gridNow) if (!now.some(c => c.label === x.car)) now.push({ key: 'n|' + x.car, label: x.car, c: x.c });
  now.sort((p, q) => q.c - p.c);
  const old = DATA.cars.slice().sort((p, q) => q.avg - p.avg).slice(0, 15).map(c => ({ key: 'o|' + c.year + '|' + c.name, label: c.year + ' ' + c.name, c: c.avg }));
  const all = now.concat(old), car = k => all.find(c => c.key === k) || now[0];
  const CA = car(state.carA), CB = car(state.carB);
  const prob = (ca, cb) => ca.key === cb.key ? chance(val(A) - val(B)) : chance(beta * (val(A) - val(B)) + ca.c - cb.c);
  const p = prob(CA, CB), last = n => n.replace(/ (Jr\.|Sr\.)$/, '').split(' ').slice(-1)[0];
  const opts = sel => `<optgroup label="${DATA.meta.lastYear} cars, fastest first">${now.map(c => `<option value="${esc(c.key)}"${c.key === sel.key ? ' selected' : ''}>${esc(c.label)} (${elo(c.c)})</option>`).join('')}</optgroup><optgroup label="Fastest cars ever">${old.map(c => `<option value="${esc(c.key)}"${c.key === sel.key ? ' selected' : ''}>${esc(c.label)} (${elo(c.c)})</option>`).join('')}</optgroup>`;
  const carSvg = col => `<svg viewBox="0 0 80 26" width="72" height="24" aria-hidden="true"><path d="M2 8h7v9H2zM12 17l8-4h14l6-7h9l5 7 16 2 6 3v3H12z" fill="${col}"/><path d="M40 8h7l3 4H37z" fill="var(--panel)"/><circle cx="22" cy="20" r="5.5" fill="var(--ink)"/><circle cx="62" cy="20" r="5.5" fill="var(--ink)"/><circle cx="22" cy="20" r="2" fill="var(--muted)"/><circle cx="62" cy="20" r="2" fill="var(--muted)"/></svg>`;
  const edge = Math.abs(p - 0.5), verdict = edge < 0.03 ? 'A coin flip' : edge < 0.1 ? 'Very close' : edge < 0.2 ? 'A clear favourite' : edge < 0.35 ? 'One-sided' : 'A walkover';
  const fav = p >= 0.5 ? A : B, pf = Math.max(p, 1 - p);
  const fast = now[0], slow = now[now.length - 1];
  const sc = [['Same car (as teammates)', fast, fast], [`Your pick: ${CA.label} against ${CB.label}`, CA, CB], [`Cars swapped: ${CB.label} against ${CA.label}`, CB, CA], [`${last(A.name)} in the fastest ${DATA.meta.lastYear} car (${fast.label}), ${last(B.name)} in the slowest (${slow.label})`, fast, slow], [`${last(A.name)} in the slowest (${slow.label}), ${last(B.name)} in the fastest (${fast.label})`, slow, fast]];
  if (CA.key === CB.key) sc.splice(1, 2);
  const need = Math.round(beta * Math.abs(val(A) - val(B)));
  view.replaceChildren(h(`<section class="panel"><h2>Head-to-head race</h2>
    <div class="row">${driverInput('pa', 'Driver A', A.id)}<label>${esc(last(A.name))}'s car<select id="ca">${opts(CA)}</select></label></div>
    <div class="row">${driverInput('pb', 'Driver B', B.id)}<label>${esc(last(B.name))}'s car<select id="cb">${opts(CB)}</select></label></div>
    <div class="seg"><button data-c="best" aria-pressed="${state.cmpMode === 'best'}">Drivers at their best (3-season peak)</button><button data-c="cur" aria-pressed="${state.cmpMode === 'cur'}">Drivers at their last race</button></div>
    <div class="track" id="track" role="img" aria-label="Race track with two cars">
      <div class="lane"><span class="lname" style="color:${colA}">${esc(last(A.name))}</span><div class="racer" id="ra">${carSvg(colA)}</div></div>
      <div class="lane"><span class="lname" style="color:${colB}">${esc(last(B.name))}</span><div class="racer" id="rb">${carSvg(colB)}</div></div>
      <div class="finish"></div><div class="flash" id="flash" hidden></div>
    </div>
    <div class="row"><button class="act go" id="drive">Drive</button><button class="act" id="drive100">Run 100 races</button><span class="muted small" id="tally" aria-live="polite">No races run yet.</span></div>
    <div id="result" aria-live="polite"></div>
    <div class="vs"><div><div class="big" style="color:${colA}">${pc(p)}</div><div>${esc(A.name)}<br><span class="muted small">driver ${elo(val(A))} · ${esc(CA.label)} ${elo(CA.c)}</span></div></div><div class="muted">finishes ahead of</div><div><div class="big" style="color:${colB}">${pc(1 - p)}</div><div>${esc(B.name)}<br><span class="muted small">driver ${elo(val(B))} · ${esc(CB.label)} ${elo(CB.c)}</span></div></div></div>
    <p><b>${verdict}.</b> ${esc(fav.name)} finishes ahead in about ${Math.round(pf * 100)} of every 100 races where both cars reach the finish.${CA.key === CB.key ? ' Both are in the same car, so this is the pure driver comparison.' : ''}</p>
    <h3>Who would win in other situations?</h3>
    <div class="scroll"><table><thead><tr><th>Situation</th><th class="n">${esc(last(A.name))} ahead</th><th class="n">${esc(last(B.name))} ahead</th></tr></thead><tbody>${sc.map(s => { const q = prob(s[1], s[2]); return `<tr><td>${esc(s[0])}</td><td class="n"><b style="color:${q >= 0.5 ? colA : 'inherit'}">${pc(q)}</b></td><td class="n"><b style="color:${q < 0.5 ? colB : 'inherit'}">${pc(1 - q)}</b></td></tr>`; }).join('')}</tbody></table></div>
    <p class="note">In different cars the car matters far more than the driver. ${need > 0 ? `${esc((val(A) >= val(B) ? B : A).name)} would need a car only about ${need} car points faster to make it an even race.` : 'These two are level, so the faster car simply wins more.'} Old cars are rated against their own era's grid, so mixing eras is for fun.</p>
    <h3>Driver Elo over time</h3>${legend([[A.name, colA], [B.name, colB]])}<div id="c2"></div></section>`));
  // ----- the race -----
  const ra = view.querySelector('#ra'), rb = view.querySelector('#rb'), track = view.querySelector('#track'), flash = view.querySelector('#flash'), out = view.querySelector('#result'), tallyEl = view.querySelector('#tally');
  const T = { a: 0, b: 0 }; let running = false;
  const showTally = () => { const n = T.a + T.b; tallyEl.textContent = n ? `${n} race${n === 1 ? '' : 's'} so far: ${last(A.name)} ${T.a}, ${last(B.name)} ${T.b} (${last(A.name)} ahead in ${Math.round(100 * T.a / n)}%).` : 'No races run yet.'; };
  const place = (el, f) => { el.style.transform = `translateX(${Math.max(0, f) * (track.clientWidth - 72 - 34)}px)`; };
  function finish(aWon, gap) {
    const w = aWon ? A : B, l = aWon ? B : A, pw = aWon ? p : 1 - p;
    flash.textContent = `${last(w.name).toUpperCase()} WINS`; flash.style.background = aWon ? colA : colB; flash.hidden = false;
    const how = gap < 1 ? 'a photo finish' : gap < 5 ? 'a close fight' : gap < 15 ? 'a comfortable win' : 'a runaway win';
    out.innerHTML = `<p><b>${esc(w.name)} wins by ${gap.toFixed(1)} seconds</b>, ${how}. ${pw < 0.4 ? `That was an upset: ${esc(last(w.name))} only wins this ${pc(pw)} of the time.` : `${esc(last(w.name))} wins this match-up ${pc(pw)} of the time; ${esc(last(l.name))} ${pc(1 - pw)}.`}</p><p class="muted small">Each race is a fresh roll of the dice with those odds. The seconds on screen are for show: the ratings only say who finishes ahead, not by how much.</p>`;
    running = false; view.querySelector('#drive').textContent = 'Drive again'; showTally();
  }
  function drive() {
    if (running) return; running = true; flash.hidden = true; out.innerHTML = '';
    const aWon = Math.random() < p; if (aWon) T.a++; else T.b++;
    const gap = Math.max(0.1, -Math.log(Math.random() || 1e-9) * (1.5 + 40 * edge)), lag = Math.min(0.22, 0.012 + gap / 120);
    const ph = [Math.random() * 6.3, Math.random() * 6.3], dur = 4200, t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { place(ra, aWon ? 1 : 1 - lag); place(rb, aWon ? 1 - lag : 1); finish(aWon, gap); return; }
    const step = now => {
      if (!track.isConnected) return;
      const t = Math.min(1, (now - t0) / dur), e = t < 0.15 ? t * t / 0.3 : (t - 0.075) / 0.925;
      const wob = i => 0.045 * Math.sin(t * 9 + ph[i]) * Math.sin(Math.PI * t) * (1 - t);
      const pw = e + wob(0), pl = e * (1 - lag * t * t * t) + wob(1) + 0.03 * Math.sin(Math.PI * t) * (1 - t);
      place(ra, aWon ? pw : pl); place(rb, aWon ? pl : pw);
      if (t < 1) requestAnimationFrame(step); else finish(aWon, gap);
    };
    requestAnimationFrame(step);
  }
  view.querySelector('#drive').onclick = drive;
  view.querySelector('#drive100').onclick = () => { if (running) return; for (let i = 0; i < 100; i++) (Math.random() < p ? T.a++ : T.b++); showTally(); };
  view.querySelector('#ca').onchange = e => { state.carA = e.target.value; compare(); };
  view.querySelector('#cb').onchange = e => { state.carB = e.target.value; compare(); };
  lineChart(view.querySelector('#c2'), { label: `Driver Elo over time for ${A.name} and ${B.name}`, ref: 1500, yFmt: v => Math.round(v), xFmt: raceName, xTicks: yearTicks(Math.min(A.first, B.first), Math.max(A.last, B.last) + 1),
    series: [{ name: A.name, color: colA, pts: A.h.map(q => [raceX(q[0]), 1500 + q[1]]) }, { name: B.name, color: colB, pts: B.h.map(q => [raceX(q[0]), 1500 + q[1]]) }] });
  wirePickers((id, f) => { if (id === 'pa') state.a = f.id; else state.b = f.id; compare(); });
  view.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { state.cmpMode = b.dataset.c; compare(); });
}

// ---------- Predict ----------
function mulberry(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Runs the race many times. Each run adds luck: some shared by both cars of a team (the car suits the track or not),
// some personal to the driver. The amounts are set so teammate and cross-team chances match the Elo formula.
function simulate(entries, runs, beta = DATA.fitBeta) {
  const k = Math.LN10 / 400, R = mulberry(294), n = entries.length;
  const teamSd = Math.sqrt((1 - beta * beta) * Math.PI * Math.PI / 6);
  const teams = [...new Set(entries.map(e => e.car))], tIdx = entries.map(e => teams.indexOf(e.car));
  const base = entries.map(e => (e.c + beta * e.d) * k), res = entries.map(() => ({ win: 0, pod: 0, pts: 0, sum: 0 }));
  const perf = new Float64Array(n), tn = new Float64Array(teams.length), order = entries.map((_, i) => i);
  for (let r = 0; r < runs; r++) {
    for (let t = 0; t < teams.length; t++) tn[t] = teamSd * Math.sqrt(-2 * Math.log(R() || 1e-12)) * Math.cos(2 * Math.PI * R());
    for (let i = 0; i < n; i++) perf[i] = base[i] + tn[tIdx[i]] - beta * Math.log(-Math.log(R() || 1e-12));
    order.sort((a, b) => perf[b] - perf[a]);
    for (let p = 0; p < n; p++) { const x = res[order[p]]; x.sum += p + 1; if (p === 0) x.win++; if (p < 3) x.pod++; if (p < 10) x.pts++; }
  }
  return res.map(x => ({ win: x.win / runs, pod: x.pod / runs, pts: x.pts / runs, avg: x.sum / runs }));
}
function predict() {
  if (!state.seats) state.seats = DATA.gridNow.map(x => x.id);
  const seats = DATA.gridNow.map((g, i) => { const d = byId[state.seats[i]] || byId[g.id]; const onGrid = d.last === DATA.meta.lastYear; return { seat: i, car: g.car, c: g.c, id: d.id, name: d.name, d: level(d), past: !onGrid, moved: d.id !== g.id }; });
  const res = simulate(seats, 20000);
  const realSeats = DATA.gridNow.map(g => ({ car: g.car, c: g.c, d: g.d })), real = simulate(realSeats, 20000);
  const order = seats.map((s, i) => i).sort((a, b) => res[a].avg - res[b].avg);
  const opts = DATA.drivers.slice().sort((a, b) => a.name.localeCompare(b.name)).map(d => `<option value="${esc(d.name)}">`).join('');
  const rows = order.map((i, k) => { const s = seats[i], r = res[i]; return `<tr><td>${k + 1}</td><td>${driverInput('seat' + s.seat, '', s.id, 'Driver in the ' + s.car + ': ' + s.name)}${s.past ? ' <span class="muted small">at their best</span>' : ''}</td><td>${esc(s.car)}</td><td class="n">${elo(s.d)}</td><td class="n">${elo(s.c)}</td><td class="n"><b>${pc(r.win, r.win < 0.1 ? 1 : 0)}</b></td><td class="n">${pc(r.pod)}</td><td class="n">${pc(r.pts)}</td><td class="n">${r.avg.toFixed(1)}</td><td class="n muted">${s.moved ? 'new' : real[i].avg.toFixed(1)}</td></tr>`; }).join('');
  view.replaceChildren(h(`<section class="panel"><h2>Predict a race</h2>
    <p>This is the 2026 grid with every car at its end-of-season speed. Tap the name in any seat to search for a different driver and put them in that car. Pick a driver already on the grid and the two swap seats. Pick a past driver and they arrive at their best three-season level.</p>
    <div class="row"><button class="act" id="reset">Put everyone back</button><span class="muted small">Each table is the race run 20,000 times with luck added.</span></div>
    <div class="scroll"><table><thead><tr><th>#</th><th>Driver (tap to change)</th><th>Car</th><th class="n">Driver Elo</th><th class="n">Car Elo</th><th class="n">Win</th><th class="n">Podium</th><th class="n">Top 10</th><th class="n">Average finish</th><th class="n">Real line-up</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">"Average finish" assumes every car reaches the end. Real races also have breakdowns and crashes, which this table leaves out. "Real line-up" is the same seat's average finish with the actual 2026 driver, for comparison.</p></section>`));
  wirePickers((id, f) => { const seat = +id.slice(4);
    const other = state.seats.indexOf(f.id); if (other >= 0 && other !== seat) state.seats[other] = state.seats[seat];
    state.seats[seat] = f.id; predict(); });
  view.querySelector('#reset').onclick = () => { state.seats = null; predict(); };
}


// ---------- Benchmark ----------
const B_MODES = { before: 'Before the season (only earlier seasons known)', grid: 'Before the season + that weekend\'s starting grid', after: 'Looking back (only later seasons known)', live: 'Race by race (learning as the season unfolds)', liveGrid: 'Race by race + starting grid (the most it can know)' };
function benchmark() {
  const B = DATA.benchmark; if (!B.seasons[state.bYear]) state.bYear = B.years[B.years.length - 1];
  const S = B.seasons[state.bYear]; if (!S[state.bRace]) state.bRace = 0; if (!B_MODES[state.bMode]) state.bMode = 'before';
  const R = S[state.bRace], M = R.modes[state.bMode];
  const fmtDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const gk = /rid/.test(state.bMode) ? DATA.gridK : 0;
  const seats = R.entries.map((e, i) => ({ car: e[1], c: M.c[i] - gk * R.grid[i], d: M.d[i] })), sim = simulate(seats, 10000, DATA.params.beta); // benchmark uses the race-by-race Elo
  const order = R.entries.map((e, i) => i).sort((a, b) => sim[a].avg - sim[b].avg), predRank = []; order.forEach((i, k) => predRank[i] = k + 1);
  const rows = order.map((i, k) => { const e = R.entries[i], act = e[2] ? e[2] : (e[3] || 'Did not finish'); const miss = e[2] ? e[2] - (k + 1) : null;
    return `<tr><td class="n">${k + 1}</td><td>${esc(e[0])}</td><td>${esc(e[1])}</td><td class="n">${pc(sim[i].win, sim[i].win < 0.1 ? 1 : 0)}</td><td class="n"><b>${act}</b></td><td class="n ${miss === null ? 'muted' : Math.abs(miss) <= 2 ? 'pass' : ''}">${miss === null ? '' : miss === 0 ? 'exact' : (miss > 0 ? miss + ' lower' : -miss + ' higher')}</td></tr>`; }).join('');
  const total = k => { let a = 0, b = 0, a2 = 0, b2 = 0; for (const r of S) { a += r.modes[k].okc; b += r.modes[k].nc; a2 += r.modes[k].ok; b2 += r.modes[k].n; } return [100 * a / b, 100 * a2 / b2]; };
  const favWon = k => S.filter(r => { const m = r.modes[k]; let best = 0; const g = /rid/.test(k) ? DATA.gridK : 0, sc = i => m.c[i] + DATA.params.beta * m.d[i] - g * r.grid[i]; r.entries.forEach((e, i) => { if (sc(i) > sc(best)) best = i; }); return r.entries[best][2] === 1; }).length;
  const sumRows = Object.keys(B_MODES).map(k => { const t = total(k); return `<tr><td>${B_MODES[k]}</td><td class="n"><b>${t[0].toFixed(1)}%</b></td><td class="n">${t[1].toFixed(1)}%</td><td class="n">${favWon(k)} of ${S.length}</td></tr>`; }).join('');
  const colors = { before: css('--driver'), after: css('--car'), live: '#00a888', grid: '#d28e05', liveGrid: '#e24d8b' };
  view.replaceChildren(h(`<div style="display:flex;flex-direction:column;gap:18px"><section class="panel"><h2>Benchmark: predict a season the model never saw</h2>
    <p>${B.years.join(' and ')} are the two most average seasons of the last ten (2016 to 2025), measured on races, grid size, dominance, number of winners, retirements, rookies and driver moves. Each was hidden, then predicted three ways. Pick a season, a method and a race to see the prediction beside what really happened.</p>
    <div class="row"><label>Season<select id="bYear">${B.years.map(y => `<option${y === state.bYear ? ' selected' : ''}>${y}</option>`).join('')}</select></label>
    <label>Method<select id="bMode">${Object.entries(B_MODES).map(([k, v]) => `<option value="${k}"${k === state.bMode ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>Race (date and place)<select id="bRace">${S.map((r, i) => `<option value="${i}"${i === state.bRace ? ' selected' : ''}>${fmtDate(r.date)}: ${esc(r.gp)}</option>`).join('')}</select></label></div>
    <div class="row"><button class="act" id="bPrev">Previous race</button><button class="act" id="bNext">Next race</button></div>
    <h3>Round ${R.round}: ${esc(R.gp)} Grand Prix, ${esc(R.place)}, ${fmtDate(R.date)}</h3>
    <div class="tiles"><div class="tile"><b>${M.nc ? (100 * M.okc / M.nc).toFixed(0) + '%' : 'n/a'}</b><span>of head-to-heads called right in this race (both cars finished)</span></div><div class="tile"><b>${(100 * M.ok / M.n).toFixed(0)}%</b><span>called right counting breakdowns</span></div><div class="tile"><b>${esc(R.entries[order[0]][0])}</b><span>predicted winner. Real winner: ${esc((R.entries.find(e => e[2] === 1) || ['unknown'])[0])}</span></div></div>
    <div class="scroll"><table><thead><tr><th class="n">Predicted</th><th>Driver</th><th>Car</th><th class="n">Win chance</th><th class="n">Real finish</th><th class="n">Real result was</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small">Drivers caught in a collision, disqualified or not started are left out of the table, as they are in the ratings.</p></section>
  <section class="panel"><h2>How the ${state.bYear} season unfolded</h2>
    <p class="muted small">Running share of head-to-heads called right (both cars finished), from round 1 up to each race.</p>${legend(Object.keys(B_MODES).map(k => [B_MODES[k].split(' (')[0], colors[k]]))}<div id="c5"></div>
    <div class="scroll"><table><thead><tr><th>Whole season</th><th class="n">Both cars finish</th><th class="n">All head-to-heads</th><th class="n">Favourite won</th></tr></thead><tbody>${sumRows}</tbody></table></div>
    <p class="note">"Before the season" is the hard test: every race is predicted from ratings frozen at the end of the year before. "Looking back" does the same from the following seasons, running time in reverse. "Race by race" is how the system is really used. The two \"starting grid\" methods also know where each car qualified for that race. These two seasons and 2001 were kept out of the tuning completely, so nothing about them influenced the settings.</p></section></div>`));
  const run = k => { let a = 0, b = 0; return S.map(r => { a += r.modes[k].okc; b += r.modes[k].nc; return [r.round, b ? 100 * a / b : 50]; }); };
  lineChart(view.querySelector('#c5'), { label: 'Running accuracy over the season for three methods', height: 260, ref: 50, include: [50], yFmt: v => Math.round(v) + '%', xFmt: v => { const r = S.find(q => q.round === v); return 'Round ' + v + (r ? ': ' + r.gp : ''); }, xTicks: S.filter(r => r.round === 1 || r.round % 4 === 0).map(r => [r.round, 'R' + r.round]),
    series: Object.keys(B_MODES).map(k => ({ name: B_MODES[k].split(' (')[0], color: colors[k], pts: run(k) })) });
  const go = () => benchmark();
  view.querySelector('#bYear').onchange = e => { state.bYear = +e.target.value; state.bRace = 0; go(); };
  view.querySelector('#bMode').onchange = e => { state.bMode = e.target.value; go(); };
  view.querySelector('#bRace').onchange = e => { state.bRace = +e.target.value; go(); };
  view.querySelector('#bPrev').onclick = () => { state.bRace = Math.max(0, state.bRace - 1); go(); };
  view.querySelector('#bNext').onclick = () => { state.bRace = Math.min(S.length - 1, state.bRace + 1); go(); };
}

// ---------- Accuracy ----------
function accuracy() {
  const V = DATA.validation, F = V.compare.final, hid = V.hidden;
  const cmpRows = Object.values(V.compare).map(c => `<tr><td>${esc(c.label)}</td><td class="n"><b>${c.acc}%</b></td><td class="n">${c.accClean}%</td><td class="n">${c.teammateAcc}%</td><td class="n">${c.first5Acc}%</td><td class="n">${c.leak ? (c.leak.leakPer100 > 0 ? '+' : '') + c.leak.leakPer100 : 'n/a'}</td><td class="n">${c.trend == null ? 'n/a' : c.trend}</td></tr>`).join('');
  const feat = [['races', 'Races', 0, 1], ['grid', 'Cars per race', 1, 1], ['dominance', 'Wins by the top team', 0, 100], ['winners', 'Different winners per race', 2, 1], ['dnfRate', 'Cars that did not finish', 0, 100], ['rookieShare', 'Entries by rookies', 0, 100], ['movedShare', 'Entries by drivers in a new team', 0, 100]];
  const featRows = feat.map(f => { const fm = v => (v * f[3]).toFixed(f[2]) + (f[3] === 100 ? '%' : ''); return `<tr><td>${f[1]}</td><td class="n">${fm(V.avgFeatures.season[f[0]])}</td><td class="n">${fm(V.avgFeatures.average[f[0]])}</td></tr>`; }).join('');
  const hidRows = hid.map(x => `<tr><td>${esc(x.label)}</td><td class="n"><b>${x.acc}%</b></td><td class="n">${x.accClean}%</td><td class="n">${x.teammateAcc}%</td><td class="n">${Math.round(x.favWon * x.races / 100)} of ${x.races}</td></tr>`).join('');
  const ordRows = V.predOrder.filter(x => x.actual).slice(0, 12).map(x => `<tr><td class="n">${x.predicted}</td><td>${esc(x.name)}</td><td class="n">${x.actual}</td><td class="n">${x.points}</td></tr>`).join('');
  const expRows = V.expanding.map(x => `<tr><td>${x.start} to 2026</td><td class="n">${x.seasons}</td><td class="n">${x.meanShift}</td><td class="n">${x.maxShift}</td><td class="n">${x.rankMatch.toFixed(3)}</td><td class="n">${x.acc2026}%</td></tr>`).join('');
  const checks = V.checks.map(c => `<tr><td class="${c.pass ? 'pass' : 'fail'}">${c.pass ? 'Pass' : 'Fail'}</td><td>${esc(c.name)}</td><td class="muted small">${esc(c.detail)}</td></tr>`).join('');
  view.replaceChildren(h(`<div style="display:flex;flex-direction:column;gap:18px">
  <section class="panel"><h2>How accurate is it?</h2>
    <p>Every number here is a prediction made <b>before</b> the race, using only earlier races, then marked against what really happened. ${V.overall.pairs.toLocaleString()} head-to-heads from 1955 to 2026 were marked.</p>
    <div class="tiles"><div class="tile"><b>${F.acc}%</b><span>of all head-to-heads called right, breakdowns included (a coin flip gets 50%)</span></div><div class="tile"><b>${F.accClean}%</b><span>called right when both cars reach the finish</span></div><div class="tile"><b>${F.teammateAcc}%</b><span>of teammate duels called right, the pure driver test</span></div><div class="tile"><b>${F.first5Acc}%</b><span>called right in a driver's first 5 races beside a new teammate</span></div><div class="tile"><b>${F.favWon}%</b><span>of races won by the model's favourite; ${F.winnerTop3}% by one of its top three</span></div></div>
    <p class="muted small">A simple yardstick, "whoever scored more points last season finishes ahead", gets ${V.naiveAll}%.</p>
    <h3>Two moments to predict from, and how close the finishing places are</h3>
    <div class="scroll"><table><thead><tr><th>Races scored</th><th>Predicting</th><th class="n">Head-to-heads right (both finish)</th><th class="n">Favourite won</th><th class="n">Winner in its top 3</th><th class="n">Finishing place within 2</th><th class="n">Average miss</th></tr></thead><tbody>${[['all', 'All seasons 1955 to 2026'], ['modern', '2014 to 2026'], ['hidden', 'The 3 hidden seasons']].map(g => [['before', 'Before the weekend'], ['afterQuali', 'After qualifying']].map(m => { const x = DATA.modeStats[m[0]][g[0]]; return `<tr><td>${g[1]}</td><td>${m[1]}</td><td class="n"><b>${x.accClean}%</b></td><td class="n">${x.favWon}%</td><td class="n">${x.top3}%</td><td class="n">${x.within2}%</td><td class="n">${x.avgMiss} places</td></tr>`; }).join('')).join('')}</tbody></table></div>
    <p class="note">Why not 90 to 95%? F1 races contain real luck: safety cars, pit stops, weather, first-lap chaos. The check further down shows that when the model says 70% it happens about 70% of the time, which means what is left over is mostly luck, not a mistake the model could fix. About 80% of head-to-heads is close to the ceiling for results-only data. Even knowing the starting grid only adds about one point, because qualifying pace is already inside the ratings.</p></section>
  <section class="panel"><h2>Does splitting driver and car really help?</h2>
    <p>Four versions were built and tuned the same way. "Car leak" comes from a made-up F1 world where the true skill of every driver is known: it is how many rating points a driver wrongly gains for each 100 points of car speed. Zero is the goal. "Bad car, better driver?" is measured on the real results: it shows whether a driver's rating tends to rise in the seasons their car gets worse (0 = no link, which is the goal; -1 = always).</p>
    <div class="scroll"><table><thead><tr><th>Version</th><th class="n">All head-to-heads</th><th class="n">Both finish</th><th class="n">Teammate duels</th><th class="n">New teammate, first 5 races</th><th class="n">Car leak per 100</th><th class="n">Bad car, better driver?</th></tr></thead><tbody>${cmpRows}</tbody></table></div>
    <p class="note">The chosen system (top row) sits between two mistakes. The teammates-only version under-rated great drivers who shared a top car and let ratings rise when the car got worse (${V.compare.pure.trend} in the last column). The credit-sharing version does the opposite and hands car speed to the driver. The chosen system keeps both small: car leak ${F.leak.leakPer100 > 0 ? "+" : ""}${F.leak.leakPer100} and trend ${F.trend}. In the made-up world its driver ratings matched the true skill with a correlation of ${F.leak.skillCorr} (1 is perfect; teammates-only scored ${V.compare.pure.leak.skillCorr}). Each driver rating is still a noisy measure.</p></section>
  <section class="panel"><h2>The hidden season: ${V.hold}</h2>
    <p>${V.hold} was picked as the most average season in F1 history on seven measures, then hidden. The model never learned from it and its settings were tuned without it. It then had to predict all ${hid[0].races} races.</p>
    <div class="scroll"><table><thead><tr><th>Measure</th><th class="n">${V.hold}</th><th class="n">Average season</th></tr></thead><tbody>${featRows}</tbody></table></div>
    <div class="scroll"><table><thead><tr><th>How ${V.hold} was predicted</th><th class="n">All head-to-heads</th><th class="n">Both finish</th><th class="n">Teammate duels</th><th class="n">Favourite won</th></tr></thead><tbody>${hidRows}</tbody></table></div>
    <h3>Predicted championship order before the season, against the real one</h3>
    <div class="scroll"><table><thead><tr><th class="n">Predicted</th><th>Driver</th><th class="n">Real position</th><th class="n">Points</th></tr></thead><tbody>${ordRows}</tbody></table></div>
    <p class="muted small">Match between the predicted and real order: ${hid[0].rankCorr} (1 is a perfect match, 0 is random).</p>
    <h3>Every season hidden in turn</h3><p class="muted small">To show ${V.hold} was not a lucky pick: each season was hidden and predicted the same way. Share of head-to-heads called right when both cars finish.</p><div id="c3"></div></section>
  <section class="panel"><h2>Start with 2 seasons, then add older ones</h2>
    <p>The system was first run on 2025 and 2026 alone, then re-run with more and more history. The table shows how far the 2026 drivers' ratings sit from the full-history answer.</p>
    <div class="scroll"><table><thead><tr><th>Data used</th><th class="n">Seasons</th><th class="n">Average change in rating</th><th class="n">Biggest change</th><th class="n">Same ranking order (1 = identical)</th><th class="n">2026 head-to-heads right</th></tr></thead><tbody>${expRows}</tbody></table></div>
    <p class="note">With only two seasons the ratings are about ${V.expanding[0].meanShift} points off on average. They settle as history is added and barely move beyond about 15 seasons. Prediction accuracy for 2026 is the same from every starting point.</p></section>
  <section class="panel"><h2>When it says 70%, is it right 70% of the time?</h2>${legend([['What happened', css('--driver')], ['Perfect (dashed)', css('--muted')]])}<div id="c4"></div>
    <p class="muted small">Across all scored head-to-heads. The line hugging the dashed one means the percentages can be trusted. </p></section>
  <section class="panel"><h2>Self-checks</h2><div class="scroll"><table><tbody>${checks}</tbody></table></div>
    <p class="muted small">The two win totals that differ are 1950s races where two drivers shared one winning car. Those are left out on purpose.</p></section></div>`));
  lineChart(view.querySelector('#c3'), { label: 'Accuracy for each season when hidden', height: 240, yFmt: v => Math.round(v) + '%', xFmt: v => 'Season ' + v, xTicks: yearTicks(1956, 2026), ref: 50, include: [50], series: [{ name: 'Called right', color: css('--driver'), pts: V.everySeason.map(x => [x.year, x.accClean]) }] });
  lineChart(view.querySelector('#c4'), { label: 'Predicted chance against what happened', height: 260, diag: true, yFmt: v => Math.round(v) + '%', xFmt: v => 'Model said ' + v + '%', xTicks: [50, 60, 70, 80, 90].map(v => [v, v + '%']), series: [{ name: 'Happened', color: css('--driver'), dots: true, pts: V.calibration.map(b => [b.predicted, b.actual]) }] });
}

// ---------- How it works ----------
function how() {
  const P = DATA.params;
  const s = [['Driver step per teammate duel (K)', P.Ktm], ['Driver step per race against the other teams (K)', P.Kd], ['Car step per race (K)', P.Kc], ['Share of a driver\'s gap to the grid average kept each new season', P.rhoD], ['Share of a car\'s gap kept each new season', P.rhoC], ['How much of a teammate edge carries into fights with other cars', P.beta], ['Weight of a qualifying duel for drivers (race = 1)', P.wQ], ['Weight of qualifying for cars', P.wQc], ['Weight of a solo crash or spin', P.wInc], ['Discount for beating a much weaker teammate (0 = none)', P.gamma], ['Where a rookie starts, against the grid average', P.rookie], ['Extra step size for a brand-new driver (fades over about 30 races)', '+' + Math.round(P.bD * 100) + '%'], ['Where a new team\'s car starts', P.newCar]];
  view.replaceChildren(h(`<section class="panel"><h2>How it works</h2>
    <p><b>Two numbers.</b> Every driver has a driver Elo. Every team's car has a car Elo for that season. 1500 is average for both.</p>
    <p><b>The driver number learns mostly from teammates.</b> Two teammates have the same car, so when one beats the other the car cannot be the reason. Each race and each qualifying session is one duel. Win a duel you were expected to lose and you gain a lot; win one you were expected to win and you gain a little.</p>
    <p><b>A small part comes from the rest of the grid.</b> Teammate duels alone have a blind spot: two great drivers sharing a top car can only take points off each other, so both drift down toward average, while a good driver beside a weak teammate in a slow car keeps climbing. That made ratings go up when the car got worse. So a driver also gains a little for finishing ahead of where their car and rating said they should against other teams, and loses a little for finishing behind. This step is small (${P.Kd} against ${P.Ktm} for a teammate duel) so the car still gets nearly all the credit for car speed.</p>
    <p><b>The car number is what is left over.</b> When a team's cars beat other teams by more than its drivers' skill explains, the car Elo goes up. A new season pulls every car part of the way back toward average, because every team builds a new car.</p>
    <p><b>Newcomers start level.</b> A rookie starts at 1500, the grid average, not below it. Their rating moves ${Math.round(DATA.params.bD * 100)}% faster at first, because less is known about them, and that extra speed fades over their first 30 or so races. Nobody is marked down for having fewer races.</p>
    <p><b>Beating a weak teammate counts for less.</b> When the clear favourite beats a much weaker teammate, the gain is cut down: a 75% favourite gets half the usual gain, a 90% favourite a fifth. An upset still counts in full.</p>
    <h3>What happens when a car does not finish</h3>
    <div class="scroll"><table><thead><tr><th>What happened</th><th>Driver Elo</th><th>Car Elo</th></tr></thead><tbody>
    <tr><td>The car broke (engine, gearbox, brakes, fuel and so on)</td><td>Untouched. That race is skipped for the driver.</td><td>Loses points to the cars that finished. Reliability is part of the car.</td></tr>
    <tr><td>Two cars collided</td><td>Untouched for both drivers.</td><td>Untouched.</td></tr>
    <tr><td>The driver crashed or spun off alone</td><td>Counts as losing to the teammate, and to the other cars that went further.</td><td>Counts as finishing behind the cars that went further.</td></tr>
    <tr><td>Disqualified, ill, injured, puncture, did not start</td><td>Untouched.</td><td>Untouched.</td></tr>
    </tbody></table></div>
    <p class="note">Why collisions blame nobody: the race records say "collision" for both the driver who caused it and the driver who was hit. They do not say who was at fault. Blaming both would punish innocent drivers, so neither is blamed. If fault data is added later, the guilty driver can be made to lose points.</p>
    <p><b>Predicting.</b> Put any driver in any car, add the two numbers, and compare with the rest of the grid. A driver's edge counts in full against a teammate and at ${Math.round(P.beta * 100)}% against other cars, because between different cars the car gap matters far more.</p>
    <h3>The settings, all chosen by testing on past races</h3>
    <div class="scroll"><table><tbody>${s.map(x => `<tr><td>${x[0]}</td><td class="n"><b>${x[1]}</b></td></tr>`).join('')}</tbody></table></div>
    <h3>What it cannot do</h3>
    <p>It cannot tell apart two drivers who never had a teammate in common, directly or through a chain of teammates. It does not know who caused a collision, so a driver who crashes into others often is not punished for it. There are two sets of numbers. The career ratings on the graphs and rankings look at every race at once, before and after, so each season's rating matches what that season's teammate duels actually showed (in 388 of 390 clear-cut teammate seasons, the winner is rated higher). A driver's first two seasons may change faster, because young drivers improve quickly. The predictions use a race-by-race Elo that only knows the past, with a slow skill part and a fast form part. Two great drivers in one car are still hard to split from the car, so a dominant car with an all-time great at the wheel can rate lower than you would expect: the driver gets the credit. In the made-up test world the driver ratings matched true skill only moderately well (${DATA.validation.compare.final.leak.skillCorr} where 1 is perfect). Ratings compare a driver with their own era, so 1950s and 2020s numbers are not strictly the same scale.</p>
    <p class="muted small">Data: ${esc(DATA.meta.source)}, ${DATA.meta.races} races from ${DATA.meta.firstYear} to ${DATA.meta.lastYear}, plus ${DATA.meta.events.quali} qualifying sessions and ${DATA.meta.events.sprint} sprints. The Indianapolis 500 and shared drives are left out. Built ${DATA.meta.built}.</p></section>`));
}

// ---------- Terms ----------
const TERMS_KEY = 'f1elo-terms-v1';
const TERMS_HTML = `<p><b>This is a fun fan project.</b> Please read this before you use the site.</p>
  <ul class="terms">
  <li><b>Made with computers.</b> Every rating, ranking and prediction here was worked out by computer programs, with help from AI. Nobody checked each number by hand.</li>
  <li><b>It may be wrong.</b> We try our best to be accurate, but the data might not be perfect and the maths is only an estimate. We make no promise about how accurate any rating, result or prediction is.</li>
  <li><b>No guarantees on predictions.</b> A prediction is a guess about the odds, not a fact about what will happen. Do not use this site for betting, money decisions or anything important.</li>
  <li><b>It may be out of date.</b> Nobody has promised to update this site with the latest races or to keep it online. It can change or disappear at any time.</li>
  <li><b>Not official.</b> This site is not connected to Formula 1, the FIA, any team or any driver. Race results come from the open F1DB database.</li>
  <li><b>Use it at your own risk.</b> The site is given as it is, for entertainment only. The people who made it are not responsible for anything that happens because you used it.</li>
  </ul>`;
function termsOk() { try { return localStorage.getItem(TERMS_KEY) === 'yes'; } catch (e) { return !!window.__termsOk; } }
function gate() {
  if (termsOk()) return;
  const d = document.createElement('dialog'); d.className = 'gate'; d.setAttribute('aria-labelledby', 'gateh');
  d.innerHTML = '<h2 id="gateh">Before you start: terms of use</h2>' + TERMS_HTML + '<p class="muted small">By pressing the button you agree to these terms. You can read them again any time on the Terms tab.</p><button class="act go" id="agree">I understand and agree</button>';
  document.body.appendChild(d);
  d.addEventListener('cancel', e => e.preventDefault());
  d.querySelector('#agree').onclick = () => { window.__termsOk = true; try { localStorage.setItem(TERMS_KEY, 'yes'); } catch (e) {} d.close(); d.remove(); };
  if (d.showModal) d.showModal(); else d.setAttribute('open', '');
}
function terms() { view.replaceChildren(h('<section class="panel"><h2>Terms of use</h2>' + TERMS_HTML + '<p class="muted small">Using this site means you agree to these terms.</p></section>')); }
const routes = { rankings, driver, compare, predict, benchmark, accuracy, how, terms };
function route() {
  const name = routes[location.hash.slice(1)] ? location.hash.slice(1) : 'rankings';
  document.querySelectorAll('#nav a').forEach(a => a.getAttribute('href') === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  routes[name]();
}
fetch('data.json').then(r => r.json()).then(d => {
  DATA = d; for (const x of d.drivers) byId[x.id] = x;
  const dl = document.createElement('datalist'); dl.id = 'drivers';
  dl.innerHTML = d.drivers.slice().sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${esc(x.name)}">`).join('');
  document.body.appendChild(dl);
  const V = d.validation.compare.final;
  document.getElementById('lede').textContent = `Every race from ${d.meta.firstYear} to the ${d.meta.lastRace}. Driver skill is measured mostly against teammates, so the car is taken out. Tested on past races it calls ${V.accClean}% of head-to-heads correctly when both cars finish.`;
  addEventListener('hashchange', route); route(); gate();
}).catch(e => { document.getElementById('lede').textContent = 'The ratings could not be loaded. Reload the page to try again.'; });
