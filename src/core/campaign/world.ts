import type { CampaignState, CampaignUnit, RegionDef, World } from './types';

/** Checks the scenario and sets up the first turn. Throws when the data makes no sense. */
export function createCampaign(world: World, seed = 1): CampaignState {
  const { scenario, rules } = world;
  const { regions, sides, goals, armies, surprised, partners = [], deadline, troops = {}, aid = [] } = scenario;
  const problem = (text: string) => new Error(`Campaign "${scenario.id}": ${text}`);

  for (const [id, region] of Object.entries(regions)) {
    for (const side of [region.home, region.holder ?? region.home]) {
      if (!sides.includes(side)) throw problem(`${id} belongs to unknown side "${side}"`);
    }
    if (!(region.sea ?? []).every((other) => region.neighbors.includes(other))) {
      throw problem(`${id} has a sea lane to a region that is not its neighbor`);
    }
    if (!(region.trains ?? []).every((type) => rules.battle.unitTypes[type])) {
      throw problem(`${id} trains an unknown unit type`);
    }
    if (!rules.battle.terrain[region.terrain]) throw problem(`${id} has unknown terrain "${region.terrain}"`);
    for (const other of region.neighbors) {
      if (!regions[other]?.neighbors.includes(id)) throw problem(`${id} and ${other} disagree on being neighbors`);
    }
  }
  for (const side of sides) {
    const wanted = goals[side] ?? [];
    const canWin = wanted.length > 0 || deadline?.winner === side;
    if (!canWin || !wanted.every((id) => regions[id])) throw problem(`${side} has no goal on the map`);
  }
  if (![...partners, ...aid.map(({ side }) => side), ...(deadline ? [deadline.winner] : [])].every((side) => sides.includes(side))) {
    throw problem('it names a side that is not in it');
  }

  const raised: Record<string, number> = {};
  const units = Object.entries(armies).flatMap(([region, counts]) => {
    const def = regions[region];
    if (!def) throw problem(`an army stands in unknown region "${region}"`);
    const side = def.holder ?? def.home;
    const nation = troops[region] ?? (def.holder ? undefined : def.nation) ?? side;
    const army = Object.entries(counts).flatMap(([type, count]) =>
      Array.from({ length: count }, () => {
        const unit = newUnit(world, raised, side, nation, type, region);
        return {
          ...unit,
          hp: surprised?.side === side ? Math.min(surprised.hp, unit.hp) : unit.hp,
          movesLeft: marchPoints(world, unit, 1),
        };
      }),
    );
    if (!fitsIn(world, army)) throw problem(`the army in ${region} is too big`);
    return army;
  });

  const owners = Object.fromEntries(Object.entries(regions).map(([id, { home, holder }]) => [id, holder ?? home]));
  const points = Object.fromEntries(sides.map((side) => [side, 0]));
  const state: CampaignState = {
    schema: 2,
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
  nation: string,
  type: string,
  region: string,
): CampaignUnit {
  const def = rules.battle.unitTypes[type];
  const movesLeft = rules.movement[type];
  if (!def || movesLeft === undefined) throw new Error(`Unknown unit type "${type}"`);
  const key = `${nation} ${type}`;
  const number = (raised[key] ?? 0) + 1;
  raised[key] = number;
  return { id: `${nation}-${type}-${number}`, side, nation, type, number, region, hp: def.hp, movesLeft };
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

export function areEnemies({ scenario: { partners = [] } }: World, a: string, b: string): boolean {
  return a !== b && !(partners.includes(a) && partners.includes(b));
}

/** Whether a side has won the campaign, by itself or through a partner. */
export function sharesVictory(state: CampaignState, world: World, side: string): boolean {
  return state.winner !== null && !areEnemies(world, side, state.winner);
}

/** Whether a side can go from one region to its neighbor when an enemy holds that. */
export function canInvade({ scenario: { regions, landings } }: World, side: string, from: string, to: string): boolean {
  return !landings || landings.includes(side) || !regions[from]!.sea?.includes(to);
}

/** Whether a side holds all its goals, with the help of its partners. */
export function hasWon(owners: CampaignState['owners'], world: World, side: string): boolean {
  const goals = world.scenario.goals[side]!;
  return goals.length > 0 && goals.every((id) => !areEnemies(world, side, owners[id]!));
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

export function isWing({ rules }: World, { type }: Pick<CampaignUnit, 'type'>): boolean {
  return Boolean(rules.battle.unitTypes[type]!.air);
}

/** The units that hold a region: all but the air wings. */
export function onGround<U extends Pick<CampaignUnit, 'type'>>(world: World, units: readonly U[]): U[] {
  return units.filter((unit) => !isWing(world, unit));
}

/** Whether one region can hold all these units. */
export function fitsIn(world: World, units: readonly Pick<CampaignUnit, 'type'>[]): boolean {
  const ground = onGround(world, units).length;
  return ground <= world.rules.stackLimit && units.length - ground <= world.rules.wingLimit;
}

/** How much a city gives its present owner each turn. */
export function outputFor(state: CampaignState, { scenario, rules }: World, id: string): number {
  const { home, output = 0 } = scenario.regions[id]!;
  return state.owners[id] === home ? output : Math.floor(output * rules.capturedOutput);
}

/** The first day of a turn, as year-month-day. */
export function dayOf({ scenario: { startDate, daysPerTurn } }: World, turn: number): string {
  const day = new Date(`${startDate}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + (turn - 1) * daysPerTurn);
  return day.toISOString().slice(0, 10);
}

/** Points a side gets from outside in this turn. */
export function aidFor(world: World, side: string, turn: number): number {
  const today = dayOf(world, turn);
  return (world.scenario.aid ?? [])
    .filter((aid) => aid.side === side && aid.from <= today)
    .reduce((sum, { points }) => sum + points, 0);
}

/** What a side gets at the start of a turn: from its cities as they are now, and as aid. */
export function income(state: CampaignState, world: World, side: string, turn = state.turn): number {
  return Object.keys(state.owners)
    .filter((id) => state.owners[id] === side)
    .reduce((sum, id) => sum + outputFor(state, world, id), aidFor(world, side, turn));
}

/** Regions a side can supply: its own, joined through its own regions to a home city. */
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

/** Free places in a region for units like this one, counting those in training there. */
export function roomIn(state: CampaignState, world: World, region: string, type: string): number {
  const wing = isWing(world, { type });
  const coming = state.training
    .filter((order) => order.region === region)
    .map(({ unitType }) => ({ type: unitType }));
  const alike = [...armyIn(state, region), ...coming].filter((unit) => isWing(world, unit) === wing);
  return (wing ? world.rules.wingLimit : world.rules.stackLimit) - alike.length;
}

/** Why a side cannot train this unit here now, or null when it can. */
export function trainingProblem(
  state: CampaignState,
  world: World,
  side: string,
  region: string,
  unitType: string,
): 'notHome' | 'type' | 'busy' | 'full' | 'points' | null {
  const def = regionDef(world, region);
  if (state.owners[region] !== side || def.home !== side || !def.output) return 'notHome';
  if (def.trains && !def.trains.includes(unitType)) return 'type';
  const busy = state.training.filter((order) => order.region === region).length;
  if (busy >= world.rules.trainLimit) return 'busy';
  if (roomIn(state, world, region, unitType) <= 0) return 'full';
  if (state.points[side]! < world.rules.battle.unitTypes[unitType]!.cost) return 'points';
  return null;
}
