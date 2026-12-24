import type { CampaignState, CampaignUnit, World } from './types';
import { armyIn } from './world';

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
 */
export function marchReach(
  state: CampaignState,
  { scenario, rules }: World,
  units: readonly CampaignUnit[],
): Map<string, MarchTarget> {
  const reach = new Map<string, MarchTarget>();
  const first = units[0];
  if (!first) return reach;
  const allowance = Math.min(...units.map((unit) => unit.movesLeft));
  const count = new Map<string, number>();
  for (const { region } of state.units) count.set(region, (count.get(region) ?? 0) + 1);

  const open: MarchTarget[] = [
    { region: first.region, cost: 0, path: [first.region], canStop: true },
  ];
  while (open.length > 0) {
    // The cheapest first. Regions are few, so a sorted queue is not worth it.
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i]!.cost < open[best]!.cost) best = i;
    const [here] = open.splice(best, 1) as [MarchTarget];
    if (reach.has(here.region)) continue;
    reach.set(here.region, here);
    for (const next of scenario.regions[here.region]!.neighbors) {
      const own = state.owners[next] === first.side;
      const standing = count.get(next) ?? 0;
      if (reach.has(next) || (!own && standing > 0)) continue;
      const cost = here.cost + (own ? rules.enterOwn : rules.enterEnemy);
      if (cost > allowance) continue;
      open.push({
        region: next,
        cost,
        path: [...here.path, next],
        canStop: standing + units.length <= rules.stackLimit,
      });
    }
  }
  return reach;
}

/** Neighboring regions with an enemy army that these units can attack now. */
export function attackTargets(
  state: CampaignState,
  { scenario, rules }: World,
  units: readonly CampaignUnit[],
): string[] {
  const first = units[0];
  if (!first || state.winner) return [];
  if (units.some((unit) => unit.movesLeft < rules.enterEnemy)) return [];
  return scenario.regions[first.region]!.neighbors.filter(
    (id) => state.owners[id] !== first.side && armyIn(state, id).length > 0,
  );
}

/** True while the unit can still march or attack this turn. */
export function canOrder(state: CampaignState, world: World, unit: CampaignUnit): boolean {
  if (state.winner || unit.movesLeft === 0) return false;
  return (
    attackTargets(state, world, [unit]).length > 0 || marchReach(state, world, [unit]).size > 1
  );
}
