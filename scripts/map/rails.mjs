// Lays the railways of railways.ts over the ground and says where towns lie: node scripts/map/rails.mjs
// It writes data/map/rails.json and places.json, in about a minute, from .map-sources/ (see fetch.mjs) and drawing.json.
// With --draw <folder> it also draws what it wrote over the land, to look at. What it says about hooks and ends is only advice. The rules know nothing of any of this.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { decodeLine, encodeLine } from '../../data/map/lines.ts';
import { locate, mapEdges, project, UNIT } from '../../data/map/projection.ts';
import { regionFacts } from '../../data/map/regions.ts';
import { towns as battleTowns } from '../../data/map/towns.ts';
import { read, unwrap } from './grid.mjs';
import { HEIGHT, readShore, WIDTH } from './paint/shore.ts';
import { bigCities, places as regionPlaces } from './places.ts';
import { bridges, ferries, railways, trunks } from './railways.ts';
import { notThen, thenCalled } from './thenCalled.ts';

const DATA = new URL('../../data/map/', import.meta.url);
/** Junctions closer than this become one. */
const APART = 8;
/** Map units across a cell that a line is laid on. */
const CELL = 2;
const COLS = Math.ceil(WIDTH / CELL);
const ROWS = Math.ceil(HEIGHT / CELL);

const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const spotOf = ([lon, lat]) => {
  const [x, y] = project([unwrap(lon), lat]);
  return { x, y };
};
const cellOf = ({ x, y }) => Math.min(Math.max(Math.floor(y / CELL), 0), ROWS - 1) * COLS + Math.min(Math.max(Math.floor(x / CELL), 0), COLS - 1);
const middleOf = (cell) => ({ x: ((cell % COLS) + 0.5) * CELL, y: (Math.floor(cell / COLS) + 0.5) * CELL });
const long = (line) => line.reduce((sum, at, i) => sum + (i ? far(line[i - 1], at) : 0), 0);
/** Kilometers across a map unit, by its height on the map */
const kmAt = (y) => (111.2 / UNIT) * Math.cos((locate(0, y)[1] * Math.PI) / 180);
const kmOf = (line) => line.reduce((sum, at, i) => sum + (i ? far(line[i - 1], at) * kmAt((line[i - 1].y + at.y) / 2) : 0), 0);

/* ---------- The ground ---------- */

const drawing = JSON.parse(readFileSync(new URL('drawing.json', DATA), 'utf8'));
const shore = readShore(drawing);

