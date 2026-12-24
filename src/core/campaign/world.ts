import { hasFor, needsOf, startIndustry } from './industry';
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
    if (!(region.strait ?? []).every((other) => region.sea?.includes(other))) throw problem(`${id} has a strait that is no sea lane`);
    if (!(region.trains ?? []).every((type) => rules.battle.unitTypes[type])) {
      throw problem(`${id} trains an unknown unit type`);
    }
    if (!rules.battle.terrain[region.terrain]) throw problem(`${id} has unknown terrain "${region.terrain}"`);
    if (!Object.keys(region.resources ?? {}).every((kind) => rules.industry.resources.includes(kind))) {
      throw problem(`${id} has an unknown resource`);
    }
    for (const [other, km] of Object.entries(region.neighbors)) {
      if (!(km > 0) || regions[other]?.neighbors[id] !== km) {
        throw problem(`${id} and ${other} disagree on being neighbors`);
      }
    }
  }
  const { victory = {}, capitals = {} } = scenario;
  if (![...Object.values(goals).flat(), ...Object.values(victory).flat(), ...Object.values(capitals)].every((id) => regions[id])) throw problem('a goal is not on the map');
  const named = [
    ...Object.keys(goals), ...Object.keys(factions), ...wars.flat(), ...aid.map(({ side }) => side),
    ...Object.keys(scenario.focuses ?? {}), ...Object.keys(scenario.capitals ?? {}), ...Object.entries(scenario.followers ?? {}).flat(),
    ...(scenario.guarantees ?? []).flat(), ...(deadline?.winner ? [deadline.winner] : []), ...(scenario.majors ?? []),
    ...Object.keys(scenario.ideologies ?? {}), ...Object.keys(scenario.men ?? {}), ...Object.keys(scenario.skill ?? {}), ...(scenario.landings ?? []), ...(surprised ? [surprised.side] : []),
  ];
  if (!named.every((side) => sides.includes(side))) throw problem('it names a side that is not in it');

  for (const { tree, done = [] } of Object.values(scenario.focuses ?? {})) {
    if (!done.every((id) => rules.focuses[tree]?.[id])) throw problem(`"${tree}" lacks a focus that is done`);
  }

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

  const base = {
    owners: Object.fromEntries(Object.entries(regions).map(([id, { home, holder }]) => [id, holder ?? home])),
    factories: Object.fromEntries(Object.entries(regions).flatMap(([id, def]) => (def.factories ? [[id, def.factories]] : []))),
    homes: Object.fromEntries(Object.entries(regions).map(([id, { home }]) => [id, home])),
    factions,
    guarantees: (scenario.guarantees ?? []).map(([a, b]) => `${a}|${b}`),
    wars: wars.map(([a, b]) => pairOf(a, b)),
    fallen: scenario.surrender ? sides.filter((side) => {
      const { home, holder = home } = regions[capitals[side] ?? ''] ?? { home: side };
      return holder !== side && wars.some((pair) => pair.includes(side) && pair.includes(holder));
    }) : [],
    caught: surprised ? { [surprised.side]: surprised.until } : {},
    focus: Object.fromEntries(sides.map((side) => [side, { done: [...(scenario.focuses?.[side]?.done ?? [])], current: null, days: 0 }])),
  };
  return {
    schema: 7,
    scenarioId: scenario.id,
    seed,
    tick: 0,
    ...base,
    units,
    groups: [],
    industry: Object.fromEntries(sides.map((side) => [side, startIndustry(base, world, side)])),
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
export function sharesVictory(state: CampaignState, world: World, side: string): boolean {
  if (state.winner === null) return false;
  return areFriends(state, side, state.winner) || (world.scenario.victory !== undefined && hasWon(state, world, side));
}

const fleets = new WeakMap<World, WeakMap<readonly string[], boolean>>();

/** Whether a side has ships to land on an enemy coast: from the start, or because of a focus. */
function hasShips({ focus }: Pick<CampaignState, 'focus'>, world: World, side: string): boolean {
  const { scenario, rules } = world;
  if (!scenario.landings || scenario.landings.includes(side)) return true;
  const done = focus[side]?.done ?? [];
  if (done.length === 0) return false;
  let known = fleets.get(world);
  if (!known) fleets.set(world, (known = new WeakMap()));
  let ships = known.get(done);
  if (ships === undefined) {
    const tree = rules.focuses[scenario.focuses?.[side]?.tree ?? ''] ?? {};
    known.set(done, (ships = done.some((id) => tree[id]?.effects.some(({ type }) => type === 'ships'))));
  }
  return ships;
}

/** Whether a side can go from one region to its neighbor when an enemy holds that. */
export function canInvade(state: Pick<CampaignState, 'focus'>, world: World, side: string, from: string, to: string): boolean {
  const { sea, strait } = world.scenario.regions[from]!;
  return !sea?.includes(to) || Boolean(strait?.includes(to)) || hasShips(state, world, side);
}

/** Whether a side holds all its goals, with the help of its friends. */
export function hasWon(state: Pick<CampaignState, 'owners' | 'factions' | 'wars'>, world: World, side: string): boolean {
  const { victory } = world.scenario;
  if (!victory) {
    const goals = world.scenario.goals[side] ?? [];
    return goals.length > 0 && goals.every((id) => areFriends(state, side, state.owners[id]!));
  }
  const cities = victory[state.factions[side] ?? ''] ?? [];
  return cities.length > 0 && cities.every((id) => {
    const owner = state.owners[id]!;
    return areFriends(state, side, owner) || (owner !== world.scenario.regions[id]!.home && !areEnemies(state, side, owner));
  });
}

const known = new WeakMap<object, ReadonlySet<string>>();

/** Whether a side is part of this campaign and still has land. */
export function isThere({ owners }: Pick<CampaignState, 'owners'>, world: World, side: string): boolean {
  let sides = known.get(owners);
  if (!sides) known.set(owners, (sides = new Set(Object.values(owners))));
  return sides.has(side) && world.scenario.sides.includes(side);
}

/** Whether a side is at war with another one that still has land, or with a certain one. */
export function isAtWar(state: Pick<CampaignState, 'owners' | 'wars' | 'factions'>, world: World, side: string, on?: string): boolean {
  if (on !== undefined) return areEnemies(state, side, on) && isThere(state, world, on);
  return state.wars.some((pair) => {
    const [a, b] = pair.split('|') as [string, string];
    return (a === side && isThere(state, world, b)) || (b === side && isThere(state, world, a));
  });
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

/* ---------- Training ---------- */

const sizes = new WeakMap<object, Map<string, number>>();

/** How many units a side has, with those in training. */
export function sizeOf({ units, training }: Pick<CampaignState, 'units' | 'training'>, side: string): number {
  let counts = sizes.get(units);
  if (!counts) {
    sizes.set(units, (counts = new Map()));
    for (const unit of units) counts.set(unit.side, (counts.get(unit.side) ?? 0) + 1);
  }
  return training.reduce((sum, order) => sum + (order.side === side ? 1 : 0), counts.get(side) ?? 0);
}

/** The most units a side can have now. In peace, most men stay at home. */
export function menFor(state: Pick<CampaignState, 'owners' | 'wars' | 'factions'>, world: World, side: string): number {
  const { men, ideologies = {} } = world.scenario;
  const most = men?.[side];
  if (most === undefined) return Infinity;
  return isAtWar(state, world, side) ? most : Math.ceil(most * world.rules.mobilized[ideologies[side] ?? 'neutral']);
}

/** Why a side cannot train this unit here now, or null when it can. */
export function trainingProblem(
  state: CampaignState,
  world: World,
  side: string,
  region: string,
  unitType: string,
): 'notHome' | 'type' | 'busy' | 'men' | 'equipment' | null {
  const def = regionDef(world, region);
  if (state.owners[region] !== side || state.homes[region] !== side || !def.factories) return 'notHome';
  if (def.trains && !def.trains.includes(unitType)) return 'type';
  const busy = state.training.filter((order) => order.region === region).length;
  if (busy >= world.rules.trainLimit) return 'busy';
  if (sizeOf(state, side) >= menFor(state, world, side)) return 'men';
  if (!hasFor(state.industry[side]!.pool, needsOf(world, unitType))) return 'equipment';
  return null;
}

/* ---------- Supply ---------- */

const knownSupply = new WeakMap<object, WeakMap<object, Map<string, ReadonlySet<string>>>>();

/**
 * Regions a side can supply: its own and its friends', joined through such regions to a home city.
 * Remembered until a region changes hands, since it is asked for all the time.
 */
export function suppliedRegions(
  { owners, homes, factions, wars }: Pick<CampaignState, 'owners' | 'homes' | 'factions' | 'wars'>,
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
    const { factories = 0 } = regions[id]!;
    return factories > 0 && areFriends(friends, owners[id]!, side) && areFriends(friends, homes[id]!, side);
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
