import type { CampaignState, CampaignUnit, RegionDef, World } from './types';

/** Checks the scenario and sets up the first turn. Throws when the data makes no sense. */
export function createCampaign(world: World, seed = 1): CampaignState {
  const { scenario, rules } = world;
  const { regions, sides, goals, armies, surprised } = scenario;
  const problem = (text: string) => new Error(`Campaign "${scenario.id}": ${text}`);

  for (const [id, region] of Object.entries(regions)) {
    if (!sides.includes(region.home)) throw problem(`${id} belongs to unknown side "${region.home}"`);
    if (!rules.battle.terrain[region.terrain]) throw problem(`${id} has unknown terrain "${region.terrain}"`);
    for (const other of region.neighbors) {
      if (!regions[other]?.neighbors.includes(id)) throw problem(`${id} and ${other} disagree on being neighbors`);
    }
  }
  for (const side of sides) {
    if (!regions[goals[side] ?? '']) throw problem(`${side} has no goal on the map`);
  }

  const raised: Record<string, number> = {};
  const units = Object.entries(armies).flatMap(([region, counts]) => {
    const side = regions[region]?.home;
    if (!side) throw problem(`an army stands in unknown region "${region}"`);
    const army = Object.entries(counts).flatMap(([type, count]) =>
      Array.from({ length: count }, () => {
        const unit = newUnit(world, raised, side, type, region);
        return {
          ...unit,
          hp: surprised?.side === side ? Math.min(surprised.hp, unit.hp) : unit.hp,
          movesLeft: marchPoints(world, unit, 1),
        };
      }),
    );
    if (army.length > rules.stackLimit) throw problem(`the army in ${region} is too big`);
    return army;
  });

  const owners = Object.fromEntries(Object.entries(regions).map(([id, { home }]) => [id, home]));
  const points = Object.fromEntries(sides.map((side) => [side, 0]));
  const state: CampaignState = {
    schema: 1,
    scenarioId: scenario.id,
    seed,
    turn: 1,
    sides,
    activeSide: sides[0]!,
    owners,
    units,
    points,
    training: [],
    raised,
    battle: null,
    winner: null,
  };
  return { ...state, points: { ...points, [sides[0]!]: income(state, world, sides[0]!) } };
}

/** A fresh unit. Counts it in `raised`, which the caller owns. */
export function newUnit(
  { rules }: World,
  raised: Record<string, number>,
  side: string,
  type: string,
  region: string,
): CampaignUnit {
  const def = rules.battle.unitTypes[type];
  const movesLeft = rules.movement[type];
  if (!def || movesLeft === undefined) throw new Error(`Unknown unit type "${type}"`);
  const key = `${side} ${type}`;
  const number = (raised[key] ?? 0) + 1;
  raised[key] = number;
  return { id: `${side}-${type}-${number}`, side, type, number, region, hp: def.hp, movesLeft };
}

/** March points a unit gets at the start of a turn. */
export function marchPoints(
  { scenario: { surprised }, rules }: World,
  { type, side }: Pick<CampaignUnit, 'type' | 'side'>,
  turn: number,
): number {
  const full = rules.movement[type]!;
  const slow = surprised?.side === side && turn <= surprised.turns;
  return slow ? Math.min(full, surprised.movement) : full;
}

export function regionDef(world: World, id: string): RegionDef {
  const region = world.scenario.regions[id];
  if (!region) throw new Error(`Unknown region "${id}"`);
  return region;
}

/** The army in a region. All its units are on one side, because armies never share a region. */
export function armyIn(state: CampaignState, region: string): CampaignUnit[] {
  return state.units.filter((unit) => unit.region === region);
}

/** How much a city gives its present owner each turn. */
export function outputFor(state: CampaignState, { scenario, rules }: World, id: string): number {
  const { home, output = 0 } = scenario.regions[id]!;
  return state.owners[id] === home ? output : Math.floor(output * rules.capturedOutput);
}

export function income(state: CampaignState, world: World, side: string): number {
  return Object.keys(state.owners)
    .filter((id) => state.owners[id] === side)
    .reduce((sum, id) => sum + outputFor(state, world, id), 0);
}

/** Regions a side can supply: its own, joined through its own regions to a city it started with. */
export function suppliedRegions(
  owners: CampaignState['owners'],
  { scenario }: World,
  side: string,
): Set<string> {
  const queue = Object.keys(owners).filter((id) => {
    const { home, output = 0 } = scenario.regions[id]!;
    return owners[id] === side && home === side && output > 0;
  });
  const supplied = new Set(queue);
  for (const id of queue) {
    for (const next of scenario.regions[id]!.neighbors) {
      if (owners[next] !== side || supplied.has(next)) continue;
      supplied.add(next);
      queue.push(next);
    }
  }
  return supplied;
}

/** Free places in a region, counting units in training there. */
export function roomIn(state: CampaignState, { rules }: World, region: string): number {
  const coming = state.training.filter((order) => order.region === region).length;
  return rules.stackLimit - armyIn(state, region).length - coming;
}

/** Why a side cannot train this unit here now, or null when it can. */
export function trainingProblem(
  state: CampaignState,
  world: World,
  side: string,
  region: string,
  unitType: string,
): 'notHome' | 'busy' | 'full' | 'points' | null {
  const def = regionDef(world, region);
  if (state.owners[region] !== side || def.home !== side || !def.output) return 'notHome';
  const busy = state.training.filter((order) => order.region === region).length;
  if (busy >= world.rules.trainLimit) return 'busy';
  if (roomIn(state, world, region) <= 0) return 'full';
  if (state.points[side]! < world.rules.battle.unitTypes[unitType]!.cost) return 'points';
  return null;
}