/** Meters above the sea at the nodes of the source, which lie .05 degrees apart. `readRelief` in grid.mjs is off by half a cell. */
function readHeights() {
  const file = readFileSync('.map-sources/etopo1.nc');
  const [rows, cols] = [2801, 7201];
  const start = file.length - rows * cols * 2;
  return (lon, lat) => {
    const [x, y] = [((lon > 180 ? lon - 360 : lon) + 180) / 0.05, (lat + 60) / 0.05];
    const [c, r] = [Math.min(Math.floor(x), cols - 2), Math.min(Math.floor(y), rows - 2)];
    const at = (dc, dr) => Math.max(file.readInt16BE(start + ((r + dr) * cols + c + dc) * 2), 0);
    const [u, v] = [x - c, y - r];
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
}

const DRY = 0;
const COAST = 1;
const WET = 2;
const BRIDGE = 3;
const water = new Uint8Array(COLS * ROWS);
const heights = new Int16Array(COLS * ROWS);
const heightAt = readHeights();
for (let row = 0; row < ROWS; row++) {
  const y = (row + 0.5) * CELL;
  const stops = [...shore.crossings(y), WIDTH];
  let from = 0;
  for (const to of stops) {
    const [a, b] = [Math.max(Math.ceil(from / CELL - 0.5), 0), Math.min(Math.ceil(to / CELL - 0.5), COLS)];
    if (b > a && shore.waterAt((Math.max(from, 0) + Math.min(to, WIDTH)) / 2, y) !== 0) water.fill(WET, row * COLS + a, row * COLS + b);
    from = to;
  }
  const lat = locate(0, y)[1];
  for (let col = 0; col < COLS; col++) heights[row * COLS + col] = heightAt((col + 0.5) * CELL / UNIT + mapEdges.west, lat);
}
for (let cell = COLS; cell < water.length - COLS; cell++) {
  if (water[cell] === DRY && [cell - 1, cell + 1, cell - COLS, cell + COLS].some((other) => water[other] === WET)) water[cell] = COAST;
}

const toStretch = (at, a, b) => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.min(Math.max(((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0), 1);
  return Math.hypot(at.x - a.x - dx * t, at.y - a.y - dy * t);
};
/** How far from a bridge its line may run */
const BESIDE = 5;
const crossings = bridges.map(([from, to]) => [spotOf(from), spotOf(to)]);
const onBridge = (at) => crossings.some(([a, b]) => toStretch(at, a, b) < BESIDE);
for (const [a, b] of crossings) {
  for (let y = Math.min(a.y, b.y) - BESIDE; y <= Math.max(a.y, b.y) + BESIDE; y += CELL) {
    for (let x = Math.min(a.x, b.x) - BESIDE; x <= Math.max(a.x, b.x) + BESIDE; x += CELL) {
      const cell = cellOf({ x, y });
      if (water[cell] === WET && onBridge(middleOf(cell))) water[cell] = BRIDGE;
    }
  }
}

const isDry = (at) => shore.waterAt(at.x, at.y) === 0 || onBridge(at);
/** Where a line is in water */
const wetSpots = (line) => line.flatMap((to, i) => {
  if (!i) return [];
  const from = line[i - 1];
  const count = Math.ceil(far(from, to) * 2) || 1;
  return Array.from({ length: count + 1 }, (_, k) => ({ x: from.x + ((to.x - from.x) * k) / count, y: from.y + ((to.y - from.y) * k) / count })).filter((at) => !isDry(at));
});

/** 1 on every river that the map shows, without gaps at the corners. */
const river = new Uint8Array(COLS * ROWS);
const riverLines = drawing.rivers.map(([rank, line]) => ({ rank, line: decodeLine(line) }));
for (const { line } of riverLines) {
  line.forEach((to, i) => {
    if (!i) return;
    const from = line[i - 1];
    const steps = Math.ceil(far(from, to) / (CELL / 4)) || 1;
    for (let step = 0; step <= steps; step++) river[cellOf({ x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps })] = 1;
  });
}

/* ---------- Towns ---------- */

const people = [20_000, 50_000, 150_000, 500_000, 1_500_000];
const plain = (name) => name.normalize('NFD').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/ı/g, 'i').replace(/[đĐ]/g, 'd')
  .toLowerCase().replace(/[^a-z]/g, '');

/** The closest spot with some land around it. The drawn coast is simpler than the true one, so some harbors would lie in the sea. */
function ashore(at) {
  if (shore.distance(at.x, at.y, 3) >= 1.5) return at;
  let best = null;
  for (let away = 0.5; away <= 14; away += 0.5) {
    for (let turn = 0; turn < 24; turn++) {
      const spot = { x: at.x + Math.cos((turn * Math.PI) / 12) * away, y: at.y + Math.sin((turn * Math.PI) / 12) * away };
      const dry = Math.min(shore.distance(spot.x, spot.y, 3), 1.5);
      if (dry > (best?.dry ?? 0.3) + 0.2) best = { ...spot, dry };
    }
    if (best && best.dry >= 1.5) break;
  }
  return best && { x: best.x, y: best.y };
}

const cityIds = Object.keys(regionFacts);
const cities = cityIds.map((id) => ({ id, name: typeof regionPlaces[id][0] === 'string' ? regionPlaces[id][0] : null, at: spotOf(regionFacts[id].city) }));
/** Some names in `notThen` count only in one state, as "manaus Natal": the towns that have that name elsewhere are old. */
const isLater = (names, at) => names.some((name) => name in notThen) || cities.toSorted((a, b) => far(a.at, at) - far(b.at, at)).slice(0, 3)
  .some(({ id }) => names.some((name) => `${id} ${name}` in notThen && name !== 'Macau'));
/** Villages that got the people of a large town with the same name in the source, by where they are. */
const mixedUp = [[46.76, 23.49], [-92.63, 15.33], [-65.58, -13.76], [-110.13, 29.02]].map(spotOf);
const known = read('ne_10m_populated_places_simple.json').features.map(({ geometry, properties: { name, nameascii, pop_max } }) => {
  const at = spotOf(geometry.coordinates);
  return { name, names: [name, nameascii, thenCalled[name], thenCalled[nameascii]].filter(Boolean).map(plain), people: pop_max, at, city: null, later: isLater([name, nameascii], at) || mixedUp.some((spot) => far(spot, at) < 2) };
}).filter(({ at }) => at.y > 0 && at.y < HEIGHT);
// The game puts the city of a state where regions.ts says. The town in that spot is that city.
for (const city of cities) {
  const close = known.filter(({ at }) => far(at, city.at) < 4).sort((a, b) => b.people - a.people);
  const town = close.find(({ names }) => city.name && names.includes(plain(city.name))) ?? close[0];
  if (town) Object.assign(town, { at: city.at, city: city.id, later: false });
}
// Cities that the source does not have. How many live there, roughly
const more = { viipuri: 75_000, sudetenland: 50_000, dobruja: 25_000, kavala: 25_000, foochow: 4_000_000, hollandia: 300_000 };
for (const [id, many] of Object.entries(more)) {
  const city = cities.find((other) => other.id === id);
  if (!known.some((town) => town.city === id)) known.push({ name: id, names: [id], people: many, at: city.at, city: id, later: false });
}

/** All towns of the map, larger ones first, each on dry land. */
const towns = known.filter((town) => !town.later && (town.people >= people[0] || town.city)).map((town) => {
  const size = Math.max(people.findLastIndex((least) => town.people >= least), 0);
  return { ...town, at: ashore(town.at), size: town.city ? (bigCities.includes(town.city) ? 5 : size) : Math.min(size, 3) };
}).filter(({ at }) => at !== null).sort((a, b) => b.size - a.size || b.people - a.people);
// Towns that people look for on a map of this war count even if they are small.
for (const [id, at] of Object.entries(battleTowns)) {
  const spot = ashore(spotOf(at));
  if (spot && !['scapaflow', 'pearlharbor', 'khalkhingol', 'birhakeim', 'elagheila', 'kokoda', 'corregidor', 'portarthur'].includes(id) && !towns.some((town) => far(town.at, spot) < 4)) {
    towns.push({ name: id, names: [], people: 0, at: spot, city: null, later: false, size: 0 });
  }
}

/** Towns by squares, to find those close to a spot. */
const NEAR = 16;
const townsNear = (() => {
  const squares = new Map();
  const key = (x, y) => Math.floor(y / NEAR) * 4096 + Math.floor(x / NEAR);
  return {
    add: (town) => squares.set(key(town.at.x, town.at.y), [...(squares.get(key(town.at.x, town.at.y)) ?? []), town]),
    around: ({ x, y }) => [-NEAR, 0, NEAR].flatMap((dx) => [-NEAR, 0, NEAR].flatMap((dy) => squares.get(key(x + dx, y + dy)) ?? [])),
  };
})();
towns.forEach(townsNear.add);
const townAt = (at, most) => townsNear.around(at).filter((town) => far(town.at, at) <= most).sort((a, b) => far(a.at, at) - far(b.at, at))[0];

/* ---------- Stations ---------- */

const problems = [];
const byName = Map.groupBy(known.flatMap((town) => [...new Set(town.names)].map((name) => ({ name, town }))), ({ name }) => name);
/** Those with a place of their own, by area. */
const own = {};
for (const [area, text] of Object.entries(railways)) {
  own[area] = new Map();
  for (const [, name, lon, lat] of text.matchAll(/(?:^| - |\n)([^@\n]+?)@(-?[\d.]+),(-?[\d.]+)/g)) {
    const key = plain(name.split(' - ').at(-1));
    own[area].set(key, [...(own[area].get(key) ?? []), { name: name.split(' - ').at(-1), at: spotOf([Number(lon), Number(lat)]) }]);
  }
}
const stations = new Map();
/** One station for each town, so that lines meet there. */
function stationAt(name, raw) {
  const dry = ashore(raw);
  if (!dry) return problems.push(`in the water: ${name}`), null;
  const town = townAt(dry, 3.5);
  const at = town?.at ?? [...stations.values()].find((station) => far(station.at, dry) < 1.5)?.at ?? dry;
  const key = `${at.x},${at.y}`;
  if (!stations.has(key)) stations.set(key, { name, at, town: town ?? null });
  return stations.get(key);
}
function choicesOf(area, word) {
  const [name, place] = word.split('@');
  if (place) return [stationAt(name, spotOf(place.split(',').map(Number)))].filter(Boolean);
  const key = plain(name);
  const spots = [...(own[area].get(key) ?? []), ...(byName.get(key) ?? []).map(({ town }) => ({ name, at: town.at }))];
  if (spots.length === 0) spots.push(...Object.values(own).flatMap((names) => names.get(key) ?? []));
  if (spots.length === 0) problems.push(`unknown: ${name} (${area})`);
  return spots.map((spot) => stationAt(name, spot.at)).filter(Boolean);
}
/** Of towns with the same name, those that make the whole line shortest. */
function rowOf(area, text) {
  const choices = text.split(' - ').map((word) => choicesOf(area, word.trim())).filter((list) => list.length > 0);
  let ways = choices[0].map((station) => ({ long: 0, row: [station] }));
  for (const list of choices.slice(1)) {
    ways = list.map((station) => ways.map((way) => ({ long: way.long + far(way.row.at(-1).at, station.at), row: [...way.row, station] })).sort((a, b) => a.long - b.long)[0]);
  }
  return ways.sort((a, b) => a.long - b.long)[0].row;
}
const legs = [];
const legKeys = new Set();
const rows = Object.entries(railways).flatMap(([area, text]) => text.trim().split('\n').map((line) => ({ area, line, row: rowOf(area, line) })));
for (const { area, line, row } of rows) {
  row.forEach((to, i) => {
    const from = row[i - 1];
    if (!from || from === to) return;
    const key = [`${from.at.x},${from.at.y}`, `${to.at.x},${to.at.y}`].sort().join(' ');
    if (legKeys.has(key)) return;
    legKeys.add(key);
    legs.push({ area, line, from, to });
  });
}

/* ---------- Laying the track ---------- */

const cost = new Float32Array(COLS * ROWS).fill(Infinity);
const before = new Int32Array(COLS * ROWS);
const track = new Uint8Array(COLS * ROWS);
/** Cells beside a track. A line shares the track or keeps away from it, or two would run side by side. */
const beside = new Uint8Array(COLS * ROWS);
const inTown = new Uint8Array(COLS * ROWS);
for (const { at } of [...towns, ...stations.values()]) {
  const cell = cellOf(at);
  for (const other of [cell, cell - 1, cell + 1, cell - COLS, cell + COLS]) if (other >= 0 && other < inTown.length) inTown[other] = 1;
}
const kmByRow = Float64Array.from({ length: ROWS }, (_, row) => kmAt((row + 0.5) * CELL));
const moves = [];
for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) === 1 || Math.abs(dy) === 1) moves.push([dx, dy, Math.hypot(dx, dy) * CELL]);
/** The cells that a move of a knight passes between */
const between = ([dx, dy]) => (Math.abs(dx) === 2 ? [dx / 2, dx / 2 + dy * COLS] : Math.abs(dy) === 2 ? [(dy / 2) * COLS, (dy / 2) * COLS + dx] : dx && dy ? [dx, dy * COLS] : []);
const steps = moves.map((move) => ({ by: move[0] + move[1] * COLS, dx: move[0], long: move[2], over: between(move) }));
const LEAST = 0.65;

