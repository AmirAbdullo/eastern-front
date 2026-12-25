// What is where: land, lakes, rivers, whose land it was on each of the days, and what grows on it.
import { countries, occupied } from './countries.ts';
import { DATES } from './dates.mjs';
import { CELLS, COLS, ROWS, SIZE, areaOf, cellAt, fill, linesOf, placeOf, read, readCover, readRelief, ringsOf, unwrap, walk } from './grid.mjs';
import { places } from './places.ts';

/** Specks in the sea with a region of their own, drawn at least this many degrees wide so that they can be seen. */
const enlarged = { malta: 0.5, bermuda: 0.45, iwojima: 0.4, saipan: 0.6, truk: 0.6, palau: 0.6, kwajalein: 0.6, wake: 0.4, midway: 0.45 };
/** The Rock and its harbor, as a circle: on its true scale it is one cell. */
const rock = { at: [-5.35, 36.17], size: 0.17 };

/** The source draws Tibet as large as it saw itself. North of the Tanggula mountains a Chinese province ruled: Qinghai, east and north of this line. */
const qinghai = [[89.4, 36.4], [90, 34], [92, 32.8], [95.4, 32.5], [97.2, 32.3], [98.6, 31.8], [104, 31.8], [104, 40], [89.4, 40], [89.4, 36.4]];

const inEurope = ([lon, lat]) => lon > -25 && lon < 62 && lat > 29 && lat < 72;

