// Finds out which way every river of data/map/drawing.json flows, and writes it into data/map/flows.ts: node scripts/map/flows.mjs
// The source draws some rivers from their mouth up. Heights alone do not tell, because plains are too flat for them. But rivers
// hang together: along them, one end of a line is closer to the sea than the other. Run fetch.mjs first.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeLine } from '../../data/map/lines.ts';
import { locate, project } from '../../data/map/projection.ts';
import { colOf, readSurface, rowOf } from './paint/relief.mjs';
import { readShore } from './paint/shore.ts';

/** Map units between a line's end and another line, or the water, that still count as touching. */
const NEAR = 3;
/** The source stops short of many coasts and of some rivers that others flow into, by up to this far. */
const [SHORT, GAP] = [64, 20];
/** An end that is higher than this above the sea is not a mouth. Right at the coast it may be that a hill beside it counts. */
const [LOW, HILL] = [70, 120];
/** Meters that the two ends of a line differ at least, for the heights to say something. */
const SURE = 25;

const drawing = JSON.parse(readFileSync('data/map/drawing.json', 'utf8'));
const shore = readShore(drawing);
const { heightAt } = readSurface(shore);
const lines = drawing.rivers.map(([, text]) => decodeLine(text));

/** All points of all lines, one after the other. */
const points = lines.flatMap((line, river) => line.map((at) => ({ ...at, river })));
const starts = [];
lines.reduce((sum, line, i) => { starts[i] = sum; return sum + line.length; }, 0);
const ends = lines.flatMap((line, i) => [starts[i], starts[i] + line.length - 1]);

const metersAt = ({ x, y }) => {
  const [lon, lat] = locate(x, y);
  return heightAt(colOf(lon), rowOf(lat))[0];
};

/* ---------- Which points hang together ---------- */

const ways = points.map(() => []);
function join(a, b, long) {
  ways[a].push([b, long]);
  ways[b].push([a, long]);
}
const between = (a, b) => Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
lines.forEach((line, i) => { for (let k = 1; k < line.length; k++) join(starts[i] + k - 1, starts[i] + k, between(starts[i] + k - 1, starts[i] + k)); });