const heapKeys = [];
const heapCells = [];
function push(key, cell) {
  let i = heapKeys.length;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heapKeys[up] <= key) break;
    [heapKeys[i], heapCells[i]] = [heapKeys[up], heapCells[up]];
    i = up;
  }
  [heapKeys[i], heapCells[i]] = [key, cell];
}
function pop() {
  const cell = heapCells[0];
  const [key, last] = [heapKeys.pop(), heapCells.pop()];
  const size = heapKeys.length;
  if (size > 0) {
    let i = 0;
    for (;;) {
      let next = 2 * i + 1;
      if (next >= size) break;
      if (next + 1 < size && heapKeys[next + 1] < heapKeys[next]) next++;
      if (heapKeys[next] >= key) break;
      [heapKeys[i], heapCells[i]] = [heapKeys[next], heapCells[next]];
      i = next;
    }
    [heapKeys[i], heapCells[i]] = [key, last];
  }
  return cell;
}

/** The closest cell to a station that a line may lie on. */
function dryCell(at) {
  const cell = cellOf(at);
  for (let away = 0; away < 4; away++) {
    let best = -1;
    for (let dy = -away; dy <= away; dy++) {
      for (let dx = -away; dx <= away; dx++) {
        const other = cell + dy * COLS + dx;
        if (water[other] < WET && (best < 0 || far(middleOf(other), at) < far(middleOf(best), at))) best = other;
      }
    }
    if (best >= 0) return best;
  }
  return cell;
}

