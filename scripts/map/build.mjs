// Makes the map from what fetch.mjs has downloaded: node scripts/map/build.mjs
// It writes data/map/regions.ts, for the rules, and data/map/drawing.json, for the screen. docs/map.md says how it works.
import { writeFileSync } from 'node:fs';
import { encodeLine, encodeRuns } from '../../data/map/lines.ts';
import { mapEdges, project } from '../../data/map/projection.ts';
import { CELLS, COLS, SIZE, TOP, areaOf, spreadFrom } from './grid.mjs';
import { drawBattles } from './battles.mjs';
import { readCountries, readGround, readLand, readRivers, readShores } from './ground.mjs';
import { growRegions, kilometers } from './grow.mjs';
import { bigCities, roads, steepSpecks } from './places.ts';
import { lineOf, spotsIn, spreadOut, ringsAround, riverSnapper, roomInside, simplify, traceBorders } from './shapes.mjs';

/** Shorter borders look like corners on the map, and nobody marches across them. In kilometers. */
const MIN_BORDER = 25;

const shores = readShores();
const land = readLand(shores);
const rivers = readRivers();
const { ground, heights, wooded } = readGround(land);
const { days, ids: names } = readCountries(land);
const { label, regions, others } = growRegions({ land, rivers: rivers.strength, heights, ground, days, names });

/* ---------- Rivers, coasts and lakes ---------- */

const inEurope = ([lon, lat]) => lon > -25 && lon < 62 && lat > 29 && lat < 72;
const onMap = (line) => line.map((at) => project([at[0], Math.max(Math.min(at[1], 84), -84)]));
const inside = (line) => line.some(([lon, lat]) => lat < mapEdges.north + 2 && lat > mapEdges.south - 2 && lon >= mapEdges.west - 1);

/** Rivers that are drawn: more of them in Europe, where regions are smaller. Where there is a reservoir today, the river ran through; what is inside real lakes is drawn below their water. */
const drawnRivers = rivers.lines.filter(({ rank, line }) => rank <= (inEurope(line[0]) ? 7 : 6) && inside(line))
  .map(({ rank, line }) => ({ rank, line: simplify(onMap(line.map(([lon, lat]) => [lon < mapEdges.west ? lon + 360 : lon, lat])), 0.7) }));
const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  return sum + x * ny - nx * y;
}, 0) / 2);
/** Rings on the map, without the smallest islands. What sticks out over one side of the map comes in again on the other. */
const drawnRings = (rings, smallest, always = new Set()) => rings.filter(inside).flatMap((ring) => {
  const europe = inEurope(ring[0]);
  const line = simplify(onMap(ring), always.has(ring) ? 0.4 : europe ? 0.8 : 1.4);
  if (line.length < 4 || (area(line) < (europe ? smallest : smallest * 2.5) && !always.has(ring))) return [];
  const [low, high] = [Math.min(...line.map(([x]) => x)), Math.max(...line.map(([x]) => x))];
  const width = project([mapEdges.east, 0])[0];
  return [line, ...(low < 0 ? [line.map(([x, y]) => [x + width, y])] : []), ...(high > width ? [line.map(([x, y]) => [x - width, y])] : [])];
});
const coasts = drawnRings(shores.land, 7, shores.specks);
const lakes = drawnRings(shores.lakes, 8);

/* ---------- Borders ---------- */

/*
 * Armies keep out of the empty desert and off the roof of the world. Along the sea and along rivers there are roads
 * through the desert, too.
 */
const WATERLESS = 5;
const HIGHEST = 3600;
const nearWater = spreadFrom((cell) => land[cell] !== 1 || rivers.strength[cell] >= 5, 16);
const isEasy = (cell) => (ground[cell] !== WATERLESS || nearWater[cell] === 1) && heights[cell] < HIGHEST;

