// Divides the land into regions. Each grows from its city until it meets the next one. Borders of countries are walls,
// and rivers and ridges take time to cross, so that is where regions tend to meet.
import { CELLS, COLS, HIGH, ROWS, WIDE, areaOf, cellAt, placeOf } from './grid.mjs';
import { cityOf } from './ground.mjs';
import { places } from './places.ts';

/** Kilometers of detour that a river is worth, by its strength, and a climb of a hundred meters. */
export const RIVER = [0, 0, 0, 20, 45, 80, 120, 170, 200, 200, 200];
export const CLIMB = 9;
/** How much slower than over fields it is through the grounds in ground.mjs. */
export const SLOW = [1, 1, 1.15, 1.25, 1.5, 1.1, 1.7];
/** Water is slower than land. How many cells from land a region still reaches. */
const SWIM = 2.5;
const REACH = 12;
/** Pieces of a country without a city, in km²: up to here they go to a neighbor. */
const SCRAP = 13000;

/** The dozen cells a region starts from: on a straight line from its city to a spot further inside. */
function seeds(id, land, keys) {
  const [, lon, lat] = places[id];
  const city = cityOf(places[id]);
  const inner = nearest(cellAt([lon, lat]), (cell) => land[cell] === 1);
  const key = keys[inner];
  const start = nearest(cellAt(city), (cell) => land[cell] === 1 && keys[cell] === key);
  const [a, b] = [placeOf(start), placeOf(inner)];
  const found = new Set([start]);
  for (let step = 0; step <= 40; step++) {
    const cell = cellAt([a[0] + ((b[0] - a[0]) * step) / 40, a[1] + ((b[1] - a[1]) * step) / 40]);
    if (land[cell] === 1 && keys[cell] === key) found.add(cell);
  }
  return { id, key, city, start, cells: [...found] };
}

/** The closest cell that is good. */
export function nearest(cell, good) {
  for (let far = 0; far < 40; far++) {
    let best = null;
    for (let dy = -far; dy <= far; dy++) {
      for (let dx = -far; dx <= far; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== far) continue;
        const other = cell + dy * COLS + dx;
        if (good(other) && (!best || dx * dx + dy * dy < best.off)) best = { other, off: dx * dx + dy * dy };
      }
    }
    if (best) return best.other;
  }
  throw new Error(`Nothing near ${placeOf(cell)}`);
}