/** Where each other river is closest to the end of a line, up to `far` away: how far that is, and the two points around the spot. */
function around(end, far) {
  const { x, y, river } = points[end];
  return lines.flatMap((line, other) => {
    if (other === river) return [];
    let best = [Infinity];
    for (let k = 1; k < line.length; k++) {
      const [from, to] = [line[k - 1], line[k]];
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const t = Math.min(Math.max(((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1), 0), 1);
      const away = Math.hypot(from.x + dx * t - x, from.y + dy * t - y);
      if (away < best[0]) best = [away, starts[other] + k - 1, starts[other] + k];
    }
    return best[0] <= far ? [best] : [];
  }).toSorted((one, two) => one[0] - two[0]);
}
const meet = (end, [, one, two]) => { for (const point of [one, two]) join(end, point, between(end, point)); };
const touching = new Map(ends.map((end) => [end, around(end, NEAR)]));
for (const [end, others] of touching) for (const other of others) meet(end, other);
// A line that ends in the middle of nowhere at its lower end flows into the river beside it, such as the Ubangi into the Congo.
ends.forEach((end, i) => {
  const [closest] = around(end, GAP);
  if (touching.get(end).length === 0 && closest && metersAt(points[end]) < metersAt(points[ends[i ^ 1]]) - SURE) meet(end, closest);
});

/* ---------- How far every point is from the sea, along the rivers ---------- */

const far = new Float64Array(points.length).fill(Infinity);
/** Each of the sinks comes with how far it is from the sea itself. */
function spreadFrom(sinks) {
  let edge = sinks.map(([sink]) => sink);
  for (const [sink, start] of sinks) far[sink] = start;
  // Every point again whenever a shorter way to it turns up. There are few enough for that.
  while (edge.length > 0) {
    const next = new Set();
    for (const from of edge) for (const [to, long] of ways[from]) if (far[from] + long < far[to]) { far[to] = far[from] + long; next.add(to); }
    edge = [...next];
  }
}
/** Map units from an end to water of a kind, or nothing when there is none near. */
function wayTo(end, isWanted) {
  const { x, y } = points[end];
  for (let away = 0; away <= SHORT; away += 2) {
    for (let i = 0; i < 24; i++) if (isWanted(shore.waterAt(x + Math.cos((i * Math.PI) / 12) * away, y + Math.sin((i * Math.PI) / 12) * away))) return away;
  }
  return null;
}
/** Where rivers may end. Off the coast that is only where a line goes no further, and any shorter way to the sea is better. */
const sinksAt = (some, isWanted, most) => some.flatMap((end) => {
  const away = wayTo(end, isWanted);
  if (away === null) return [];
  const isThere = away <= 2 * NEAR;
  return metersAt(points[end]) < (isThere ? most + HILL - LOW : most) && (isThere || touching.get(end).length === 0) ? [[end, away]] : [];
});
/** The open sea, the Caspian, and both parts of the Aral Sea. */
const seas = [[-30, 40], [50.5, 42], [58.5, 44.9], [60.5, 46.5]].map((at) => shore.waterAt(...project(at)));
spreadFrom(sinksAt(ends, (water) => seas.includes(water), LOW));
const toSea = far.filter(Number.isFinite).length;
// What does not reach the sea ends in a lake or in a desert: at the lowest end that is at a lake, or else at the lowest of all.
for (const start of ends) {
  if (Number.isFinite(far[start])) continue;
  const group = new Set([start]);
  for (const one of group) for (const [other] of ways[one]) group.add(other);
  const own = ends.filter((end) => group.has(end)).toSorted((a, b) => metersAt(points[a]) - metersAt(points[b]));
  spreadFrom([sinksAt(own, (water) => water > 1, Infinity)[0] ?? [own[0], 0]]);
}

/* ---------- One digit for each line ---------- */

const doubts = [];
const digits = lines.map((line, i) => {
  const [first, last] = [starts[i], starts[i] + line.length - 1];
  const drop = metersAt(points[first]) - metersAt(points[last]);
  const nearer = far[first] - far[last];
  // Where both ends are about as far, the way to the sea leaves somewhere along the line, and only the heights can tell.
  const long = line.slice(1).reduce((sum, { x, y }, k) => sum + Math.hypot(x - line[k].x, y - line[k].y), 0);
  const byHeight = Math.abs(nearer) < long / 2 && Math.abs(drop) >= SURE;
  const backward = byHeight ? drop < 0 : nearer < 0;
  if (Math.abs(drop) >= SURE && drop > 0 === backward) doubts.push([i, Math.round(drop), Math.round(nearer), locate(line[0].x, line[0].y).map((v) => v.toFixed(1)).join(' ')]);
  const top = backward ? last : first;
  const source = touching.get(top).length === 0 && shore.distance(points[top].x, points[top].y, NEAR) >= NEAR;
  return Number(backward) + 2 * Number(source);
});

const file = 'data/map/flows.ts';
const code = readFileSync(file, 'utf8');
writeFileSync(file, code.replace(/^const flows = '.*';$/m, () => `const flows = '${digits.join('')}';`));
if (process.argv[2]) for (const i of process.argv.slice(2).map(Number)) console.log(i, [starts[i], starts[i] + lines[i].length - 1].map((end) => [locate(points[end].x, points[end].y).map((v) => v.toFixed(2)).join(' '), 'far', far[end].toFixed(1), 'touches', touching.get(end).length, 'm', metersAt(points[end]).toFixed(0), 'coast', wayTo(end, (w) => seas.includes(w))].join(' ')));
const count = (test) => digits.filter(test).length;
console.log(`${lines.length} rivers, ${count((digit) => digit & 1)} drawn upward, ${count((digit) => digit & 2)} from a source, ${toSea} of ${points.length} points reach the sea`);
console.log(`${doubts.length} against their heights:`);
for (const doubt of doubts) console.log(' ', ...doubt);
