import { FULL_ORG, type CampaignState, type CampaignUnit, type RegionDef, type World } from './types';

/** Checks the scenario and sets up the first tick. Throws when the data makes no sense. */
export function createCampaign(world: World, seed = 1): CampaignState {
  const { scenario, rules } = world;
  const { regions, sides, goals, armies, surprised, deadline, troops = {}, aid = [], factions = {}, wars } = scenario;
  const problem = (text: string) => new Error(`Campaign "${scenario.id}": ${text}`);

  for (const [id, region] of Object.entries(regions)) {
    for (const side of [region.home, region.holder ?? region.home]) {
      if (!sides.includes(side)) throw problem(`${id} belongs to unknown side "${side}"`);
    }
    if (!(region.sea ?? []).every((other) => region.neighbors[other])) {
      throw problem(`${id} has a sea lane to a region that is not its neighbor`);
    }
    if (!(region.trains ?? []).every((type) => rules.battle.unitTypes[type])) {
      throw problem(`${id} trains an unknown unit type`);
    }
    if (!rules.battle.terrain[region.terrain]) throw problem(`${id} has unknown terrain "${region.terrain}"`);
    for (const [other, km] of Object.entries(region.neighbors)) {
      if (!(km > 0) || regions[other]?.neighbors[id] !== km) {
        throw problem(`${id} and ${other} disagree on being neighbors`);
      }
    }
  }
  if (!Object.values(goals).flat().every((id) => regions[id])) throw problem('a goal is not on the map');
  const named = [
    ...Object.keys(goals), ...Object.keys(factions), ...wars.flat(), ...aid.map(({ side }) => side),
    ...(deadline ? [deadline.winner] : []), ...(surprised ? [surprised.side] : []),
  ];
  if (!named.every((side) => sides.includes(side))) throw problem('it names a side that is not in it');

  const raised: Record<string, number> = {};
  const units = Object.entries(armies).flatMap(([region, counts]) => {
    const def = regions[region];
    if (!def) throw problem(`an army stands in unknown region "${region}"`);
    const side = def.holder ?? def.home;
    const nation = troops[region] ?? (def.holder ? undefined : def.nation) ?? side;
    return Object.entries(counts).flatMap(([type, count]) =>
      Array.from({ length: count }, () => {
        const unit = newUnit(world, raised, side, nation, type, region);
        const ready = { ...unit, org: FULL_ORG, dug: rules.combat.digDays };
        return surprised?.side === side
          ? { ...ready, hp: Math.min(surprised.hp, unit.hp), org: surprised.org, dug: 0 }
          : ready;
      }),
    );
  });

  return {
    schema: 4,
    scenarioId: scenario.id,
    seed,
    tick: 0,
    owners: Object.fromEntries(Object.entries(regions).map(([id, { home, holder }]) => [id, holder ?? home])),
    factions,
    wars: wars.map(([a, b]) => pairOf(a, b)),
    units,
    groups: [],
    points: Object.fromEntries(sides.map((side) => [side, 0])),
    training: [],
    raised,
    battles: {},
    hexBattle: null,
    winner: null,
  };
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
  if (!def || !rules.speed[type]) throw new Error(`Unknown unit type "${type}"`);
  const key = `${nation} ${type}`;
  const number = (raised[key] ?? 0) + 1;
  raised[key] = number;
  return {
    id: `${nation}-${type}-${number}`, side, nation, type, number, region,
    hp: def.hp, org: FULL_ORG / 3, path: [], covered: 0, dug: 0, group: null, byHand: false,
  };
}

/* ---------- Who is with whom ---------- */

