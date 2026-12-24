import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { daysTo } from '../core/campaign/route';
import { areEnemies, isWing, regionDef, ticksPerDay } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { seenFrom, type WorldShapes } from './regionShapes';

/** Units that show as one piece on the map: those of one side in one region that go the same way. */
export interface Stand {
  readonly key: string;
  readonly side: string;
  readonly region: string;
  /** The region they are on their way to, or null for those that stay. */
  readonly next: string | null;
  readonly units: readonly CampaignUnit[];
  readonly at: Point;
  readonly fighting: boolean;
}

/** How far toward the enemy an attacking army is drawn, as a share of the way. */
const ATTACKING = 0.3;
/** A second army in the same region stands next to the first one. */
const ASIDE: Point = { x: 30, y: 17 };

/** Where every army is drawn. `part` is how much of the next tick has passed, so that marches look smooth. */
export function standsOf(state: CampaignState, world: World, shapes: WorldShapes, part = 0): Stand[] {
  const groups = new Map<string, CampaignUnit[]>();
  for (const unit of state.units) {
    const key = `${unit.region} ${unit.side} ${unit.path[0] ?? ''}`;
    const group = groups.get(key);
    if (group) group.push(unit);
    else groups.set(key, [unit]);
  }
  const waiting = new Map<string, number>();
  return [...groups].map(([key, units]) => {
    const [first] = units as [CampaignUnit];
    const { region, side } = first;
    const next = first.path[0] ?? null;
    const from = shapes.regions.get(region)!.center;
    const fighting = next !== null && state.battles[next] !== undefined && areEnemies(state, side, state.owners[next]!);
    if (next === null) {
      const before = waiting.get(region) ?? 0;
      waiting.set(region, before + 1);
      return { key, side, region, next, units, fighting, at: { x: from.x + ASIDE.x * before, y: from.y + ASIDE.y * before } };
    }
    const to = seenFrom(shapes, from, shapes.regions.get(next)!.center);
    // The slowest one sets the pace of the piece. Wings do not count while there are others.
    const slow = units.filter((unit) => !isWing(world, unit));
    const covered = Math.min(...(slow.length > 0 ? slow : units).map((unit) => {
      const way = regionDef(world, region).neighbors[next]!;
      const step = part / ticksPerDay(world) / daysTo(state, world, side, unit.type, region, next);
      return Math.min(unit.covered / way + (fighting ? 0 : step), 1);
    }));
    const share = fighting ? ATTACKING : 0.1 + 0.85 * covered;
    const x = from.x + (to.x - from.x) * share;
    // Whoever leaves the map on one side comes in on the other.
    const { around, width } = shapes;
    const inside = around === null ? x : x < 0 ? x + around : x > width ? x - around : x;
    return { key, side, region, next, units, fighting, at: { x: inside, y: from.y + (to.y - from.y) * share } };
  });
}