/** The way that is cheapest to build: around mountains, over few rivers, along tracks and through towns that are there. */
function lay(from, to) {
  const [start, end] = [dryCell(from.at), dryCell(to.at)];
  const goal = middleOf(end);
  const guess = (cell) => Math.hypot(((cell % COLS) + 0.5) * CELL - goal.x, (Math.floor(cell / COLS) + 0.5) * CELL - goal.y) * LEAST;
  const touched = [start];
  cost[start] = 0;
  heapKeys.length = heapCells.length = 0;
  push(guess(start), start);
  let found = false;
  const done = new Set();
  while (heapKeys.length > 0) {
    const cell = pop();
    if (cell === end) {
      found = true;
      break;
    }
    if (done.has(cell)) continue;
    done.add(cell);
    if (done.size > 3_000_000) break;
    const km = kmByRow[Math.floor(cell / COLS)];
    const col = cell % COLS;
    for (const step of steps) {
      const next = cell + step.by;
      if (next < 0 || next >= cost.length || col + step.dx < 0 || col + step.dx >= COLS || water[next] === WET) continue;
      if (step.over.some((by) => water[cell + by] === WET)) continue;
      const grade = Math.abs(heights[next] - heights[cell]) / (step.long * km);
      let price = 1 + Math.min((grade / 12) ** 2 * 0.5, 4) + Math.max(heights[next] - 1000, 0) / 2500;
      if (water[next] === COAST) price *= 1.5;
      if (water[next] === BRIDGE) price *= 1.5;
      if (track[next] && track[cell]) price = Math.max(price * 0.72, LEAST);
      else if (beside[next] && !inTown[next]) price *= 1.4;
      else if (inTown[next]) price = Math.max(price * 0.7, LEAST);
      let whole = cost[cell] + price * step.long;
      if (!river[cell] && (river[next] || step.over.some((by) => river[cell + by]))) whole += 5;
      else if (river[next]) whole += step.long * 0.7;
      if (whole >= cost[next] - 1e-4) continue;
      if (cost[next] === Infinity) touched.push(next);
      cost[next] = whole;
      before[next] = cell;
      push(whole + guess(next), next);
    }
  }
  const way = [];
  if (found) {
    for (let cell = end; cell !== start; cell = before[cell]) way.push(cell);
    way.push(start);
  }
  for (const cell of touched) cost[cell] = Infinity;
  return way.reverse();
}

/** Which cells are joined by track */
const joined = new Map();
const join = (a, b) => {
  joined.set(a, (joined.get(a) ?? new Set()).add(b));
  joined.set(b, (joined.get(b) ?? new Set()).add(a));
};
const stationIn = new Map([...stations.values()].map((station) => [dryCell(station.at), station]));
for (const leg of legs) {
  const way = lay(leg.from, leg.to);
  if (way.length === 0) {
    problems.push(`no way: ${leg.from.name} - ${leg.to.name} (${leg.area})`);
    continue;
  }
  leg.km = kmOf(way.map(middleOf));
  const straight = kmOf([leg.from.at, leg.to.at]);
  if (leg.km > straight * 1.7 + 25) problems.push(`a long way around: ${leg.from.name} - ${leg.to.name}, ${Math.round(leg.km)} km instead of ${Math.round(straight)}`);
  if (straight > 700) problems.push(`far: ${leg.from.name} - ${leg.to.name}, ${Math.round(straight)} km (${leg.area})`);
  way.forEach((cell, i) => {
    track[cell] = 1;
    if (i) join(way[i - 1], cell);
  });
  for (const cell of way) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) beside[cell + dy * COLS + dx] = 1;
}

/* ---------- From cells to lines ---------- */

/** Where a line may become another one: at cities of states, and at the stations that ferries and trunk lines go by. */
const named = new Set([...ferries.flat(), ...trunks.flatMap((row) => row.split(' - '))].map(plain));
const isKept = (station) => Boolean(station?.town?.city || (station && named.has(plain(station.name))));

/** Junctions, ends and what lies between them. A node is at a town if it has one. */
let nextNode = 0;
const nodes = new Map();
let edges = [];
{
  const nodeAt = new Map();
  const nodeOf = (cell) => {
    if (!nodeAt.has(cell)) {
      const station = stationIn.get(cell) ?? null;
      const town = station ? station.town : townAt(middleOf(cell), 3) ?? null;
      const id = nextNode++;
      nodeAt.set(cell, id);
      nodes.set(id, { id, at: town?.at ?? station?.at ?? middleOf(cell), town, station });
    }
    return nodeAt.get(cell);
  };
  const isNode = (cell) => joined.get(cell).size !== 2 || isKept(stationIn.get(cell));
  const seen = new Set();
  const key = (a, b) => (a < b ? a * COLS * ROWS + b : b * COLS * ROWS + a);
  for (const [cell, others] of joined) {
    if (!isNode(cell)) continue;
    for (const first of others) {
      if (seen.has(key(cell, first))) continue;
      seen.add(key(cell, first));
      const line = [cell, first];
      while (!isNode(line.at(-1))) {
        const next = [...joined.get(line.at(-1))].find((other) => other !== line.at(-2));
        seen.add(key(line.at(-1), next));
        line.push(next);
      }
      edges.push({ from: nodeOf(cell), to: nodeOf(line.at(-1)), line: line.map((at) => ({ ...middleOf(at), pin: stationIn.get(at)?.at ?? null })) });
    }
  }
}
for (const edge of edges) {
  [edge.line[0], edge.line[edge.line.length - 1]] = [nodes.get(edge.from).at, nodes.get(edge.to).at];
}
const edgesOf = (id) => edges.filter(({ from, to }) => from === id || to === id);