export function pairOf(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

type Relations = Pick<CampaignState, 'factions' | 'wars'>;

const warSets = new WeakMap<readonly string[], ReadonlySet<string>>();

export function areEnemies({ wars }: Relations, a: string, b: string): boolean {
  if (a === b) return false;
  let set = warSets.get(wars);
  if (!set) warSets.set(wars, (set = new Set(wars)));
  return set.has(a < b ? `${a}|${b}` : `${b}|${a}`);
}

/** Whether two sides fight together. They may use each other's regions. */
export function areFriends({ factions }: Relations, a: string, b: string): boolean {
  return a === b || (factions[a] !== undefined && factions[a] === factions[b]);
}

/** Whether a side has won the campaign, by itself or through a friend. */
export function sharesVictory(state: CampaignState, side: string): boolean {
  return state.winner !== null && areFriends(state, side, state.winner);
}

/** Whether a side can go from one region to its neighbor when an enemy holds that. */
export function canInvade({ scenario: { regions, landings } }: World, side: string, from: string, to: string): boolean {
  return !landings || landings.includes(side) || !regions[from]!.sea?.includes(to);
}

/** Whether a side holds all its goals, with the help of its friends. */
export function hasWon(state: Pick<CampaignState, 'owners' | 'factions' | 'wars'>, world: World, side: string): boolean {
  const goals = world.scenario.goals[side] ?? [];
  return goals.length > 0 && goals.every((id) => areFriends(state, side, state.owners[id]!));
}

/* ---------- Regions and units ---------- */

export function regionDef(world: World, id: string): RegionDef {
  const region = world.scenario.regions[id];
  if (!region) throw new Error(`Unknown region "${id}"`);
  return region;
}

const neighborLists = new WeakMap<RegionDef, readonly string[]>();

export function neighborsOf(world: World, id: string): readonly string[] {
  const region = regionDef(world, id);
  let list = neighborLists.get(region);
  if (!list) neighborLists.set(region, (list = Object.keys(region.neighbors)));
  return list;
}

export function armyIn(state: Pick<CampaignState, 'units'>, region: string): CampaignUnit[] {
  return state.units.filter((unit) => unit.region === region);
}

export function isWing({ rules }: World, { type }: Pick<CampaignUnit, 'type'>): boolean {
  return Boolean(rules.battle.unitTypes[type]!.air);
}

/** The units that hold a region: all but the air wings. */
export function onGround<U extends Pick<CampaignUnit, 'type'>>(world: World, units: readonly U[]): U[] {
  return units.filter((unit) => !isWing(world, unit));
}

/* ---------- Time ---------- */

export function ticksPerDay({ rules }: World): number {
  return 24 / rules.hoursPerTick;
}

/** Midnight, UTC, of the day a tick is in. */
function timeOf({ scenario, rules }: World, tick: number): Date {
  return new Date(Date.parse(`${scenario.startDate}T00:00:00Z`) + tick * rules.hoursPerTick * 3_600_000);
}

/** The day a tick is in, as year-month-day. */
export function dayOf(world: World, tick: number): string {
  return timeOf(world, tick).toISOString().slice(0, 10);
}

export function hourOf(world: World, tick: number): number {
  return timeOf(world, tick).getUTCHours();
}

/* ---------- Production ---------- */

/** How much a city gives its present owner in a month. */
export function outputFor(state: Pick<CampaignState, 'owners'>, { scenario, rules }: World, id: string): number {
  const { home, output = 0 } = scenario.regions[id]!;
  return state.owners[id] === home ? output : output * rules.capturedOutput;
}

/** Points a side gets from outside in a month, on this day. */
export function aidFor(world: World, side: string, day: string): number {
  return (world.scenario.aid ?? [])
    .filter((aid) => aid.side === side && aid.from <= day)
    .reduce((sum, { points }) => sum + points, 0);
}

/** What a side gets in a month: from its cities as they are now, and as aid, before upkeep. */
export function grossIncome(state: CampaignState, world: World, side: string): number {
  let sum = aidFor(world, side, dayOf(world, state.tick));
  for (const id in state.owners) if (state.owners[id] === side) sum += outputFor(state, world, id);
  return sum;
}

/** What the army of a side costs in a month. */
export function upkeep(state: CampaignState, { rules }: World, side: string): number {
  const price = state.units.reduce((sum, unit) => sum + (unit.side === side ? rules.battle.unitTypes[unit.type]!.cost : 0), 0);
  return price * rules.upkeep;
}

/** What is left in a month for new units. Never less than nothing: an army is not sent home. */
export function income(state: CampaignState, world: World, side: string): number {
  return Math.max(grossIncome(state, world, side) - upkeep(state, world, side), 0);
}

/** Why a side cannot train this unit here now, or null when it can. */
export function trainingProblem(
  state: CampaignState,
  world: World,
  side: string,
  region: string,
  unitType: string,
): 'notHome' | 'type' | 'busy' | 'points' | null {
  const def = regionDef(world, region);
  if (state.owners[region] !== side || def.home !== side || !def.output) return 'notHome';
  if (def.trains && !def.trains.includes(unitType)) return 'type';
  const busy = state.training.filter((order) => order.region === region).length;
  if (busy >= world.rules.trainLimit) return 'busy';
  if (state.points[side]! < world.rules.battle.unitTypes[unitType]!.cost) return 'points';
  return null;
}

/* ---------- Supply ---------- */

const knownSupply = new WeakMap<object, WeakMap<object, Map<string, ReadonlySet<string>>>>();

/**
 * Regions a side can supply: its own and its friends', joined through such regions to a home city.
 * Remembered until a region changes hands, since it is asked for all the time.
 */
export function suppliedRegions(
  { owners, factions, wars }: Pick<CampaignState, 'owners' | 'factions' | 'wars'>,
  world: World,
  side: string,
): ReadonlySet<string> {
  let byFactions = knownSupply.get(owners);
  if (!byFactions) knownSupply.set(owners, (byFactions = new WeakMap()));
  let bySide = byFactions.get(factions);
  if (!bySide) byFactions.set(factions, (bySide = new Map()));
  const key = factions[side] ?? side;
  let supplied = bySide.get(key);
  if (supplied) return supplied;

  const friends = { factions, wars };
  const { regions } = world.scenario;
  const queue = Object.keys(owners).filter((id) => {
    const { home, output = 0 } = regions[id]!;
    return output > 0 && areFriends(friends, owners[id]!, side) && areFriends(friends, home, side);
  });
  const found = new Set(queue);
  for (const id of queue) {
    for (const next of neighborsOf(world, id)) {
      if (found.has(next) || !areFriends(friends, owners[next]!, side)) continue;
      found.add(next);
      queue.push(next);
    }
  }
  bySide.set(key, (supplied = found));
  return supplied;
}
