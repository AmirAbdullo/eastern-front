// Real ground for battles: for each province and each way that an attack can come, the land around its town or its middle in hexes.
import { battleTerrain, COLUMNS, LINES, wayOf } from '../../data/map/battleground.ts';
import { COLS, HIGH, SIZE, cellAt, unwrap } from './grid.mjs';

const [SEA, PLAINS, FOREST, HILLS, CITY, RIVER] = battleTerrain.keys();
/** Kilometers from one hex to the next, if there is enough land for it. On a small island they are closer together. */
const ACROSS = [5, 2.5, 1.2, 0.6];
/** Farther apart than usual, to get a river onto the map that is farther from the town. */
const WIDER = [7, 10];
const DOWN = Math.sqrt(3) / 2;
/** Where the city is when the attack comes from the left, which is what the fight is about. */
const FRONT = [13, 6];
/** Shares of a map that are woods and hills: enough for cover, and not so much that there is nowhere to go. */
const [LEAST, MOST] = [0.1, 0.44];
/** The cover that a province is known for, and the share of the land that has it at least, whatever the town itself stands on. */
const KNOWN_FOR = { forest: FOREST, marsh: FOREST, hills: HILLS, mountains: HILLS };
const KNOWN_SHARE = 0.25;
const MOST_RIVER = 0.15;
/** Hexes of water in front of the town that make an attack one over a river or a landing. */
const ENOUGH_WATER = 7;

const indexOf = (col, row) => row * COLUMNS + col;
const all = Array.from({ length: COLUMNS * LINES }, (_, i) => [i % COLUMNS, Math.floor(i / COLUMNS)]);
const around = (col, row) => [[-1, 0], [1, 0], ...(row & 1 ? [[0, -1], [1, -1], [0, 1], [1, 1]] : [[-1, -1], [0, -1], [-1, 1], [0, 1]])]
  .map(([x, y]) => [col + x, row + y]).filter(([x, y]) => x >= 0 && x < COLUMNS && y >= 0 && y < LINES);
const noise = (a, b) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** The squares of a degree that each river goes through, to find the ones nearby. */
function sortRivers(lines) {
  const squares = new Map();
  for (const river of lines) {
    if (river.rank > 7) continue;
    for (const key of new Set(river.line.map(([lon, lat]) => `${Math.floor(unwrap(lon))} ${Math.floor(lat)}`))) {
      if (!squares.has(key)) squares.set(key, []);
      squares.get(key).push(river);
    }
  }
  return ([lon, lat]) => {
    const near = new Set();
    for (let x = -4; x <= 4; x++) for (let y = -2; y <= 2; y++) for (const river of squares.get(`${Math.floor(unwrap(lon)) + x} ${Math.floor(lat) + y}`) ?? []) near.add(river);
    return [...near].sort((a, b) => a.rank - b.rank);
  };
}