/** The far one of two lines between the same places, if they run side by side. */
function dropTwins() {
  const pairs = Map.groupBy(edges, ({ from, to }) => `${Math.min(from, to)} ${Math.max(from, to)}`);
  const gone = new Set();
  for (const twins of pairs.values()) {
    twins.sort((a, b) => long(a.line) - long(b.line));
    twins.forEach((twin, i) => {
      const other = twins.slice(0, i).find((one) => !gone.has(one) && twin.line.every((at) => one.line.some((_, k) => k && toStretch(at, one.line[k - 1], one.line[k]) < APART * 1.25)));
      if (other) gone.add(twin);
    });
  }
  edges = edges.filter((edge) => !gone.has(edge) && !(edge.from === edge.to && long(edge.line) < APART * 6));
}

/** Two lines that meet where nothing else does are one, except where ranks can change. */
function dissolve() {
  const at = Map.groupBy(edges.flatMap((edge) => [[edge.from, edge], [edge.to, edge]]), ([id]) => id);
  for (const [id, ends] of at) {
    const [a, b] = ends.map(([, edge]) => edge);
    if (ends.length !== 2 || a === b || nodes.get(id).town?.city || isKept(nodes.get(id).station) || a.gone || b.gone) continue;
    const one = a.to === id ? a : { from: a.to, to: a.from, line: a.line.toReversed() };
    const other = b.from === id ? b : { from: b.to, to: b.from, line: b.line.toReversed() };
    const { at: spot, town, station } = nodes.get(id);
    edges.push({ from: one.from, to: other.to, line: [...one.line.slice(0, -1), { ...spot, pin: town || station ? spot : null }, ...other.line.slice(1)] });
    a.gone = b.gone = true;
    // The others at these ends see the new line in the next round.
    edges = edges.filter((edge) => !edge.gone);
    nodes.delete(id);
    return true;
  }
  return false;
}

/** What of two nodes that become one stays: the city, else the larger town, else a station, else the spot between them. */
const weight = (node) => (node.town?.city ? 1e9 : 0) + (node.town ? 1e6 + node.town.people : 0) + (node.station ? 1 : 0);
function mergeClose() {
  /** Pairs with water between them, which stay two harbors */
  const apart = new Set();
  for (;;) {
    const squares = Map.groupBy(nodes.values(), ({ at }) => Math.floor(at.y / APART) * 4096 + Math.floor(at.x / APART));
    let pair = null;
    for (const node of nodes.values()) {
      const [col, row] = [Math.floor(node.at.x / APART), Math.floor(node.at.y / APART)];
      for (let r = row - 1; r <= row + 1; r++) {
        for (let c = col - 1; c <= col + 1; c++) {
          for (const other of squares.get(r * 4096 + c) ?? []) {
            if (other.id > node.id && !apart.has(`${node.id} ${other.id}`) && far(node.at, other.at) < Math.min(pair?.apart ?? Infinity, APART)) pair = { apart: far(node.at, other.at), node, other };
          }
        }
      }
    }
    if (!pair) return;
    const [one, other] = [pair.node.town?.city, pair.other.town?.city];
    if ((one && other && one !== other) || wetSpots([pair.node.at, pair.other.at]).length > 1) {
      apart.add(`${pair.node.id} ${pair.other.id}`);
      continue;
    }
    const [stays, goes] = weight(pair.node) >= weight(pair.other) ? [pair.node, pair.other] : [pair.other, pair.node];
    if (weight(stays) === 0) {
      const mid = { x: (stays.at.x + goes.at.x) / 2, y: (stays.at.y + goes.at.y) / 2 };
      if (shore.distance(mid.x, mid.y, 2) > 1) stays.at = mid;
    }
    for (const edge of edges) {
      if (edge.from !== goes.id && edge.to !== goes.id && edge.from !== stays.id && edge.to !== stays.id) continue;
      if (edge.from === goes.id) edge.from = stays.id;
      if (edge.to === goes.id) edge.to = stays.id;
      if (edge.from === stays.id) edge.line = [stays.at, ...edge.line.slice(1)];
      if (edge.to === stays.id) edge.line = [...edge.line.slice(0, -1), stays.at];
    }
    // What is left of the way between the two
    edges = edges.filter((edge) => edge.from !== edge.to || long(edge.line) > APART * 6);
    nodes.delete(goes.id);
  }
}
for (let round = 0, count = -1; round < 6 && count !== edges.length; round++) {
  count = edges.length;
  mergeClose();
  dropTwins();
  while (dissolve());
}
for (const id of [...nodes.keys()]) if (edgesOf(id).length === 0) nodes.delete(id);

/* ---------- Smooth lines ---------- */

/** Leaves out points that hardly change a line. */
function simplify(line, most) {
  if (line.length < 3) return line;
  let [worst, at] = [0, 0];
  for (let i = 1; i < line.length - 1; i++) {
    const away = toStretch(line[i], line[0], line.at(-1));
    if (away > worst) [worst, at] = [away, i];
  }
  return worst <= most ? [line[0], line.at(-1)] : [...simplify(line.slice(0, at + 1), most).slice(0, -1), ...simplify(line.slice(at), most)];
}
const halves = ({ x, y }) => ({ x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2 });

