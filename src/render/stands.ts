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
 * How close together stands have to be for one counter, in map units by zoom. It only grows while zooming out, so that two
 * counters join once and do not part again.
 */
const REACH: readonly (readonly [scale: number, reach: number])[] = [[0.08, 290], [0.13, 260], [0.25, 176], [0.46, 118], [0.7, 66], [0.9, 40], [1.4, 31]];

function reachAt(scale: number): number {
  const i = REACH.findIndex(([at]) => at >= scale);
  if (i < 1) return REACH.at(i)![1];
  const [[a, from], [b, to]] = [REACH[i - 1]!, REACH[i]!];
  return from * (to / from) ** (Math.log(scale / a) / Math.log(b / a));
}

const gathered = new WeakMap<readonly Stand[], { scale: number; counters: readonly Counter[] }>();

/**
 * Gathers the armies that would cover each other. It looks at the whole map and never at the part that shows, so that nothing
 * changes while the map only moves. The largest army stays where it is, and the smaller ones of its side around it join.
 */
export function gather(stands: readonly Stand[], scale: number): readonly Counter[] {
  const known = gathered.get(stands);
  if (known?.scale === scale) return known.counters;
  const reach = reachAt(scale);
  const bySide = new Map<string, { first: Stand; parts: Stand[] }[]>();
  for (const stand of stands.toSorted((a, b) => b.units.length - a.units.length || (a.key < b.key ? -1 : 1))) {
    let groups = bySide.get(stand.side);
    if (!groups) bySide.set(stand.side, (groups = []));
    let closest: { first: Stand; parts: Stand[] } | null = null;
    let least = reach;
    for (const group of groups) {
      const x = Math.abs(group.first.at.x - stand.at.x);
      if (x >= least || group.first.atSea !== stand.atSea) continue;
      // Counters are wider than they are high.
      const away = Math.hypot(x, (group.first.at.y - stand.at.y) * 1.15);
      if (away < least) [closest, least] = [group, away];
    }
    if (closest) closest.parts.push(stand);
    else groups.push({ first: stand, parts: [stand] });
  }
  const counters = [...bySide.values()].flat().map(({ first, parts }): Counter => ({
    ...first, parts, units: parts.length === 1 ? first.units : parts.flatMap(({ units }) => units), fighting: parts.some(({ fighting }) => fighting),
  }));
  gathered.set(stands, { scale, counters });
  return counters;
}
