import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { daysTo } from '../core/campaign/route';
import { areEnemies, isWing, neighborsOf, provinceDef, ticksPerDay } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { seenFrom, type WorldShapes } from './regionShapes';

/** Units that move as one on the map: those of one side in one province that go the same way. */
export interface Stand {
  readonly key: string;
  readonly side: string;
  readonly province: string;
  /** The province they are on their way to, or null for those that stay. */
  readonly next: string | null;
  readonly units: readonly CampaignUnit[];
  readonly at: Point;
  readonly fighting: boolean;
  /** On its way over water, with troops that cannot fly. */
  readonly atSea: boolean;
  /** The way it faces, in degrees with 0 to the right and 90 down: where it goes, or where the enemy is. */
  readonly heading: number | null;
  /** The step of its march, or 0 when it stands. */
  readonly step: number;
}

/** How far toward the enemy an attacking army is drawn, as a share of the way. */
const ATTACKING = 0.3;
/** A second army in the same province stands next to the first one. */
const ASIDE: Point = { x: 30, y: 17 };

const headingOf = (from: Point, to: Point): number => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;

const fronts = new WeakMap<CampaignState['holders'], { wars: CampaignState['wars']; found: Map<string, number | null> }>();

/** Which way the enemy is from a province, if one is next to it. */
function enemyWay(state: CampaignState, world: World, shapes: WorldShapes, province: string, side: string): number | null {
  let known = fronts.get(state.holders);
  if (known?.wars !== state.wars) fronts.set(state.holders, (known = { wars: state.wars, found: new Map() }));
  const key = `${province} ${side}`;
  const before = known.found.get(key);
  if (before !== undefined) return before;
  const from = shapes.provinces.get(province)!.center;
  const sum = { x: 0, y: 0 };
  for (const id of neighborsOf(world, province)) {
    if (!areEnemies(state, side, state.holders[id]!)) continue;
    const to = seenFrom(shapes, from, shapes.provinces.get(id)!.center);
    const away = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    sum.x += (to.x - from.x) / away;
    sum.y += (to.y - from.y) / away;
  }
  const way = Math.hypot(sum.x, sum.y) < 0.1 ? null : headingOf({ x: 0, y: 0 }, sum);
  known.found.set(key, way);
  return way;
}

let last: { from: readonly unknown[]; placed: ((part: number) => Stand)[]; part: number; stands: Stand[] } | null = null;

/** Where every army is drawn. `part` is how much of the next tick has passed, so that marches look smooth. The same list as long as nothing changes. */
export function standsOf(state: CampaignState, world: World, shapes: WorldShapes, part = 0): Stand[] {
  const from = [state, world, shapes];
  const isKnown = last !== null && from.every((value, i) => value === last!.from[i]);
  if (isKnown && last!.part === part) return last!.stands;
  // Between two ticks nothing but the way that is covered is new.
  const placed = isKnown ? last!.placed : placeStands(state, world, shapes);
  last = { from, placed, part, stands: placed.map((place) => place(part)) };
  return last.stands;
}

function placeStands(state: CampaignState, world: World, shapes: WorldShapes): ((part: number) => Stand)[] {
  const groups = new Map<string, CampaignUnit[]>();
  for (const unit of state.units) {
    const key = `${unit.province} ${unit.side} ${unit.path[0] ?? ''}`;
    const group = groups.get(key);
    if (group) group.push(unit);
    else groups.set(key, [unit]);
  }
  const waiting = new Map<string, number>();
  return [...groups].map(([key, units]) => {
    const [first] = units as [CampaignUnit];
    const { province, side } = first;
    const next = first.path[0] ?? null;
    const from = shapes.provinces.get(province)!.center;
    if (next === null) {
      const before = waiting.get(province) ?? 0;
      waiting.set(province, before + 1);
      const at = { x: from.x + ASIDE.x * before, y: from.y + ASIDE.y * before };
      const stand: Stand = { key, side, province, next, units, fighting: false, atSea: false, heading: enemyWay(state, world, shapes, province, side), step: 0, at };
      return () => stand;
    }
    const fighting = state.battles[next] !== undefined && areEnemies(state, side, state.holders[next]!);
    const to = seenFrom(shapes, from, shapes.provinces.get(next)!.center);
    const { neighbors, sea = [] } = provinceDef(world, province);
    // The slowest one sets the pace of the piece. Wings do not count while there are others.
    const slow = units.filter((unit) => !isWing(world, unit));
    const paces = (slow.length > 0 ? slow : units).map((unit) =>
      ({ start: unit.covered / neighbors[next]!, step: fighting ? 0 : 1 / ticksPerDay(world) / daysTo(state, world, side, unit.type, province, next) }));
    const heading = headingOf(from, to);
    const isCrossing = slow.length > 0 && sea.includes(next);
    return (part) => {
      const covered = paces.reduce((least, { start, step }) => Math.min(least, start + step * part), 1);
      const share = fighting ? ATTACKING : 0.1 + 0.85 * covered;
      const x = from.x + (to.x - from.x) * share;
      // Whoever leaves the map on one side comes in on the other.
      const { around, width } = shapes;
      const inside = around === null ? x : x < 0 ? x + around : x > width ? x - around : x;
      const atSea = isCrossing && (fighting || (covered > 0.12 && covered < 0.9));
      return { key, side, province, next, units, fighting, atSea, heading, step: 0, at: { x: inside, y: from.y + (to.y - from.y) * share } };
    };
  });
}