function smooth(edge) {
  const ends = [edge.line[0], edge.line.at(-1)];
  // Close to its ends a line goes there straight, or it would still show the junctions that became one.
  let line = edge.line.filter((at, i) => i === 0 || i === edge.line.length - 1 || ends.every((end) => far(end, at) > APART * 0.6));
  // It goes through the towns beside it.
  const pins = new Map();
  line.forEach((at, i) => {
    if (!i || i === line.length - 1) return;
    const town = townAt(at, 3.5);
    const pin = town?.at ?? at.pin;
    if (!pin || ends.some((end) => far(end, pin) < 5)) return;
    const key = `${pin.x},${pin.y}`;
    if (!pins.has(key) || far(line[pins.get(key)], pin) > far(at, pin)) pins.set(key, i);
  });
  const fixed = new Set([0, line.length - 1, ...pins.values()]);
  const spots = new Map([...pins].map(([key, i]) => [i, key.split(',').map(Number)]));
  line = line.map((at, i) => (spots.has(i) ? { x: spots.get(i)[0], y: spots.get(i)[1] } : { x: at.x, y: at.y }));
  let soft = line;
  for (let round = 0; round < ROUNDS; round++) {
    soft = soft.map((at, i) => {
      if (i === 0 || i === soft.length - 1) return at;
      // A town only holds its line loosely in the last rounds, so that it does not bend like an elbow there.
      const hold = fixed.has(i) ? (round < ROUNDS - 2 ? 1 : 0.8) : 0.4;
      const [a, b] = [soft[i - 1], soft[i + 1]];
      return { x: at.x * hold + ((a.x + b.x) / 2) * (1 - hold), y: at.y * hold + ((a.y + b.y) / 2) * (1 - hold) };
    });
  }
  const short = tidy(simplify(soft, 0.45));
  if (wetSpots(short).length === 0) return short;
  const dry = around(tidy(simplify(soft, 0.2)));
  if (dry) return dry;
  problems.push(`in the water: ${nameOf(edge.from)} - ${nameOf(edge.to)}, ${[...new Set(wetSpots(short).map((at) => locate(at.x, at.y).map((degrees) => degrees.toFixed(2)).join()))].slice(0, 4).join(' ')}`);
  return short;
}
const ROUNDS = 10;
const tidy = (line) => line.map(halves).filter((at, i, all) => !i || far(at, all[i - 1]) > 0);
/** Goes around the corners of bays that a line would cut: finds its way in steps of half a unit between the dry spots next to them. */
function around(line) {
  let now = line;
  for (let round = 0; round < 40; round++) {
    const at = now.findIndex((to, i) => i && wetSpots([now[i - 1], to]).length > 0);
    if (at < 0) return now;
    // From the last dry point before the water to the first one after it that is a little away from the coast
    let [from, to] = [at - 1, at];
    const isFar = (i) => shore.distance(now[i].x, now[i].y, 2) > 0.8 || onBridge(now[i]);
    while (from > 0 && !isFar(from)) from--;
    while (to < now.length - 1 && !isFar(to)) to++;
    const way = detour(now[from], now[to]);
    if (!way) return null;
    now = [...now.slice(0, from), ...way, ...now.slice(to + 1)];
  }
  return null;
}
function detour(a, b) {
  const FINE = 0.5;
  const room = 14;
  const [left, top] = [Math.min(a.x, b.x) - room, Math.min(a.y, b.y) - room];
  const [cols, rows] = [Math.round((Math.abs(a.x - b.x) + 2 * room) / FINE) + 1, Math.round((Math.abs(a.y - b.y) + 2 * room) / FINE) + 1];
  const spot = (i) => ({ x: left + (i % cols) * FINE, y: top + Math.floor(i / cols) * FINE });
  const cellOfSpot = (at) => Math.round((at.y - top) / FINE) * cols + Math.round((at.x - left) / FINE);
  const [start, end] = [cellOfSpot(a), cellOfSpot(b)];
  const price = new Map();
  const priceOf = (i) => {
    if (!price.has(i)) {
      const at = spot(i);
      const dry = i === start || i === end || onBridge(at) ? 1 : shore.distance(at.x, at.y, 1.5);
      price.set(i, dry <= 0.15 ? Infinity : 1 + (1.5 - dry) * 1.5);
    }
    return price.get(i);
  };
  const [best, back] = [new Map([[start, 0]]), new Map()];
  heapKeys.length = heapCells.length = 0;
  push(0, start);
  const done = new Set();
  while (heapKeys.length > 0) {
    const cell = pop();
    if (cell === end) break;
    if (done.has(cell)) continue;
    done.add(cell);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const [col, row] = [(cell % cols) + dx, Math.floor(cell / cols) + dy];
        const next = row * cols + col;
        if (next === cell || col < 0 || row < 0 || col >= cols || row >= rows || priceOf(next) === Infinity) continue;
        const whole = best.get(cell) + Math.hypot(dx, dy) * priceOf(next);
        if (whole >= (best.get(next) ?? Infinity)) continue;
        best.set(next, whole);
        back.set(next, cell);
        push(whole, next);
      }
    }
  }
  if (!back.has(end)) return null;
  const way = [b];
  for (let cell = back.get(end); cell !== start; cell = back.get(cell)) way.push(spot(cell));
  way.push(a);
  way.reverse();
  for (const most of [0.7, 0.4, 0.2, 0]) {
    const short = tidy(simplify(way, most));
    if (wetSpots(short).length === 0) return short;
  }
  return null;
}
const nameOf = (id) => {
  const { town, station, at } = nodes.get(id);
  return town?.name ?? station?.name ?? locate(at.x, at.y).map((degrees) => degrees.toFixed(2)).join();
};
for (const edge of edges) edge.smooth = smooth(edge);

/* ---------- Which lines are the main ones ---------- */

