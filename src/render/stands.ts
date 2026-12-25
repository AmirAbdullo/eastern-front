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
  /** The stands it is made of. It is where the first of them is, the largest. */
  readonly parts: readonly Stand[];
}

/**
 * How close together stands have to be for one counter, in map units: more with every level, each for the zooms below its own.
 * Every level joins whole counters of the one before, so that two armies that joined while zooming out do not part again.
 */
const LEVELS: readonly (readonly [below: number, reach: number])[] = [
  [Infinity, 31], [1.05, 40], [0.8, 57], [0.64, 85], [0.5, 120], [0.34, 165], [0.19, 230], [0.1, 290],
];

interface Group {
  readonly first: Stand;
  readonly parts: readonly Stand[];
  /** How many units it has. */
  readonly size: number;
}

/** The largest groups stay where they are, and the smaller ones of their side around them join. Of two alike, the first in the list counts as larger. */
function join(groups: readonly Group[], reach: number): Group[] {
  const all: (Group & { parts: Stand[]; size: number })[] = [];
  const bySide = new Map<string, typeof all>();
  for (const { first, parts, size } of groups.toSorted((a, b) => b.size - a.size)) {
    const { side, at, atSea } = first;
    let larger = bySide.get(side);
    if (!larger) bySide.set(side, (larger = []));
    let closest: (typeof all)[number] | null = null;
    let least = reach;
    for (const group of larger) {
      const x = Math.abs(group.first.at.x - at.x);
      if (x >= least || group.first.atSea !== atSea) continue;
      // Counters are wider than they are high.
      const y = (group.first.at.y - at.y) * 1.15;
      const away = Math.sqrt(x * x + y * y);
      if (away < least) [closest, least] = [group, away];
    }
    if (closest) {
      closest.parts.push(...parts);
      closest.size += size;
      continue;
    }
    const group = { first, parts: [...parts], size };
    larger.push(group);
    all.push(group);
  }
  return all;
}

const counterOf = ({ first, parts }: Group): Counter => ({
  ...first, parts, units: parts.length === 1 ? first.units : parts.flatMap(({ units }) => units), fighting: parts.some(({ fighting }) => fighting),
});

const gathered = new WeakMap<readonly Stand[], { groups: readonly Group[]; counters?: readonly Counter[] }[]>();

/**
 * Gathers the armies that would cover each other. It looks at the whole map and never at the part that shows, so that nothing
 * changes while the map only moves.
 */
export function gather(stands: readonly Stand[], scale: number): readonly Counter[] {
  let levels = gathered.get(stands);
  if (!levels) gathered.set(stands, (levels = []));
  const level = LEVELS.findLastIndex(([below]) => scale < below);
  while (levels.length <= level) {
    const closer = levels.at(-1)?.groups ?? stands.toSorted((a, b) => (a.key < b.key ? -1 : 1)).map((first): Group => ({ first, parts: [first], size: first.units.length }));
    levels.push({ groups: join(closer, LEVELS[levels.length]![1]) });
  }
  const known = levels[level]!;
  return (known.counters ??= known.groups.map(counterOf));
}
