// Reads the F1DB CSV files and turns them into a clean list of "events"
// (qualifying sessions, sprints and races) that the Elo engine can replay in order.
'use strict';
const fs = require('fs');
const path = require('path');

const RAW = path.join(__dirname, '..', 'data', 'raw');

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const head = rows.shift();
  return rows.filter(r => r.length === head.length).map(r => {
    const o = {};
    for (let i = 0; i < head.length; i++) o[head[i]] = r[i];
    return o;
  });
}
const read = name => parseCsv(fs.readFileSync(path.join(RAW, name), 'utf8'));

// Why a driver stopped. "incident" = the driver went off or hit something.
// "neutral" = not a racing result at all. Anything else = the car broke.
// Collisions are NOT here: the data does not say who hit whom, so nobody is blamed for one.
const INCIDENT = new Set(['Accident', 'Spun off', 'Spun Off', 'Spin',
  'Accident damage', 'Fatal accident', 'Stalled', 'Accident on formation lap']);
const NEUTRAL = new Set(['Collision', 'Collision damage', 'Fatal collision', 'Withdrew', 'Physical', 'Injury', 'Unwell', 'Illness', 'Unfit', 'Retirement',
  'Driving too slowly', 'Safety concerns', 'Tyre dispute', 'Money dispute', 'Puncture', 'Tyre',
  'Puncture damage', 'Tyre shortage', 'Wrong tyres', 'Car seized by police', 'Reserve driver',
  'Practice only', 'Camera car', 'Injury in practice', 'Accident in practice', 'Accident in qualifying',
  'Accident in warm-up', 'Fatal accident in practice', 'Fatal accident in qualifying',
  'Fatal accident in support race', 'Car damaged in practice', 'Car damaged in qualifying',
  'Car not ready', 'Car unraceworthy', 'Pit fire', 'Fuel rig', 'Pit stop issue']);

function classify(r) {
  const t = r.positionText;
  if (r.sharedCar === 'true') return null;
  if (/^\d+$/.test(t)) return 'fin';
  if (t === 'NC') return 'mech';
  if (t !== 'DNF') return null; // DSQ, DNS, DNQ, DNPQ, DNP, EX: not a racing result
  const why = r.reasonRetired || '';
  if (INCIDENT.has(why)) return 'inc';
  if (NEUTRAL.has(why) || /^Car raced by/.test(why) || /^Illegal/.test(why)) return null;
  return 'mech';
}

function load() {
  const races = read('f1db-races.csv');
  const drivers = read('f1db-drivers.csv');
  const constructors = read('f1db-constructors.csv');
  const entrants = read('f1db-entrants.csv');
  const chrono = read('f1db-constructors-chronology.csv');
  const entDrivers = read('f1db-seasons-entrants-drivers.csv');
  const gps = read('f1db-grands-prix.csv');

  const driverName = {}, driverInfo = {};
  for (const d of drivers) { driverName[d.id] = d.name; driverInfo[d.id] = { nat: d.nationalityCountryId, born: d.dateOfBirth, abbr: d.abbreviation }; }
  const consName = {}; for (const c of constructors) consName[c.id] = c.name;
  const entName = {}; for (const e of entrants) entName[e.id] = e.name;
  const gpName = {}; for (const g of gps) gpName[g.id] = g.name;

  // Team lineage: the same factory under different names shares one line.
  const groups = {};
  for (const c of chrono) (groups[c.parentConstructorId] = groups[c.parentConstructorId] || []).push(c);
  const lineRows = [];
  for (const g of Object.values(groups)) {
    g.sort((a, b) => a.positionDisplayOrder - b.positionDisplayOrder);
    const key = g[g.length - 1].constructorId + '@' + g[0].yearFrom; // newest name + founding year
    for (const m of g) lineRows.push({ id: m.constructorId, from: +m.yearFrom, to: m.yearTo ? +m.yearTo : 9999, key, len: g.length });
  }
  const lineageCache = {};
  function lineage(cid, year) {
    const k = cid + year;
    if (lineageCache[k]) return lineageCache[k];
    let best = null;
    for (const r of lineRows) if (r.id === cid && year >= r.from && year <= r.to && (!best || r.len > best.len)) best = r;
    return (lineageCache[k] = best ? best.key : cid);
  }

  // Which entrant ran this driver + constructor at this round (tells works cars from privateers).
  const entMap = {};
  for (const e of entDrivers) {
    if (e.testDriver === 'true') continue;
    for (const rd of (e.rounds || '').split(';')) if (rd) entMap[`${e.year}|${rd}|${e.driverId}|${e.constructorId}`] = e.entrantId;
  }

  const placeOf = {}; for (const c of read('f1db-circuits.csv')) placeOf[c.id] = c.name + ' (' + c.placeName + ')';
  const raceById = {};
  for (const r of races) raceById[r.id] = r;
  const skip = id => raceById[id].grandPrixId === 'indianapolis' && +raceById[id].year <= 1960;

  function build(file, type, classifyFn) {
    const byRace = {};
    for (const r of read(file)) {
      if (skip(r.raceId)) continue;
      const cls = classifyFn(r);
      if (!cls) continue;
      (byRace[r.raceId] = byRace[r.raceId] || []).push({ r, cls });
    }
    const out = [];
    for (const [raceId, list] of Object.entries(byRace)) {
      const race = raceById[raceId], year = +race.year;
      list.sort((a, b) => a.r.positionDisplayOrder - b.r.positionDisplayOrder);
      const seen = new Set(), entries = [];
      for (const { r, cls } of list) {
        if (seen.has(r.driverId)) continue; // a driver who appears twice keeps the better result only
        seen.add(r.driverId);
        const lin = lineage(r.constructorId, year);
        const ent = entMap[`${year}|${race.round}|${r.driverId}|${r.constructorId}`] || 'unknown';
        entries.push({
          d: r.driverId, cons: r.constructorId, lin, ent, car: lin + '|' + ent, cls, ord: entries.length,
          pos: /^\d+$/.test(r.positionText) ? +r.positionText : null, txt: r.positionText,
          grid: r.gridPositionNumber ? +r.gridPositionNumber : null,
        });
        if (type === 'Q') {
          const e = entries[entries.length - 1];
          e.t = r.timeMillis ? +r.timeMillis : 0;
          e.q = [r.q1Millis ? +r.q1Millis : 0, r.q2Millis ? +r.q2Millis : 0, r.q3Millis ? +r.q3Millis : 0];
        }
      }
      if (entries.length >= 2) out.push({ raceId: +raceId, year, round: +race.round, date: race.date, type, gp: gpName[race.grandPrixId] || race.grandPrixId, place: placeOf[race.circuitId] || '', entries });
    }
    return out;
  }

  const quali = build('f1db-races-qualifying-results.csv', 'Q', r => (/^\d+$/.test(r.positionText) ? 'fin' : null));
  const sprint = build('f1db-races-sprint-race-results.csv', 'S', classify);
  const race = build('f1db-races-race-results.csv', 'R', classify);
  const order = { Q: 0, S: 1, R: 2 };
  const events = [...quali, ...sprint, ...race].sort((a, b) => a.year - b.year || a.round - b.round || order[a.type] - order[b.type]);
  return { events, driverName, driverInfo, consName, entName };
}

module.exports = { load };