/** Coasts and lakes as rings on the map, from the ground up. An outline that is cut at 180° is made whole again. */
export function readShores() {
  const land = [];
  for (const file of ['ne_10m_land.json', 'ne_10m_minor_islands.json']) {
    for (const { geometry } of read(file).features) for (const polygon of ringsOf(geometry)) land.push(...sew(polygon));
  }
  const specks = new Set();
  for (const [id, width] of Object.entries(enlarged)) {
    const [place] = places[id];
    const at = typeof place === 'string' ? cities().get(place)[0] : place;
    const near = land.filter((ring) => ring.length < 2000 && ring.some(([lon, lat]) => Math.hypot(lon - unwrap(at[0]), lat - at[1]) < 0.35));
    const own = near.length > 0 ? near : [atoll(at)];
    if (near.length === 0) land.push(own[0]);
    const lons = own.flat().map(([lon]) => lon);
    const lats = own.flat().map(([, lat]) => lat);
    const [middle, height] = [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
    const grow = Math.max(width / Math.max(Math.max(...lons) - Math.min(...lons), Math.max(...lats) - Math.min(...lats)), 1);
    for (const ring of own) specks.add(ring);
    for (const ring of own) ring.forEach((point, i) => { ring[i] = [middle + (point[0] - middle) * grow, height + (point[1] - height) * grow]; });
  }
  const lakes = [];
  const seen = new Set();
  for (const file of ['ne_10m_lakes.json', 'ne_10m_lakes_europe.json']) {
    for (const { geometry, properties } of read(file).features) {
      const rank = properties.scalerank;
      // Reservoirs that were dammed after the war
      if (!geometry || /reservoir/i.test(properties.featurecla ?? '') || seen.has(properties.name)) continue;
      const [first] = ringsOf(geometry)[0];
      if (rank > (inEurope(first[0]) ? 4 : 2)) continue;
      if (properties.name) seen.add(properties.name);
      for (const [outer] of ringsOf(geometry)) lakes.push(follow(outer));
    }
  }
  return { land, lakes, specks };
}

const atoll = ([lon, lat]) => Array.from({ length: 13 }, (_, i) => {
  const turn = (i % 12) * (Math.PI / 6);
  const far = 0.05 * (1 + 0.25 * Math.sin(turn * 3 + lon));
  return [unwrap(lon) + far * 1.3 * Math.cos(turn), lat + far * Math.sin(turn)];
});

/** One line without jumps: every point on the same side of 180° as the one before. */
function follow(line, start = unwrap(line[0][0])) {
  let before = start;
  return line.map(([lon, lat]) => {
    before = lon + 360 * Math.round((before - lon) / 360);
    return [before, lat];
  });
}

const loose = [];
/** Moves rings to the map's longitudes, and joins what 180° cuts in two: those pieces wait until their other half comes. */
function sew(rings) {
  const whole = [];
  for (const ring of rings) {
    const cut = ring.some(([lon, lat], i) => i > 0 && Math.abs(lon) > 179.999 && Math.abs(ring[i - 1][0]) > 179.999 && lat !== ring[i - 1][1]);
    if (!cut || ring[0][1] < -60) {
      whole.push(follow(ring));
      continue;
    }
    // The open lines between the cuts
    const points = ring.slice(0, -1);
    const isCut = (i) => Math.abs(points[i][0]) > 179.999 && Math.abs(points[(i + 1) % points.length][0]) > 179.999;
    const start = points.findIndex((_, i) => isCut(i)) + 1;
    let line = [];
    for (let n = 0; n < points.length; n++) {
      const i = (start + n) % points.length;
      line.push(points[i]);
      if (isCut(i)) {
        if (line.length > 1) loose.push(follow(line, 180));
        line = [];
      }
    }
    if (line.length > 1) loose.push(follow(line, 180));
  }
  for (let i = 0; i < loose.length; i++) {
    for (;;) {
      const end = loose[i].at(-1);
      const j = loose.findIndex((other) => Math.abs(other[0][1] - end[1]) < 0.02 && Math.abs(other[0][0] - end[0]) < 0.02);
      if (j < 0) break;
      if (j === i) {
        whole.push([...loose[i], loose[i][0]]);
        loose.splice(i, 1);
        i = -1;
        break;
      }
      loose[i] = [...loose[i], ...loose[j].slice(1)];
      loose.splice(j, 1);
      if (j < i) i--;
    }
  }
  return whole;
}

let known;
/** Where the cities are, by name, the biggest first. */
export function cities() {
  if (known) return known;
  known = new Map();
  for (const { geometry, properties } of read('ne_10m_populated_places_simple.json').features.toSorted((a, b) => b.properties.pop_max - a.properties.pop_max)) {
    const { name, nameascii, namealt, ls_name } = properties;
    for (const one of new Set([name, nameascii, ls_name, ...(namealt ?? '').split('|')].filter(Boolean).map((one) => one.trim()))) {
      if (!known.has(one)) known.set(one, []);
      known.get(one).push(geometry.coordinates);
    }
  }
  return known;
}

/** Where a region's city is: of several with its name, the one closest to the region. */
export function cityOf([place, lon, lat]) {
  if (typeof place !== 'string') return place;
  const found = cities().get(place);
  if (!found) throw new Error(`No city ${place}`);
  const far = ([x, y]) => Math.hypot((unwrap(x) - unwrap(lon)) * Math.cos((lat * Math.PI) / 180), y - lat);
  return found.toSorted((a, b) => far(a) - far(b))[0];
}

/** 1 for land, 2 for a lake, 0 for the sea. */
export function readLand({ land, lakes }) {
  const wet = new Uint8Array(CELLS);
  fill(land, (cell) => { wet[cell] = 1; });
  fill(lakes, (cell) => { if (wet[cell]) wet[cell] = 2; });
  return wet;
}

/** Rivers that armies stood at, though the data counts them among the small ones. The names are in it in several languages. */
const notable = new RegExp('^(Oka|Donets|Pripyat|Prypiat|Berezina|Desna|Sozh|Bug|Southern Bug|Nemunas|Prut|Terek|Kuban|Khopyor|Medveditsa|Volkhov|Narva|Sava|Drava|Morava|' +
  'Maritsa|Somme|Marne|Maas|Mosel|Main|Weser|Inn|Vltava|Tiber|Arno|Yalu|Han|Sepik|Kura|Severn)$');

/** Other rivers have to be crossed under fire from this strength on. */
const CROSSED = 4;
/** Rivers of this strength, such as the Volga, are an edge of provinces wherever the war was fought. */
const WIDE = 7;
/** The Dnieper from Kiev down is as wide, though the data counts it among the smaller ones: the armies stood at it for months in 1943. */
const isLowerDnieper = (english, line) => english === 'Dnieper' && line.every(([, lat]) => lat < 51.3);

/** The lines of the rivers, how much of an obstacle there is in each cell, 0 without a river, and which rivers count in a battle or are an edge of provinces. */
export function readRivers() {
  const lines = [];
  for (const [file, most] of [['ne_10m_rivers_lake_centerlines.json', 7], ['ne_10m_rivers_europe.json', 7]]) {
    for (const { geometry, properties } of read(file).features) {
      const { scalerank, name, name_en: english } = properties;
      const isKnown = notable.test(english ?? '') || notable.test(name ?? '');
      if (!geometry || (scalerank > most && !(isKnown && scalerank < 11))) continue;
      for (const line of linesOf(geometry)) {
        const size = scalerank <= most ? 10 - scalerank : 0;
        lines.push({ rank: isKnown ? Math.min(scalerank, 6) : scalerank, line, size, isCrossed: isKnown || size >= CROSSED, isWide: size >= WIDE || isLowerDnieper(english, line) });
      }
    }
  }
  const strength = new Uint8Array(CELLS);
  /** 1 where an army has to cross under fire. */
  const crossed = new Uint8Array(CELLS);
  /** 1 where no province reaches over the river. */
  const wide = new Uint8Array(CELLS);
  for (const { line, size, isCrossed, isWide } of lines) {
    // Only the ones that are big everywhere are the edges of regions.
    if (size > 0) walk(line, (cell) => { strength[cell] = Math.max(strength[cell], size); });
    if (isCrossed) walk(line, (cell) => { crossed[cell] = 1; });
    if (isWide) walk(line, (cell) => { wide[cell] = 1; });
  }
  return { lines, strength, crossed, wide };
}

/** How many cells from a river the land on its side is looked for. */
const BESIDE = 4;

/**
 * Tells on which side of the rivers a place is, where its cell is on both: gives the closest good cell that is reached without
 * crossing one of the lines, or null.
 */
export function sideFinder(lines) {
  /** The stretches of the rivers by the square degrees that they touch */
  const squares = new Map();
  for (const { line } of lines) {
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
      if (Math.abs(bx - ax) > 180) continue;
      for (let x = Math.floor(Math.min(ax, bx)); x <= Math.floor(Math.max(ax, bx)); x++) {
        for (let y = Math.floor(Math.min(ay, by)); y <= Math.floor(Math.max(ay, by)); y++) {
          const key = `${x} ${y}`;
          if (!squares.has(key)) squares.set(key, []);
          squares.get(key).push([[ax, ay], [bx, by]]);
        }
      }
    }
  }
  return ([lon, lat], isGood) => {
    const near = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => squares.get(`${Math.floor(lon) + dx} ${Math.floor(lat) + dy}`) ?? []));
    const cell = cellAt([lon, lat]);
    const found = [];
    for (let dy = -BESIDE; dy <= BESIDE; dy++) {
      for (let dx = -BESIDE; dx <= BESIDE; dx++) {
        const other = cell + dy * COLS + dx;
        if (!isGood(other)) continue;
        const [x, y] = placeOf(other);
        // As the source has it, where the map goes on past 180°
        const to = [x - unwrap(lon) + lon, y];
        found.push({ other, to, far: Math.hypot((to[0] - lon) * Math.cos((lat * Math.PI) / 180), y - lat) });
      }
    }
    return found.toSorted((a, b) => a.far - b.far).find(({ to }) => !near.some(([a, b]) => meet([lon, lat], to, a, b)))?.other ?? null;
  };
}