/** The land around a spot. `column`, `line`: where on the map this spot is. */
function survey({ ground }, near, { city, isBig, hasTown, terrain }, isSide, across, column, line, coastOnly = false) {
  const wide = 111.2 * Math.cos((city[1] * Math.PI) / 180);
  // On its side, north is on the left and east is up.
  const toMap = ([lon, lat]) => {
    const [east, south] = [(unwrap(lon) - unwrap(city[0])) * wide, (city[1] - lat) * 111.2];
    return isSide ? [south, -east] : [east, south];
  };
  const toPlace = ([x, y]) => {
    const [east, south] = isSide ? [-y, x] : [x, y];
    return [city[0] + east / wide, city[1] - south / 111.2];
  };
  const shiftOf = (row) => (row & 1) / 2;
  const origin = [(column + shiftOf(line)) * across, line * DOWN * across];
  const middleOf = (col, row) => [(col + shiftOf(row)) * across - origin[0], row * DOWN * across - origin[1]];
  const hexOf = ([x, y]) => {
    let best = null;
    const from = Math.floor((y + origin[1]) / DOWN / across);
    for (const row of [from, from + 1]) {
      const col = Math.round((x + origin[0]) / across - shiftOf(row));
      const [mx, my] = middleOf(col, row);
      const far = Math.hypot(mx - x, my - y);
      if (!best || far < best.far) best = { col, row, far };
    }
    return [best.col, best.row];
  };

  const map = new Uint8Array(COLUMNS * LINES);
  const [woods, slopes] = [new Float64Array(map.length), new Float64Array(map.length)];
  for (const [col, row] of all) {
    const [x, y] = middleOf(col, row);
    let dry = 0;
    for (let i = 0; i < 9; i++) {
      const [lon, lat] = toPlace([x + ((i % 3) - 1) * across * 0.3, y + (Math.floor(i / 3) - 1) * across * 0.3]);
      const is = ground[cellAt([lon >= 190 ? lon - 360 : lon, lat])];
      if (is) dry++;
      if (is === 2 || is === 6) woods[indexOf(col, row)]++;
      if (is === 3 || is === 4) slopes[indexOf(col, row)] += is === 4 ? 1.3 : 1;
    }
    map[indexOf(col, row)] = dry >= 4 ? PLAINS : SEA;
  }
  if (coastOnly) return map;
  // The roughest hexes and those next to them, but always some and never too many
  const land = all.filter(([col, row]) => map[indexOf(col, row)] === PLAINS);
  const roughness = ([col, row]) => {
    const at = indexOf(col, row);
    const beside = around(col, row).reduce((sum, [x, y]) => sum + woods[indexOf(x, y)] + slopes[indexOf(x, y)], 0) / 6;
    const patch = noise(Math.floor(col / 2) + city[0], Math.floor(row / 2) + city[1]);
    return Math.max(woods[at], slopes[at]) + beside * 0.4 + patch * 3 + noise(col + city[1], row + city[0]) * 0.8;
  };
  const rough = land.map((hex) => ({ hex, at: indexOf(...hex), is: roughness(hex) })).sort((a, b) => b.is - a.is);
  const main = KNOWN_FOR[terrain];
  rough.forEach(({ at }, i) => {
    if (main && i < land.length * KNOWN_SHARE) {
      map[at] = main;
      return;
    }
    const covered = Math.max(woods[at], slopes[at]) >= 4;
    if (i < land.length * LEAST || (covered && i < land.length * MOST)) {
      map[at] = slopes[at] > woods[at] || (slopes[at] === woods[at] && noise(at, city[0]) > 0.65) ? HILLS : FOREST;
    }
  });
  let wet = 0;
  for (const { line: points, rank } of near) {
    if (rank > 4 && wet > 12) continue;
    const course = [];
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(unwrap(points[i][0]) - unwrap(points[i - 1][0])) > 180) continue;
      const [a, b] = [toMap(points[i - 1]), toMap(points[i])];
      if (Math.min(Math.hypot(...a), Math.hypot(...b)) > across * 26) continue;
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (across / 6)) || 1;
      for (let step = 0; step <= steps; step++) {
        const hex = hexOf([a[0] + ((b[0] - a[0]) * step) / steps, a[1] + ((b[1] - a[1]) * step) / steps]);
        const last = course.at(-1);
        if (!last || last[0] !== hex[0] || last[1] !== hex[1]) course.push(hex);
      }
    }
    // One hex wide: without the ones that only cut a corner
    const isNext = (a, b) => Math.abs(a[1] - b[1]) < 2 && Math.hypot(a[0] + shiftOf(a[1]) - b[0] - shiftOf(b[1]), (a[1] - b[1]) * DOWN) < 1.05;
    for (let i = 1; i < course.length - 1;) isNext(course[i - 1], course[i + 1]) ? course.splice(i, 1) : i++;
    for (const [col, row] of course) {
      if (col < 0 || col >= COLUMNS || row < 0 || row >= LINES) continue;
      const at = indexOf(col, row);
      if (map[at] === SEA || map[at] === RIVER || wet > land.length * MOST_RIVER) continue;
      map[at] = RIVER;
      wet++;
    }
  }
  if (hasTown && column >= 0 && column < COLUMNS && line >= 0 && line < LINES && map[indexOf(column, line)] !== SEA) {
    map[indexOf(column, line)] = CITY;
    if (isBig) around(column, line).forEach(([x, y], i) => { if (i % 6 !== 4 && map[indexOf(x, y)] !== SEA && map[indexOf(x, y)] !== RIVER) map[indexOf(x, y)] = CITY; });
  }
  return map;
}

/** Whether both armies find a place on a map and a way to each other, on the largest map and on the smallest. Fills up what is cut off. */
function isFit(map, isLeft) {
  const side = (col) => (isLeft ? col : COLUMNS - 1 - col);
  const flags = [[1, 6], FRONT, [COLUMNS - 2, 6]].map(([col, row]) => [side(col), row]);
  for (const [small, top] of [[0, 0], [6, 2]]) {
    const isIn = ([col, row]) => side(col) >= small && row >= top && row < LINES - top;
    const flagsHere = small ? [[side(small + 1), 6], flags[1], flags[2]] : flags;
    const share = (from, to) => {
      const zone = all.filter((hex) => isIn(hex) && side(hex[0]) >= from && side(hex[0]) <= to);
      return zone.filter(([col, row]) => map[indexOf(col, row)] !== SEA).length / zone.length;
    };
    if (share(small, small + 4) < 0.62 || share(small + Math.ceil((COLUMNS - small) / 2), COLUMNS) < 0.62) return false;
    const reached = new Set([indexOf(...flagsHere[0])]);
    for (const at of reached) {
      for (const [x, y] of around(at % COLUMNS, Math.floor(at / COLUMNS))) if (isIn([x, y]) && map[indexOf(x, y)] !== SEA) reached.add(indexOf(x, y));
    }
    if (!flagsHere.every((flag) => reached.has(indexOf(...flag)))) return false;
    const cutOff = all.filter((hex) => isIn(hex) && map[indexOf(...hex)] !== SEA && !reached.has(indexOf(...hex)));
    if (cutOff.length > 14) return false;
    for (const hex of cutOff) map[indexOf(...hex)] = SEA;
  }
  return true;
}