/** What shows as one counter: a stand, or several of the same side that are close together on the screen. */
export interface Counter extends Stand {
  /** The stands it is made of. It is where the first of them is, the largest, or a little aside when another counter is there. */
  readonly parts: readonly Stand[];
}

/** From this scale on, pieces keep their size on the screen. Larger ones would cover the land, and tell nobody more. */
const LARGE = 1.9;

/** How much larger pieces are drawn than the map would have them, so that they can still be told apart. Close up they are smaller. */
export const pieceSize = (scale: number): number => (scale > LARGE ? LARGE / scale : Math.min(Math.max((0.9 / scale) ** 0.65, 1), 1.55));

/** Counters gather anew at so many zooms until the map is twice as close. With few of them, dozens of counters would jump at once. */
const STEPS = 12;
/** The step of a zoom: more from farther away. */
const stepOf = (scale: number): number => Math.floor(-STEPS * Math.log2(scale) + 1e-6);
/** A zoom in the middle of a step. */
const scaleOf = (step: number): number => 2 ** (-(step + 0.5) / STEPS);

/** How close together stands have to be for one counter, in map units, at some zooms from close up to far away. In between it grows evenly. */
const REACH: readonly (readonly [scale: number, reach: number])[] = [
  [1.15, 31], [0.92, 40], [0.715, 57], [0.566, 85], [0.412, 120], [0.254, 165], [0.138, 230], [0.08, 290],
];

const FARTHEST = REACH.at(-1)![1];

function reachAt(scale: number): number {
  const next = REACH.findIndex(([zoom]) => scale > zoom);
  if (next === 0) return REACH[0]![1];
  if (next < 0) return REACH.at(-1)![1];
  const [[near, less], [far, more]] = [REACH[next - 1]!, REACH[next]!];
  return less * (more / less) ** (Math.log(near / scale) / Math.log(near / far));
}

/**
 * Who joins whom, for all zooms at once. The largest stay where they are, and each of the others joins the closest larger one
 * of its side that is still there by itself, as soon as the map is far enough away. So two that joined while zooming out never
 * part again.
 */
interface Tree {
  /** The largest first. Of two alike, the key decides. */
  readonly stands: readonly Stand[];
  /** The number of the one that each joins, always a smaller number than its own. */
  readonly into: Int32Array;
  /** And how far away that is. */
  readonly away: Float64Array;
}

function treeOf(list: readonly Stand[]): Tree {
  const stands = list.toSorted((a, b) => b.units.length - a.units.length || (a.key < b.key ? -1 : 1));
  const into = new Int32Array(stands.length);
  const away = new Float64Array(stands.length).fill(Infinity);
  const sides = new Map<string, number[]>();
  stands.forEach(({ side, atSea, at }, i) => {
    const group = `${side} ${atSea}`;
    let larger = sides.get(group);
    if (!larger) sides.set(group, (larger = []));
    // Farther apart than this, two never join.
    let least = FARTHEST;
    for (const other of larger) {
      const { at: spot } = stands[other]!;
      const x = Math.abs(spot.x - at.x);
      if (x >= least) continue;
      // Counters are wider than they are high.
      const y = (spot.y - at.y) * 1.15;
      const far = Math.sqrt(x * x + y * y);
      // One that has joined somebody else by then is no longer there.
      if (far < least && far < away[other]!) [into[i], least] = [other, far];
    }
    if (least < FARTHEST) away[i] = least;
    larger.push(i);
  });
  return { stands, into, away };
}

/** The room that a counter needs for itself, at its natural size, and how far it may go aside for that, as a share of its width. */
const [WIDE, HIGH, ASTRAY] = [35, 41, 0.6];
/** Below this zoom there are only small models and dots, which choose for themselves who has room. */
const CROWDED = 0.46;