/** Whether two straight lines cross. */
function meet(a, b, c, d) {
  const turn = ([px, py], [qx, qy], [rx, ry]) => (qx - px) * (ry - py) - (qy - py) * (rx - px) > 0;
  return turn(a, b, c) !== turn(a, b, d) && turn(c, d, a) !== turn(c, d, b);
}

/** For each day, the number of the country of every cell of land, and the countries' names by number. */
export function readCountries(land) {
  const { countries: all, lines } = read('borders.json');
  const ids = [''];
  const numbers = new Map();
  const cache = new Map();
  const days = DATES.map((day) => {
    const cells = all.filter(({ days: on, name }) => on.includes(day) && countries.has(name)).map((country) => {
      if (!cache.has(country.id)) {
        const own = [];
        fill(country.lines.map((id) => lines[id].line), (cell) => { if (land[cell] === 1) own.push(cell); });
        cache.set(country.id, own);
      }
      return { id: countries.get(country.name).partOf, own: cache.get(country.id) };
    });
    const grid = new Uint8Array(CELLS);
    // The smaller ones last: some of the big ones reach under them.
    for (const { id, own } of cells.sort((a, b) => b.own.length - a.own.length)) {
      if (!numbers.has(id)) {
        numbers.set(id, ids.length);
        ids.push(id);
      }
      for (const cell of own) grid[cell] = numbers.get(id);
    }
    const [lon, lat] = rock.at;
    for (let cell = cellAt([lon - 0.3, lat + 0.3]); cell < cellAt([lon + 0.3, lat - 0.3]); cell++) {
      const at = placeOf(cell);
      if (land[cell] && Math.hypot((at[0] - lon) * 0.8, at[1] - lat) < rock.size) grid[cell] = numbers.get('gibraltar') ?? grid[cell];
    }
    const [tibet, china] = [numbers.get('tibet'), numbers.get('china')];
    fill([qinghai], (cell) => { if (grid[cell] === tibet) grid[cell] = china; });
    spread(grid, land);
    return grid;
  });
  // In 1941 many countries were occupied. Their borders stay as they were, except where land was taken for good.
  const [, , before, last] = days;
  for (let cell = 0; cell < CELLS; cell++) {
    const taken = occupied[ids[before[cell]]];
    if (taken && !taken.includes(ids[last[cell]])) last[cell] = before[cell];
    else if (last[cell] === 0) last[cell] = before[cell];
  }
  return { days, ids };
}