const arcs = traceBorders(label, land, isEasy);
const snap = riverSnapper(drawnRivers.map(({ line }) => line));
const lines = arcs.map((arc) => lineOf(arc, snap));

const cellsOf = regions.map(() => []);
for (let cell = 0; cell < CELLS; cell++) if (land[cell] === 1 && label[cell] > 0) cellsOf[label[cell] - 1].push(cell);

/** Kilometers of border that can be crossed, by pairs of regions. */
const shared = new Map();
const add = (left, right, km) => {
  for (const pair of [`${left} ${right}`, `${right} ${left}`]) shared.set(pair, (shared.get(pair) ?? 0) + km);
};
const dryArcs = arcs.filter(({ left, right, length }) => left > 0 && right > 0 && length > 0);
for (const { left, right, easy } of dryArcs) add(left, right, easy);
for (const road of roads) add(...road.map((id) => regions.findIndex((region) => region.id === id) + 1), MIN_BORDER);
// An oasis has at least the way to its own country.
regions.forEach((_, i) => {
  const own = dryArcs.filter(({ left, right }) => left === i + 1 || right === i + 1);
  if (own.length === 0 || own.some(({ left, right }) => shared.get(`${left} ${right}`) >= MIN_BORDER)) return;
  const alike = ({ left, right }) => regions[left - 1].owners.join() === regions[right - 1].owners.join();
  const [widest] = own.toSorted((a, b) => alike(b) - alike(a) || b.length - a.length);
  add(widest.left, widest.right, widest.length);
});

/** What a battle there is mostly about. In the tropics, hills are under trees as well. */
const groundOf = (hilly, green, tropical) => {
  if (tropical && green > 0.4) return 'forest';
  if (hilly > 0.27 && hilly * 1.3 > green) return 'hills';
  return green > 0.33 ? 'forest' : 'plains';
};

const room = roomInside(label, land);
const boxed = coasts.map((ring) => ({ ring, left: Math.min(...ring.map(([x]) => x)), right: Math.max(...ring.map(([x]) => x)), top: Math.min(...ring.map(([, y]) => y)), bottom: Math.max(...ring.map(([, y]) => y)) }));
/** Whether a spot is on land as it is drawn, which is not always what the grid says. */
const onLand = (x, y) => boxed.some(({ ring, left, right, top, bottom }) => x > left && x < right && y > top && y < bottom &&
  ring.reduce((odd, [ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
  }, false));
/** With some room around it, as lines are rounded when they are written down. */
const isDry = ([x, y]) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => onLand(x + dx, y + dy));
const facts = regions.map(({ id, city, owners }, i) => {
  const cells = cellsOf[i];
  const share = [0, 0, 0, 0, 0, 0, 0];
  let size = 0;
  for (const cell of cells) {
    size += areaOf(cell);
    share[ground[cell]] += areaOf(cell);
  }
  const hilly = (share[3] + share[4]) / size;
  const green = cells.reduce((sum, cell) => sum + (wooded[cell] ? areaOf(cell) : 0), 0) / size;
  const near = regions.flatMap((other, j) => ((shared.get(`${i + 1} ${j + 1}`) ?? 0) >= MIN_BORDER ? [[other.id, Math.round(kilometers(city, other.city))]] : []));
  return {
    id, city, owners, size, hilly, green, near,
    terrain: bigCities.includes(id) ? 'city' : steepSpecks.includes(id) ? 'hills' : groundOf(hilly, green, Math.abs(city[1]) < 24),
    spots: spotsIn(cells, room, city, isDry),
  };
});

const middles = spreadOut(facts.map(({ spots }) => spots));

/* ---------- The ground, coarser: what most of a square of half a degree is ---------- */

