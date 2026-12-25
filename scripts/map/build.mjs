// Makes the map from what fetch.mjs has downloaded: node scripts/map/build.mjs
// It writes data/map/regions.ts and provinces.json, for the rules, and drawing.json and battles.json, for the screen. docs/map.md says
// how it works.
import { writeFileSync } from 'node:fs';
import { encodeLine, encodeRuns } from '../../data/map/lines.ts';
import { lanes, straits } from '../../data/map/lanes.ts';
import { wayOf } from '../../data/map/battleground.ts';
import { mapEdges, project } from '../../data/map/projection.ts';
import { towns } from '../../data/map/towns.ts';
import { CELLS, COLS, SIZE, TOP, areaOf, placeOf, spreadFrom } from './grid.mjs';
import { share, shared as sharedArray } from './crew.mjs';
import { readCountries, readGround, readLand, readRivers, readShores } from './ground.mjs';
import { growRegions, kilometers } from './grow.mjs';
import { nameProvinces } from './names.mjs';
import { linkUp } from './links.mjs';
import { bigCities, roads, steepSpecks, swamps } from './places.ts';
import { joinUp } from './provinces.mjs';
import { lineOf, spotIn, ringsAround, riverSnapper, roomInside, simplify, traceBorders } from './shapes.mjs';

/** Shorter borders look like corners on the map, and nobody marches across them. In kilometers. */
const MIN_BORDER = 10;
/** Rivers from this strength on have to be crossed under fire, where most of a border follows them. */
const WIDE_RIVER = 4;

const shores = readShores();
const land = readLand(shores);
const rivers = readRivers();
const { ground, heights, wooded } = readGround(land);
const { days, ids: names } = readCountries(land);
const { label, regions, others } = growRegions({ land, rivers: rivers.strength, heights, ground, days, names });
const grid = {
  label: sharedArray(label), land: sharedArray(land), rivers: sharedArray(rivers.strength), heights: sharedArray(heights), ground: sharedArray(ground), regions,
};
const { province, provinces } = joinUp(grid, await share('divide', { grid }, regions.map((_, i) => i + 1)));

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

const arcs = traceBorders(province, land, isEasy, (cell) => rivers.strength[cell] >= WIDE_RIVER);
const snap = riverSnapper(drawnRivers.map(({ line }) => line));
const lines = arcs.map((arc) => lineOf(arc, snap));
const regionOf = (number) => (number > 0 ? provinces[number - 1].region + 1 : number);
/** The same lines, by the regions on both sides */
const regionArcs = arcs.map((arc) => ({ ...arc, left: regionOf(arc.left), right: regionOf(arc.right) }));

/** What a battle there is mostly about. In the tropics, hills are under trees as well. */
const groundOf = (share, green, tropical) => {
  const [, , , hills, mountains, desert, marsh] = share;
  const hilly = hills + mountains;
  if (mountains > 0.3) return 'mountains';
  if (tropical && green > 0.4) return 'forest';
  if (hilly > 0.35 && hilly * 1.3 > green) return 'hills';
  if (marsh > 0.25) return 'marsh';
  if (green > 0.4) return 'forest';
  return desert > 0.5 ? 'desert' : 'plains';
};

const room = roomInside(province, land);
const boxed = coasts.map((ring) => ({ ring, left: Math.min(...ring.map(([x]) => x)), right: Math.max(...ring.map(([x]) => x)), top: Math.min(...ring.map(([, y]) => y)), bottom: Math.max(...ring.map(([, y]) => y)) }));
/** Whether a spot is on land as it is drawn, which is not always what the grid says. */
const onLand = (x, y) => boxed.some(({ ring, left, right, top, bottom }) => x > left && x < right && y > top && y < bottom &&
  ring.reduce((odd, [ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
  }, false));
/** With some room around it, as lines are rounded when they are written down. */
const isDry = ([x, y]) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => onLand(x + dx, y + dy));
const isSwamp = ([lon, lat]) => swamps.some(([west, south, east, north]) => lon > west && lon < east && lat > south && lat < north);
const isCoast = (cell) => [cell - 1, cell + 1, cell - COLS, cell + COLS].some((next) => land[next] === 0);
const facts = nameProvinces(provinces.map(({ id, region, seed, cells }) => {
  const share = [0, 0, 0, 0, 0, 0, 0];
  let [size, green] = [0, 0];
  for (const cell of cells) {
    size += areaOf(cell);
    share[ground[cell]] += areaOf(cell);
    if (wooded[cell]) green += areaOf(cell);
  }
  const { city, id: of } = regions[region];
  const isMain = id === of;
  const at = isMain ? city : placeOf(seed);
  return {
    id, region, isMain, at, size, cells, coast: cells.filter(isCoast),
    terrain: isMain && bigCities.includes(of) ? 'city' : steepSpecks.includes(of) ? 'hills' : isSwamp(at) ? 'marsh' : groundOf(share.map((part) => part / size), green / size, Math.abs(at[1]) < 24),
  };
}), { province, regions, towns });