interface Spot {
  readonly x: number;
  readonly y: number;
  /** How far aside it goes. */
  dx: number;
  dy: number;
  readonly weight: number;
}

/** Counters that would lie on each other make room, the smaller ones more. Those of allies often stand in the same province. */
function spread(counters: readonly Counter[], scale: number): readonly Counter[] {
  if (scale < CROWDED) return counters;
  const size = pieceSize(scale);
  const [wide, high] = [WIDE * size, HIGH * size];
  const places = counters.map(({ at: { x, y }, units }): Spot => ({ x, y, dx: 0, dy: 0, weight: units.length + 2 }));
  const spots = places.toSorted((a, b) => a.x - b.x || a.y - b.y);
  const most = wide * ASTRAY;
  // Nobody goes farther than allowed, so only these can ever meet.
  const pairs: (readonly [Spot, Spot])[] = [];
  for (let i = 0; i < spots.length; i++) {
    const a = spots[i]!;
    for (let k = i + 1; k < spots.length && spots[k]!.x - a.x < wide + 2 * most; k++) {
      if (Math.abs(spots[k]!.y - a.y) < high + 2 * most) pairs.push([a, spots[k]!]);
    }
  }
  let crowded = true;
  for (let round = 0; round < 6 && crowded; round++) {
    crowded = false;
    for (const pair of pairs) {
      const [a, b] = pair;
      const [x, y] = [b.x + b.dx - a.x - a.dx, b.y + b.dy - a.y - a.dy];
      const [overX, overY] = [wide - Math.abs(x), high - Math.abs(y)];
      if (overX <= 0.01 || overY <= 0.01) continue;
      crowded = true;
      const share = b.weight / (a.weight + b.weight);
      if (overX / wide < overY / high) {
        const push = x < 0 ? -overX : overX;
        a.dx -= push * share;
        b.dx += push * (1 - share);
      } else {
        const push = y < 0 ? -overY : overY;
        a.dy -= push * share;
        b.dy += push * (1 - share);
      }
      for (const spot of pair) {
        const far = Math.hypot(spot.dx, spot.dy);
        if (far > most) [spot.dx, spot.dy] = [(spot.dx * most) / far, (spot.dy * most) / far];
      }
    }
  }
  return counters.map((counter, i) => {
    const { x, y, dx, dy } = places[i]!;
    return dx === 0 && dy === 0 ? counter : { ...counter, at: { x: x + dx, y: y + dy } };
  });
}

const joined = new WeakMap<readonly CampaignUnit[], { readonly lists: readonly (readonly CampaignUnit[])[]; readonly units: readonly CampaignUnit[] }>();

/** The units of some stands. The same list as long as it is the same units, so that others can remember what they found out about them. */
function unitsOf(group: readonly Stand[]): readonly CampaignUnit[] {
  const [{ units: first }] = group as [Stand];
  if (group.length === 1) return first;
  const known = joined.get(first);
  if (known?.lists.length === group.length && group.every(({ units }, i) => units === known.lists[i])) return known.units;
  const units = group.flatMap((stand) => stand.units);
  joined.set(first, { lists: group.map((stand) => stand.units), units });
  return units;
}

function countersAt({ stands, into, away }: Tree, scale: number): readonly Counter[] {
  const reach = reachAt(scale);
  const parts: Stand[][] = [];
  stands.forEach((stand, i) => {
    // Whoever it joins has its parts already, or is a part of somebody itself.
    const group = away[i]! < reach ? parts[into[i]!]! : [];
    group.push(stand);
    parts.push(group);
  });
  const counters = parts.flatMap((group, i): Counter[] => {
    const first = stands[i]!;
    if (group[0] !== first) return [];
    if (group.length === 1) return [{ ...first, parts: group }];
    return [{ ...first, parts: group, units: unitsOf(group), fighting: group.some(({ fighting }) => fighting) }];
  });
  return spread(counters, scale);
}

const gathered = new WeakMap<readonly Stand[], { readonly tree: Tree; readonly steps: Map<number, readonly Counter[]> }>();

/**
 * Gathers the armies that would cover each other. It looks at the whole map and never at the part that shows, so that nothing
 * changes while the map only moves.
 */
export function gather(stands: readonly Stand[], scale: number): readonly Counter[] {
  let known = gathered.get(stands);
  if (!known) gathered.set(stands, (known = { tree: treeOf(stands), steps: new Map() }));
  const step = stepOf(scale);
  let counters = known.steps.get(step);
  if (!counters) known.steps.set(step, (counters = countersAt(known.tree, scaleOf(step))));
  return counters;
}