const ways = new Map([...nodes.keys()].map((id) => [id, []]));
const link = (from, to, km, edge) => {
  ways.get(from).push({ to, km, edge });
  ways.get(to).push({ to: from, km, edge });
};
for (const edge of edges) link(edge.from, edge.to, (edge.km = kmOf(edge.smooth)), edge);
/** The nodes that a station may have become. There can be several, as names are not unique. */
const nodesOf = (name) => {
  const spots = Object.values(own).flatMap((names) => names.get(plain(name)) ?? []).concat((byName.get(plain(name)) ?? []).map(({ town }) => town));
  return [...new Set(spots.map((spot) => [...nodes.values()].filter((node) => far(spot.at, node.at) < APART * 1.2).sort((a, b) => far(a.at, spot.at) - far(b.at, spot.at))[0]))].filter(Boolean);
};
const closest = (from, to) => nodesOf(from).flatMap((a) => nodesOf(to).map((b) => ({ a, b, away: far(a.at, b.at) }))).sort((one, other) => one.away - other.away)[0];
for (const [from, to] of ferries) {
  const pair = closest(from, to);
  if (!pair) problems.push(`no harbor: ${from} - ${to}`);
  else link(pair.a.id, pair.b.id, kmOf([pair.a.at, pair.b.at]) * 1.5, null);
}
function shortest(start) {
  const [km, from] = [new Map([[start, 0]]), new Map()];
  const open = [start];
  const done = new Set();
  while (open.length > 0) {
    let least = 0;
    for (let i = 1; i < open.length; i++) if (km.get(open[i]) < km.get(open[least])) least = i;
    const [id] = open.splice(least, 1);
    if (done.has(id)) continue;
    done.add(id);
    for (const way of ways.get(id)) {
      const whole = km.get(id) + way.km;
      if (whole >= (km.get(way.to) ?? Infinity)) continue;
      km.set(way.to, whole);
      from.set(way.to, { id, edge: way.edge });
      open.push(way.to);
    }
  }
  return { km, from };
}
const mainNodes = [...nodes.values()].filter((node) => node.town?.city);
for (const { id } of mainNodes) {
  const { from } = shortest(id);
  for (const { id: other } of mainNodes) for (let at = other; from.has(at) && at !== id; at = from.get(at).id) if (from.get(at).edge) from.get(at).edge.uses = (from.get(at).edge.uses ?? 0) + 1;
}

/**
 * A main line is on the shortest way between two cities of states, and not only for a few neighbors: with 280 cities, more than half
 * of all lines are the shortest way for somebody, and then the main ones would say nothing. In a small net fewer are enough.
 */
const OFTEN = 150;
for (const edge of edges) {
  if (!edge.uses) continue;
  const reached = shortest(edge.from).km;
  edge.isMain = edge.uses >= Math.min(OFTEN, mainNodes.filter(({ id }) => reached.has(id)).length / 2);
}

for (const names of trunks.map((row) => row.split(' - '))) {
  names.forEach((name, i) => {
    if (!i) return;
    const pair = closest(names[i - 1], name);
    if (pair && pair.a === pair.b) return;
    const { from } = pair ? shortest(pair.a.id) : { from: new Map() };
    if (!pair || !from.has(pair.b.id)) return problems.push(`no trunk: ${names[i - 1]} - ${name}`);
    for (let at = pair.b.id; at !== pair.a.id; at = from.get(at).id) if (from.get(at).edge) from.get(at).edge.isMain = true;
  });
}

/* ---------- How towns lie ---------- */

/** All lines of rails and rivers by squares, for the turn of a town. */
const stretches = new Map();
const addStretches = (line, kind) => line.forEach((to, i) => {
  if (!i) return;
  const from = line[i - 1];
  const keys = new Set();
  for (let t = 0; t <= 1; t += Math.min(1, 8 / (far(from, to) || 1))) keys.add(Math.floor((from.y + (to.y - from.y) * t) / NEAR) * 4096 + Math.floor((from.x + (to.x - from.x) * t) / NEAR));
  for (const key of keys) stretches.set(key, [...(stretches.get(key) ?? []), { from, to, kind }]);
});
for (const { smooth: line, isMain } of edges) addStretches(line, isMain ? 'main' : 'rail');
for (const { line } of riverLines) addStretches(line, 'river');
function turnOf(at) {
  const [col, row] = [Math.floor(at.x / NEAR), Math.floor(at.y / NEAR)];
  const close = new Set([-1, 0, 1].flatMap((dr) => [-1, 0, 1].flatMap((dc) => stretches.get((row + dr) * 4096 + col + dc) ?? [])));
  for (const [kind, most] of [['main', 2], ['rail', 2], ['river', 5], ['rail', 6], ['main', 6]]) {
    // Directions without a front and a back: twice the angle, and half of it again in the end.
    let [x, y] = [0, 0];
    for (const stretch of close) {
      if (stretch.kind !== kind) continue;
      const away = toStretch(at, stretch.from, stretch.to);
      if (away > most) continue;
      const angle = 2 * Math.atan2(stretch.to.y - stretch.from.y, stretch.to.x - stretch.from.x);
      const count = Math.min(far(stretch.from, stretch.to), 10);
      x += Math.cos(angle) * count;
      y += Math.sin(angle) * count;
    }
    if (Math.hypot(x, y) > 0.5) return (Math.round((Math.atan2(y, x) * 90) / Math.PI) + 180) % 180;
  }
  // By nothing at all: any turn will do, as long as it is always the same.
  return Math.round(Math.abs(Math.sin(at.x * 12.9898 + at.y * 78.233)) * 43758.5453) % 180;
}

// Where a line ends in a place too small for the list, there is a small town, or it would end in the open.
for (const node of nodes.values()) {
  if (node.town || edgesOf(node.id).length > 1) continue;
  const town = { name: nameOf(node.id), names: [], people: 0, at: node.at, city: null, later: false, size: 0 };
  towns.push(town);
  townsNear.add(town);
}

