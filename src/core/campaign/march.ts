import type { CampaignState, CampaignUnit, World } from './types';
import { areEnemies, armyIn, canInvade, fitsIn, isWing, onGround } from './world';

export interface MarchTarget {
  readonly region: string;
  readonly cost: number;
  /** All regions on the way, from the start up to this one. */
  readonly path: readonly string[];
  /** False when the region has no room left: the units can only pass through. */
  readonly canStop: boolean;
}

/**
 * Everywhere these units of one army can march together, start included. They go as far as the
 * slowest one. Armies march through their own regions and through empty enemy ones, which they take.
 * The regions of a partner are closed to them. Wings without an army stay over their own regions.
 */
export function marchReach(
  state: CampaignState,
  world: World,
  units: readonly CampaignUnit[],
): Map<string, MarchTarget> {
  const { scenario, rules } = world;
  const reach = new Map<string, MarchTarget>();
  const first = units[0];
  if (!first) return reach;
  const allowance = Math.min(...units.map((unit) => unit.movesLeft));
  const armies = new Map<string, CampaignUnit[]>();
  for (const unit of state.units) {
    const army = armies.get(unit.region);
    if (army) army.push(unit);
    else armies.set(unit.region, [unit]);
  }
  const canTake = onGround(world, units).length > 0;

  const queue: MarchTarget[] = [
    { region: first.region, cost: 0, path: [first.region], canStop: true },
  ];
  while (queue.length > 0) {
    // The cheapest first. Regions are few, so a sorted queue is not worth it.
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i]!.cost < queue[best]!.cost) best = i;
    const [here] = queue.splice(best, 1) as [MarchTarget];
    if (reach.has(here.region)) continue;
    reach.set(here.region, here);
    const { neighbors, sea } = scenario.regions[here.region]!;
    for (const next of neighbors) {
      const owner = state.owners[next]!;
      const own = owner === first.side;
      if (reach.has(next)) continue;
      const standing = armies.get(next) ?? [];
      const open = areEnemies(world, first.side, owner) && canInvade(world, first.side, here.region, next);
      // Wings alone do not hold a region: they leave when an army comes.
      if (!own && (!canTake || !open || standing.some((unit) => !isWing(world, unit)))) continue;
      const land = own ? rules.enterOwn : rules.enterEnemy;
      const cost = here.cost + (sea?.includes(next) ? rules.enterSea : land);
      if (cost > allowance) continue;
      queue.push({
        region: next,
        cost,
        path: [...here.path, next],
        canStop: !own || fitsIn(world, [...standing, ...units]),
      });
    }
  }
  return reach;
}

/** Neighboring regions with an enemy army that these units can attack now. */
export function attackTargets(
  state: CampaignState,
  world: World,
  units: readonly CampaignUnit[],
): string[] {
  const { scenario, rules } = world;
  const first = units[0];
  if (!first || state.winner || onGround(world, units).length === 0) return [];
  if (units.some((unit) => unit.movesLeft < rules.enterEnemy)) return [];
  return scenario.regions[first.region]!.neighbors.filter(
    (id) =>
      areEnemies(world, first.side, state.owners[id]!) &&
      canInvade(world, first.side, first.region, id) &&
      onGround(world, armyIn(state, id)).length > 0,
  );
}

/** True while the unit can still march or attack this turn. */
export function canOrder(state: CampaignState, world: World, unit: CampaignUnit): boolean {
  if (state.winner || unit.movesLeft === 0) return false;
  return (
    attackTargets(state, world, [unit]).length > 0 || marchReach(state, world, [unit]).size > 1
  );
}