/** Coasts never match exactly: land that nobody has goes to whoever is next to it. */
function spread(grid, land) {
  let edge = [];
  for (let cell = COLS; cell < CELLS - COLS; cell++) if (grid[cell]) edge.push(cell);
  for (let round = 0; round < 12 && edge.length > 0; round++) {
    const next = [];
    for (const cell of edge) {
      for (const other of [cell - 1, cell + 1, cell - COLS, cell + COLS]) {
        if (other >= 0 && other < CELLS && land[other] === 1 && grid[other] === 0) {
          grid[other] = grid[cell];
          next.push(other);
        }
      }
    }
    edge = next;
  }
}

export const GROUND = ['water', 'plains', 'forest', 'hills', 'mountains', 'desert', 'marsh'];

/** The ground of every cell, from how steep it is and what grows there. */
export function readGround(land) {
  const heights = readRelief();
  const cover = readCover();
  const ground = new Uint8Array(CELLS);
  for (let row = 2; row < ROWS - 2; row++) {
    for (let col = 0; col < COLS; col++) {
      const cell = row * COLS + col;
      if (land[cell] !== 1) continue;
      let [low, high] = [9999, -9999];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const height = Math.max(heights[cell + dy * COLS + dx] ?? 0, 0);
          [low, high] = [Math.min(low, height), Math.max(high, height)];
        }
      }
      const steep = high - low;
      const is = cover[cell];
      ground[cell] = steep > 850 || (heights[cell] > 1700 && steep > 500) ? 4
        : steep > 300 ? 3
          : is === 11 ? 6
            : (is >= 1 && is <= 5) || is === 8 ? 2
              : is === 16 ? 5
                : 1;
    }
  }
  const wooded = Uint8Array.from(cover, (is) => Number((is >= 1 && is <= 5) || is === 8));
  return { ground, heights, wooded };
}

export { areaOf, SIZE };