const COARSE = 10;
const [firstRow, lastRow] = [Math.round((TOP - mapEdges.north) / SIZE), Math.round((TOP - mapEdges.south) / SIZE)];
const squares = [];
for (let row = firstRow; row < lastRow; row += COARSE) {
  for (let col = 0; col < COLS; col += COARSE) {
    const count = [0, 0, 0, 0, 0, 0, 0];
    for (let dy = 0; dy < COARSE; dy++) for (let dx = 0; dx < COARSE; dx++) count[ground[(row + dy) * COLS + col + dx]]++;
    // Mostly sea is still land as far as the drawing goes: the coast cuts it off.
    // Mountains count for more, or the forests on their slopes would hide them.
    const [, ...dry] = count.map((cells, is) => cells * (is === 4 ? 2 : is === 3 ? 1.3 : 1));
    squares.push(Math.max(...dry) === 0 ? 0 : dry.indexOf(Math.max(...dry)) + 1);
  }
}

/* ---------- What comes out ---------- */

const round = ([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
writeFileSync('data/map/drawing.json', JSON.stringify({
  others,
  regions: Object.fromEntries(facts.map(({ id, city }, i) => [id, { middle: round(middles[i]), city: round(project([city[0] < mapEdges.west ? city[0] + 360 : city[0], city[1]])), rings: ringsAround(i + 1, arcs) }])),
  rest: others.map((_, i) => ringsAround(-1 - i, arcs)),
  borders: arcs.map(({ left, right, length }, i) => [left, right, Number(length > 0), encodeLine(lines[i])]),
  land: coasts.map(encodeLine),
  lakes: lakes.map(encodeLine),
  rivers: drawnRivers.map(({ rank, line }) => [rank, encodeLine(line)]),
  ground: encodeRuns(squares),
}));

const quote = (id) => id;
writeFileSync('data/map/regions.ts', `// Made by scripts/map/build.mjs from real geography: do not change it by hand.

export interface RegionFacts {
  /** Longitude and latitude of its city. */
  readonly city: readonly [lon: number, lat: number];
  /** Whose land it was on the first day of 1936, after the Munich agreement, on 1 September 1939 and on 22 June 1941. */
  readonly owners: string;
  readonly terrain: 'plains' | 'forest' | 'hills' | 'city';
  /** The regions next to it over land, and the kilometers from city to city. */
  readonly near: Readonly<Record<string, number>>;
}

export const regionFacts: Readonly<Record<string, RegionFacts>> = {
${facts.map(({ id, city, owners, terrain, near }) => `  ${quote(id)}: { city: [${city.map((value) => Number(value.toFixed(2))).join(', ')}], owners: '${owners.join(' ')}', terrain: '${terrain}', near: { ${near.map(([other, km]) => `${other}: ${km}`).join(', ')} } },`).join('\n').replaceAll('near: {  }', 'near: {}')}
};
`);

const kb = (part) => `${Math.round(JSON.stringify(part).length / 1024)} KB`;
/* ---------- Ground for battles ---------- */

const coastal = new Set(cellsOf.flatMap((cells, i) => (cells.some((cell) => [cell - 1, cell + 1, cell - COLS, cell + COLS].some((next) => land[next] === 0)) ? [regions[i].id] : [])));
const battles = drawBattles({ ground, rivers }, facts, (id) => coastal.has(id), bigCities);
writeFileSync('data/map/battles.json', JSON.stringify(Object.fromEntries(Object.entries(battles).map(([id, maps]) =>
  [id, Object.fromEntries(Object.entries(maps).map(([way, map]) => [way, encodeRuns(map)]))]))));

console.log(`${regions.length} regions, ${arcs.length} borders ${kb(lines.map(encodeLine))}, ${coasts.length} coasts ${kb(coasts.map(encodeLine))}, ` +
  `${lakes.length} lakes ${kb(lakes.map(encodeLine))}, ${drawnRivers.length} rivers ${kb(drawnRivers.map(({ line }) => encodeLine(line)))}, ground ${kb(encodeRuns(squares))}` +
  `, ${Object.values(battles).reduce((sum, maps) => sum + Object.keys(maps).length, 0)} battle maps`);