/** Slower here and faster there, for no reason, so that borders over open fields are not drawn with a ruler. */
export function rough(cell) {
  const [x, y] = [(cell % COLS) / 9, Math.floor(cell / COLS) / 7];
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const at = (dx, dy) => {
    const wave = Math.sin((col + dx) * 127.1 + (row + dy) * 311.7) * 43758.5453;
    return wave - Math.floor(wave);
  };
  const [u, v] = [x - col, y - row];
  return 0.65 + 0.9 * ((at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v);
}

/** Each cell's four sides and four corners, around the back of the map. */
export const around = (cell, visit) => {
  const col = cell % COLS;
  const [west, east] = [col === 0 ? COLS - 1 : -1, col === COLS - 1 ? 1 - COLS : 1];
  visit(cell + west, 0);
  visit(cell + east, 0);
  if (cell >= COLS) for (const [step, side] of [[-COLS, 1], [-COLS + west, 2], [-COLS + east, 2]]) visit(cell + step, side);
  if (cell < CELLS - COLS) for (const [step, side] of [[COLS, 1], [COLS + west, 2], [COLS + east, 2]]) visit(cell + step, side);
};

export function growRegions({ land, rivers, heights, ground, days, names }) {
  // One number for whose land a cell was on all of the days
  const keyNumbers = new Map([['', 0]]);
  const keyNames = [[]];
  const keys = new Uint16Array(CELLS);
  for (let cell = 0; cell < CELLS; cell++) {
    if (land[cell] !== 1) continue;
    const key = days.map((grid) => grid[cell]).join();
    if (!keyNumbers.has(key)) {
      keyNumbers.set(key, keyNames.length);
      keyNames.push(days.map((grid) => names[grid[cell]]));
    }
    keys[cell] = keyNumbers.get(key);
  }

  const regions = Object.keys(places).map((id) => seeds(id, land, keys));
  /** Region by number, from 1. */
  const label = new Int16Array(CELLS);
  const cost = new Float64Array(CELLS).fill(Infinity);
  const shore = distanceFromLand(land);

  const spread = (starts, locked) => {
    const buckets = [];
    const push = (cell, at, number) => {
      if (at >= cost[cell]) return;
      cost[cell] = at;
      label[cell] = number;
      (buckets[Math.floor(at / 4)] ??= []).push(cell, at);
    };
    for (const [cell, at, number] of starts) push(cell, at, number);
    for (let i = 0; i < buckets.length; i++) {
      const bucket = buckets[i];
      if (!bucket) continue;
      for (let n = 0; n < bucket.length; n += 2) {
        const cell = bucket[n];
        const at = bucket[n + 1];
        if (at > cost[cell]) continue;
        const number = label[cell];
        const wide = WIDE[Math.floor(cell / COLS)];
        around(cell, (other, side) => {
          if (shore[other] > REACH || (locked && land[other] === 1 && keys[other] !== regions[number - 1].key)) return;
          const km = side === 0 ? wide : side === 1 ? HIGH : Math.hypot(wide, HIGH);
          let step = km * (land[other] === 1 ? SLOW[ground[other]] * rough(other) : SWIM);
          if (rivers[other] && !rivers[cell]) step += RIVER[rivers[other]];
          if (land[other] === 1) step += (Math.abs(heights[other] - heights[cell]) / 100) * CLIMB;
          push(other, at + step, number);
        });
      }
      buckets[i] = null;
    }
  };
  spread(regions.flatMap(({ cells }, i) => cells.map((cell) => [cell, 0, i + 1])), true);

  /* What is left: islands out of reach, and pieces of land whose owners no region had in just this order. */
  const scraps = [];
  const outside = [];
  const done = new Uint8Array(CELLS);
  for (let cell = 0; cell < CELLS; cell++) {
    if (land[cell] !== 1 || label[cell] || done[cell]) continue;
    const piece = [cell];
    done[cell] = 1;
    let area = 0;
    const touched = new Map();
    for (const one of piece) {
      area += areaOf(one);
      around(one, (other, side) => {
        if (side === 2) return;
        if (label[other] && land[other] === 1) touched.set(label[other], (touched.get(label[other]) ?? 0) + 1);
        if (land[other] === 1 && !label[other] && !done[other] && keys[other] === keys[cell]) {
          done[other] = 1;
          piece.push(other);
        }
      });
    }
    const own = keyNames[keys[cell]];
    const alike = (number) => keyNames[regions[number - 1].key].filter((name, day) => name === own[day]).length;
    const best = [...touched].sort(([a, longA], [b, longB]) => alike(b) - alike(a) || longB - longA)[0];
    const at = placeOf(cell);
    const near = regions.map(({ start, key }, i) => ({ number: i + 1, same: alike(i + 1), far: kilometers(at, placeOf(start)) }))
      .filter(({ same, far }) => same === days.length && far < 3000).sort((a, b) => a.far - b.far)[0];
    // A part of a country that others cut off still belongs to the region that had the same fate.
    if (near && area > 1500 && near.far < 500 && alike(best?.[0] ?? near.number) < days.length) {
      scraps.push({ to: regions[near.number - 1].id, own, area, piece, number: near.number, island: true });
      continue;
    }
    if (best && (area < SCRAP || alike(best[0]) >= 3)) {
      scraps.push({ to: regions[best[0] - 1].id, own, area, piece, number: best[0] });
      continue;
    }
    // An island: the closest region of the same country, if there is one not too far away
    if (near && (area < 100_000 || near.far < 500)) scraps.push({ to: regions[near.number - 1].id, own, area, piece, number: near.number, island: true });
    else outside.push({ own, area, piece });
  }
  for (const { piece, number } of scraps) for (const cell of piece) label[cell] = number;

  /* Land of countries that are not in the game gets numbers below zero. */
  const others = [];
  for (const { own, piece } of outside) {
    // Nobody had drawn a border through the Empty Quarter.
    const name = own.find(Boolean) ?? 'oman';
    if (!others.includes(name)) others.push(name);
    for (const cell of piece) label[cell] = -1 - others.indexOf(name);
  }
  // Twice, for pieces that only then touch the mainland of the other region
  for (let round = 0; round < 2; round++) tidy(label, land, regions);
  reachOut(label, land);
  return { label, regions: regions.map(({ key, ...region }) => ({ ...region, owners: keyNames[key] })), others, scraps, outside };
}

/** The biggest piece that can change hands, in km². */
const PATCH = 60_000;

/** Pieces that a region took across the water, on land where another one of the same country is, go to that one. */
function tidy(label, land, regions) {
  const roots = new Set(regions.map(({ start }) => start));
  const done = new Uint8Array(CELLS);
  for (let cell = 0; cell < CELLS; cell++) {
    if (label[cell] <= 0 || land[cell] !== 1 || done[cell]) continue;
    const piece = [cell];
    done[cell] = 1;
    let [area, home] = [0, false];
    const touched = new Map();
    for (const one of piece) {
      area += areaOf(one);
      home ||= roots.has(one);
      around(one, (other, side) => {
        if (side === 2 || land[other] !== 1) return;
        if (label[other] !== label[cell]) {
          if (label[other] > 0 && regions[label[other] - 1].key === regions[label[cell] - 1].key) touched.set(label[other], (touched.get(label[other]) ?? 0) + 1);
        } else if (!done[other]) {
          done[other] = 1;
          piece.push(other);
        }
      });
    }
    if (home || area > PATCH || touched.size === 0) continue;
    const [to] = [...touched].sort((a, b) => b[1] - a[1])[0];
    for (const one of piece) label[one] = to;
  }
}

/** The sea along every coast belongs to the closest land, so that no color ends short of the drawn coast. */
function reachOut(label, land) {
  let edge = [];
  for (let cell = 0; cell < CELLS; cell++) {
    if (land[cell] === 1) edge.push(cell);
    else label[cell] = 0;
  }
  for (let round = 0; round < REACH; round++) {
    const next = [];
    for (const cell of edge) {
      around(cell, (other, side) => {
        if (side === 2 || label[other] !== 0) return;
        label[other] = label[cell];
        next.push(other);
      });
    }
    edge = next;
  }
}

/** In cells, up to a little more than the reach. */
function distanceFromLand(land) {
  const far = new Uint8Array(CELLS).fill(99);
  let edge = [];
  for (let cell = 0; cell < CELLS; cell++) {
    if (land[cell] !== 1) continue;
    far[cell] = 0;
    edge.push(cell);
  }
  for (let round = 1; round <= REACH + 1; round++) {
    const next = [];
    for (const cell of edge) {
      around(cell, (other, side) => {
        if (side === 2 || far[other] !== 99) return;
        far[other] = round;
        next.push(other);
      });
    }
    edge = next;
  }
  return far;
}

export function kilometers([lonA, latA], [lonB, latB]) {
  const rad = Math.PI / 180;
  const h = Math.sin(((latB - latA) * rad) / 2) ** 2 + Math.cos(latA * rad) * Math.cos(latB * rad) * Math.sin(((lonB - lonA) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export { ROWS };
