import type { CampaignState, World } from './types';
import { boost } from './focus';
import { areEnemies, areFriends, canInvade, neighborsOf, regionDef } from './world';

/** A region the enemy holds counts as this many times as far, so that armies prefer their own roads. */
const ENEMY_DETOUR = 2.5;
const GUARDED_DETOUR = 4;

type Holdings = Pick<CampaignState, 'owners' | 'factions' | 'wars'>;

/** Whether units of a side can go from a region into the next one, fighting if need be. */
export function canEnter(state: Holdings, world: World, side: string, from: string, to: string): boolean {
  const owner = state.owners[to]!;
  if (areFriends(state, side, owner)) return true;
  return areEnemies(state, side, owner) && canInvade(world, side, from, to);
}

/**
 * The best way for units of a side: over friendly ground, and through the enemy where that is much
 * shorter. Without the starting region. Null when there is no way. Wings only cross friendly ground.
 */
export function findRoute(
  state: Holdings,
  world: World,
  side: string,
  from: string,
  to: string,
  { wings = false, guarded }: { wings?: boolean; guarded?: (region: string) => boolean } = {},
): string[] | null {
  if (from === to) return [];
  const best = new Map([[from, 0]]);
  const before = new Map<string, string>();
  const open = new Set([from]);
  while (open.size > 0) {
    let here = '';
    let cost = Infinity;
    for (const id of open) {
      const known = best.get(id)!;
      if (known < cost) [here, cost] = [id, known];
    }
    if (here === to) break;
    open.delete(here);
    const { neighbors, sea } = regionDef(world, here);
    for (const next of neighborsOf(world, here)) {
      const friendly = areFriends(state, side, state.owners[next]!);
      if (!friendly && (wings || !canEnter(state, world, side, here, next))) continue;
      const detour = friendly ? 1 : guarded?.(next) && next !== to ? GUARDED_DETOUR : ENEMY_DETOUR;
      const total = cost + neighbors[next]! * detour * (sea?.includes(next) ? 1.5 : 1);
      if (total >= (best.get(next) ?? Infinity)) continue;
      best.set(next, total);
      before.set(next, here);
      open.add(next);
    }
  }
  if (!before.has(to)) return null;
  const route = [to];
  for (let at = before.get(to)!; at !== from; at = before.get(at)!) route.unshift(at);
  return route;
}

const fields = new WeakMap<World['scenario'], Map<string, ReadonlyMap<string, number>>>();

/** Steps from every region to the closest of some others, whoever holds what. Remembered per goal. */
export function stepsTo(world: World, goals: readonly string[]): ReadonlyMap<string, number> {
  let known = fields.get(world.scenario);
  if (!known) fields.set(world.scenario, (known = new Map()));
  const key = goals.join();
  let steps = known.get(key);
  if (!steps) {
    const found = new Map(goals.map((id) => [id, 0]));
    for (const [id, distance] of found) {
      for (const next of neighborsOf(world, id)) if (!found.has(next)) found.set(next, distance + 1);
    }
    known.set(key, (steps = found));
    if (known.size > 2000) known.clear();
  }
  return steps;
}

/** The time from the middle of a region to the next one, in days, at a speed in kilometers a day. */
export function daysTo(state: Holdings & Pick<CampaignState, 'focus'>, world: World, side: string, type: string, from: string, to: string): number {
  const { neighbors, sea } = regionDef(world, from);
  const { rules } = world;
  let speed = rules.speed[type]! * boost(state, world, side, 'speed', type);
  if (sea?.includes(to) && !rules.battle.unitTypes[type]!.air) speed = rules.seaSpeed;
  if (!areFriends(state, side, state.owners[to]!)) speed *= rules.enemyGround;
  return neighbors[to]! / speed;
}
