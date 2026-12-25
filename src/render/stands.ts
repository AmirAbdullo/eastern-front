import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { daysTo } from '../core/campaign/route';
import { areEnemies, isWing, neighborsOf, provinceDef, ticksPerDay } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { seenFrom, type WorldShapes } from './regionShapes';

/** Units that show as one piece on the map: those of one side in one province that go the same way. */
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

/** Where every army is drawn. `part` is how much of the next tick has passed, so that marches look smooth. */
export function standsOf(state: CampaignState, world: World, shapes: WorldShapes, part = 0): Stand[] {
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
    const fighting = next !== null && state.battles[next] !== undefined && areEnemies(state, side, state.holders[next]!);
    if (next === null) {
      const before = waiting.get(province) ?? 0;
      waiting.set(province, before + 1);
      const heading = enemyWay(state, world, shapes, province, side);
      return { key, side, province, next, units, fighting, atSea: false, heading, step: 0, at: { x: from.x + ASIDE.x * before, y: from.y + ASIDE.y * before } };
    }
    const to = seenFrom(shapes, from, shapes.provinces.get(next)!.center);
    // The slowest one sets the pace of the piece. Wings do not count while there are others.
    const slow = units.filter((unit) => !isWing(world, unit));
    const covered = Math.min(...(slow.length > 0 ? slow : units).map((unit) => {
      const way = provinceDef(world, province).neighbors[next]!;
      const step = part / ticksPerDay(world) / daysTo(state, world, side, unit.type, province, next);
      return Math.min(unit.covered / way + (fighting ? 0 : step), 1);
    }));
    const share = fighting ? ATTACKING : 0.1 + 0.85 * covered;
    const x = from.x + (to.x - from.x) * share;
    // Whoever leaves the map on one side comes in on the other.
    const { around, width } = shapes;
    const inside = around === null ? x : x < 0 ? x + around : x > width ? x - around : x;
    const atSea = slow.length > 0 && (provinceDef(world, province).sea ?? []).includes(next) && (fighting || (covered > 0.12 && covered < 0.9));
    return { key, side, province, next, units, fighting, atSea, heading: headingOf(from, to), step: 0, at: { x: inside, y: from.y + (to.y - from.y) * share } };
  });
}