const lines = edges.map((edge) => [edge.isMain ? 1 : 2, encodeLine(edge.smooth.map(({ x, y }) => [x, y]))]).sort((a, b) => a[0] - b[0]);
const tenth = (value) => Math.round(value * 10) / 10;
const list = towns.map(({ at, size }) => [tenth(at.x), tenth(at.y), size, turnOf(at)]);
const text = (name, entries) => `{"${name}":[\n${entries.map((entry) => JSON.stringify(entry)).join(',\n')}\n]}\n`;
const files = { 'rails.json': text('lines', lines), 'places.json': text('places', list) };
for (const [file, content] of Object.entries(files)) {
  writeFileSync(new URL(file, DATA), content);
  console.log(`${file}: ${Math.round(content.length / 1024)} KB, ${Math.round(brotliCompressSync(content).length / 1024)} KB packed`);
}
const whole = (rank) => Math.round(edges.filter((edge) => !rank || (edge.isMain ? 1 : 2) === rank).reduce((sum, { km }) => sum + km, 0));
console.log(`${edges.length} lines with ${whole()} km, ${whole(1)} km of them main ones; ${edges.reduce((sum, edge) => sum + edge.smooth.length, 0)} points; ${towns.length} towns`);
console.log(`${mainNodes.length} of ${cities.length} cities of states have a railway. Without: ${cityIds.filter((id) => !mainNodes.some((node) => node.town.city === id)).join(', ')}`);
// Stations that no line reaches in the end
for (const { name, at } of new Set(legs.flatMap(({ from, to }) => [from, to]))) {
  if (!edges.some(({ smooth: line }) => line.some((to, i) => i && toStretch(at, line[i - 1], to) < APART * 1.1))) problems.push(`left out: ${name}, ${locate(at.x, at.y).map((degrees) => degrees.toFixed(2)).join()}`);
}
// Lines that end just before another one: often that one misses the station where they met.
for (const node of nodes.values()) {
  const mine = edgesOf(node.id);
  if (mine.length !== 1) continue;
  const past = edges.filter((edge) => edge !== mine[0] && edge.smooth.some((to, i) => i && toStretch(node.at, edge.smooth[i - 1], to) < 22));
  const joins = past.find((edge) => ![edge.from, edge.to].includes(mine[0].from === node.id ? mine[0].to : mine[0].from));
  if (joins) problems.push(`ends just before a line: ${nameOf(node.id)}, ${locate(node.at.x, node.at.y).map((degrees) => degrees.toFixed(2)).join()}, before ${nameOf(joins.from)} - ${nameOf(joins.to)}`);
}
// Hooks: where a line goes far around something. Often a bridge is missing in railways.ts.
for (const edge of edges) {
  let [worst, at] = [2.2, null];
  edge.smooth.forEach((from, i) => {
    let whole = 0;
    for (let k = i + 1; k < edge.smooth.length && whole < 120; k++) {
      whole += far(edge.smooth[k - 1], edge.smooth[k]);
      if (whole > 14 && whole / (far(from, edge.smooth[k]) + 1) > worst) [worst, at] = [whole / (far(from, edge.smooth[k]) + 1), from];
    }
  });
  if (at) problems.push(`a hook: ${nameOf(edge.from)} - ${nameOf(edge.to)}, at ${locate(at.x, at.y).map((degrees) => degrees.toFixed(2)).join()}, ${worst.toFixed(1)}`);
}
if (problems.length > 0) console.log([...new Set(problems)].join('\n'));

/* ---------- To look at ---------- */

const drawAt = process.argv.indexOf('--draw');
if (drawAt > 0) {
  const { default: sharp } = await import('sharp');
  const folder = process.argv[drawAt + 1];
  mkdirSync(folder, { recursive: true });
  const areas = {
    europe: [-11, 32, 34, 60, 2400], central: [5, 46, 27, 55.5, 2400], west: [-11, 42, 10, 59, 2000], ussr: [19, 41, 62, 66, 2400], front: [22, 46, 46, 61, 2400], siberia: [55, 38, 142, 62, 2600],
    china: [100, 20, 136, 51, 2000], japan: [125, 30, 146, 46, 1800], india: [60, 4, 110, 38, 2000], america: [-128, 15, -52, 56, 2400], south: [-83, -45, -33, 12, 1600], africa: [-19, -36, 60, 38, 1800], oceania: [94, -48, 180, 22, 2000],
  };
  // --area west,south,east,north,width draws that instead.
  const area = process.argv.indexOf('--area');
  if (area > 0) for (const name of Object.keys(areas)) delete areas[name];
  if (area > 0) process.argv[area + 1].split(';').forEach((text, i) => { areas[`area-${i}`] = text.split(',').map(Number); });
  for (const [name, [west, south, east, north, width]] of Object.entries(areas)) {
    const [a, b] = [spotOf([west, north]), spotOf([east, south])];
    const scale = width / (b.x - a.x);
    const height = Math.round((b.y - a.y) * scale);
    const ground = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = cellOf({ x: a.x + (x + 0.5) / scale, y: a.y + (y + 0.5) / scale });
        const color = water[cell] >= WET ? [150, 180, 200] : river[cell] && scale > 0.8 ? [170, 195, 212] : [0, 1, 2].map((k) => Math.max(238 - k * 8 - heights[cell] / 18, 110));
        for (let k = 0; k < 3; k++) ground[(y * width + x) * 3 + k] = color[k];
      }
    }
    const path = (line) => `<polyline points="${line.map(({ x, y }) => `${((x - a.x) * scale).toFixed(1)},${((y - a.y) * scale).toFixed(1)}`).join(' ')}"/>`;
    const shown = towns.filter(({ at, size }) => at.x > a.x && at.x < b.x && at.y > a.y && at.y < b.y && size >= (scale > 1.4 ? 0 : 1));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="Arial" font-size="13">
      <g fill="none" stroke="#7a3b2a" stroke-width="1.1">${edges.filter(({ isMain }) => !isMain).map((edge) => path(edge.smooth)).join('')}</g>
      <g fill="none" stroke="#111" stroke-width="2">${edges.filter(({ isMain }) => isMain).map((edge) => path(edge.smooth)).join('')}</g>
      ${shown.map(({ at, size, city }) => `<circle cx="${(at.x - a.x) * scale}" cy="${(at.y - a.y) * scale}" r="${1.5 + size}" fill="${city ? '#c30' : '#06c'}"/>`).join('')}
      ${shown.filter(({ city, size }) => city || size >= (scale > 1.4 ? 2 : 3)).map(({ at, name: called }) => `<text x="${(at.x - a.x) * scale + 6}" y="${(at.y - a.y) * scale - 5}">${called.replace(/&/g, '&amp;')}</text>`).join('')}</svg>`;
    await sharp(ground, { raw: { width, height, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).png().toFile(`${folder}/${name}.png`);
  }
}