/** How many hexes of water are between where the attackers start and where the town usually is. */
const waterAhead = (map, isLeft, kinds) => all.filter(([col, row]) => {
  const far = isLeft ? col : COLUMNS - 1 - col;
  return far > 1 && far < FRONT[0] && kinds.includes(map[indexOf(col, row)]);
}).length;

/** Kilometers to the closest river. */
function riverFrom(city, near) {
  const wide = 111.2 * Math.cos((city[1] * Math.PI) / 180);
  let closest = Infinity;
  for (const { line } of near) for (const [lon, lat] of line) closest = Math.min(closest, Math.hypot((unwrap(lon) - unwrap(city[0])) * wide, (lat - city[1]) * 111.2));
  return closest;
}

/**
 * Around the city, moved along or drawn closer until there is land for a battle. The city itself always stays on the map. Where the
 * attack comes over water, that is on it as well if there is any such map, and best of all in front of the city.
 */
function find(source, near, place, way) {
  const isLeft = way === 'west' || way === 'north';
  const isSide = way === 'north' || way === 'south';
  const moves = [];
  for (let back = -12; back <= 12; back++) for (let aside = -6; aside <= 6; aside += 2) moves.push([back, aside]);
  // Rather further inland than along the coast
  const far = ([back, aside]) => Math.abs(back) + 1.6 * Math.abs(aside);
  moves.sort((a, b) => far(a) - far(b));
  const scales = [place.across, ...ACROSS.filter((one) => one < place.across)];
  const search = (across, isGood) => {
    for (const [back, aside] of moves) {
      const column = FRONT[0] - back;
      const draw = (coastOnly) => survey(source, near, place, isSide, across, isLeft ? column : COLUMNS - 1 - column, FRONT[1] + aside, coastOnly);
      // Without the city it might be the wrong side of a strait.
      const spot = [isLeft ? column : COLUMNS - 1 - column, FRONT[1] + aside];
      if (column < 1 || column > COLUMNS - 2) continue;
      const suits = (map) => isFit(map, isLeft) && map[indexOf(...spot)] !== SEA;
      if (!suits(draw(true))) continue;
      const map = draw(false);
      if (suits(map) && isGood(map)) return map;
    }
    return null;
  };
  const isLanding = place.landings.includes(way);
  if (isLanding || place.crossings.includes(way)) {
    const far = isLanding ? 0 : riverFrom(place.city, near);
    const kinds = isLanding ? [SEA] : [SEA, RIVER];
    for (const least of [ENOUGH_WATER, 1]) {
      for (const across of [place.across, ...WIDER.filter((one) => one > place.across), ...scales.slice(1)]) {
        if (!place.isCoast && far > across * COLUMNS) continue;
        const map = search(across, (one) => waterAhead(one, isLeft, kinds) >= least);
        if (map) return map;
      }
    }
  }
  for (const across of scales) {
    const map = search(across, () => true);
    if (map) return map;
  }
  // Some atolls are too small for any battle. There the reef around the middle counts as land, as wide as it has to be.
  const column = isLeft ? FRONT[0] : COLUMNS - 1 - FRONT[0];
  const map = survey(source, near, place, isSide, ACROSS[1], column, FRONT[1]);
  for (let wide = 1; !isFit(map, isLeft); wide++) {
    for (const [col, row] of all) if (map[indexOf(col, row)] === SEA && Math.abs(row - FRONT[1]) + noise(col, row) * 1.5 < wide) map[indexOf(col, row)] = noise(row, col) < KNOWN_SHARE ? KNOWN_FOR[place.terrain] ?? FOREST : PLAINS;
  }
  if (place.hasTown) map[indexOf(column, FRONT[1])] = CITY;
  return map;
}

/**
 * The maps of some provinces, given by their place in the list, by the way that the attack comes. `at` is what the fight is about:
 * the town, or the middle of a province without one. `crossings` and `landings` are the ways that lead over a river and
 * over the sea, and `across` is how many kilometers there should be from one hex to the next.
 */
export function drawBattles(source, facts, chosen) {
  const near = sortRivers(source.rivers);
  return chosen.map((i) => {
    const { at, ways, ...place } = facts[i];
    const rivers = near(at);
    return Object.fromEntries(ways.map((way) => [way, find(source, rivers, { city: at, ...place }, way)]));
  });
}