const { links, crossings } = linkUp({ arcs, facts, regions, roads, lanes, straits, least: MIN_BORDER });
const spots = facts.map(({ cells, at }) => spotIn(cells, room, at, isDry));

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
const short = ([lon, lat]) => [Number(lon.toFixed(2)), Number(lat.toFixed(2))];
const onDrawing = (at) => round(project([at[0] < mapEdges.west ? at[0] + 360 : at[0], at[1]]));
writeFileSync('data/map/drawing.json', JSON.stringify({
  others,
  regions: Object.fromEntries(regions.map(({ id }, i) => [id, ringsAround(i + 1, regionArcs)])),
  provinces: Object.fromEntries(facts.map(({ id, at }, i) => [id, { middle: round(spots[i]), at: onDrawing(at), rings: ringsAround(i + 1, arcs) }])),
  rest: others.map((_, i) => ringsAround(-1 - i, arcs)),
  borders: arcs.map(({ left, right, length }, i) => [left, right, Number(length > 0), encodeLine(lines[i])]),
  land: coasts.map(encodeLine),
  lakes: lakes.map(encodeLine),
  rivers: drawnRivers.map(({ rank, line }) => [rank, encodeLine(line)]),
  ground: encodeRuns(squares),
}));

writeFileSync('data/map/regions.ts', `// Made by scripts/map/build.mjs from real geography: do not change it by hand.

export interface RegionFacts {
  /** Longitude and latitude of its city. */
  readonly city: readonly [lon: number, lat: number];
  /** Whose land it was on the first day of 1936, after the Munich agreement, on 1 September 1939 and on 22 June 1941. */
  readonly owners: string;
}

export const regionFacts: Readonly<Record<string, RegionFacts>> = {
${regions.map(({ id, city, owners }) => `  ${id}: { city: [${short(city).join(', ')}], owners: '${owners.join(' ')}' },`).join('\n')}
};
`);

const grounds = ['plains', 'forest', 'hills', 'mountains', 'marsh', 'desert', 'city'];
const number = new Map(facts.map(({ id }, i) => [id, i]));
writeFileSync('data/map/provinces.json', `{"provinces":[\n${facts.map(({ id, region, at, terrain, size, points, name }) =>
  JSON.stringify([id, regions[region].id, ...short(at), grounds.indexOf(terrain), Math.round(size / 100), points, name])).join(',\n')}\n],"links":${
  JSON.stringify(links.map(({ a, b, km, wet }) => [number.get(a), number.get(b), km, Number(wet)]))},"crossings":${
  JSON.stringify(crossings.map(({ a, b, km, strait }) => [number.get(a), number.get(b), km, Number(strait)]))}}\n`);

/* ---------- Ground for battles ---------- */

const kb = (part) => `${Math.round(JSON.stringify(part).length / 1024)} KB`;
const neighbors = new Map(facts.map(({ id }) => [id, []]));
// Rounded as in the file, or the game would sometimes look for the map of another side.
const place = new Map(facts.map(({ id, at }) => [id, short(at)]));
for (const { a, b } of [...links, ...crossings]) {
  neighbors.get(a).push(b);
  neighbors.get(b).push(a);
}
const fields = facts.map(({ id, at, size, isMain, region, points, terrain }) => ({
  at, ways: [...new Set(neighbors.get(id).map((other) => wayOf(place.get(other), place.get(id))))],
  // About as much ground as the province has
  across: Math.min(Math.max(Math.round(Math.sqrt(size) / 19), 3), 10), isBig: isMain && bigCities.includes(regions[region].id), hasTown: points > 0, terrain,
}));
const battles = await share('battles', { source: { ground: grid.ground, rivers: rivers.lines }, facts: fields }, facts.map((_, i) => i));
writeFileSync('data/map/battles.json', JSON.stringify(Object.fromEntries(facts.map(({ id }, i) =>
  [id, Object.fromEntries(Object.entries(battles[i]).map(([way, map]) => [way, encodeRuns(map)]))]))));

console.log(`${regions.length} regions, ${provinces.length} provinces, ${links.length} links, ${crossings.length} crossings, ${arcs.length} borders ${kb(lines.map(encodeLine))}, ` +
  `${coasts.length} coasts ${kb(coasts.map(encodeLine))}, ${lakes.length} lakes ${kb(lakes.map(encodeLine))}, ${drawnRivers.length} rivers ` +
  `${kb(drawnRivers.map(({ line }) => encodeLine(line)))}, ground ${kb(encodeRuns(squares))}, ${battles.reduce((sum, maps) => sum + Object.keys(maps).length, 0)} battle maps`);
