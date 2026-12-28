import { hasFor, needsOf, startIndustry } from './industry';
import { startPolitics } from './ideology';
import { drawPaths, lastingEffect, pastStory, pastTrust } from './story';
import { FULL_ORG, type CampaignState, type CampaignUnit, type Ideology, type ProvinceDef, type RegionDef, type World } from './types';

/** Checks the scenario and sets up the first tick. Throws when the data makes no sense. */
/** With `free`, the computer may lead its countries down other paths than that of history. */
export function createCampaign(world: World, seed = 1, free = false): CampaignState {
  const { scenario, rules } = world;
  const { regions, provinces, sides, goals, armies, surprised, deadline, troops = {}, aid = [], factions = {}, wars } = scenario;
  const problem = (text: string) => new Error(`Campaign "${scenario.id}": ${text}`);

  for (const [id, region] of Object.entries(regions)) {
    for (const side of [region.home, region.holder ?? region.home]) {
      if (!sides.includes(side)) throw problem(`${id} belongs to unknown side "${side}"`);
    }
    if (provinces[id]?.region !== id) throw problem(`${id} has no province for its city`);
    if (!(region.trains ?? []).every((type) => rules.battle.unitTypes[type])) {
      throw problem(`${id} trains an unknown unit type`);
    }
    if (!Object.keys(region.resources ?? {}).every((kind) => rules.industry.resources.includes(kind))) {
      throw problem(`${id} has an unknown resource`);
    }
  }
  for (const [id, { region, terrain, neighbors, sea = [], strait = [], rivers = [] }] of Object.entries(provinces)) {
    if (!regions[region]) throw problem(`${id} is in unknown region "${region}"`);
    if (!rules.ground[terrain]) throw problem(`${id} has unknown terrain "${terrain}"`);
    if (![...sea, ...rivers].every((other) => neighbors[other])) throw problem(`${id} has a sea lane or a river to a province that is not its neighbor`);
    if (!strait.every((other) => sea.includes(other))) throw problem(`${id} has a strait that is no sea lane`);
    for (const other in neighbors) {
      if (!(neighbors[other]! > 0) || provinces[other]?.neighbors[id] !== neighbors[other]) {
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
    ...Object.keys(scenario.ideologies ?? {}), ...Object.keys(scenario.support ?? {}), ...Object.keys(scenario.roots ?? {}), ...(scenario.upheavals ?? []).map(({ side }) => side),
    ...Object.entries(scenario.interests ?? {}).flatMap(([side, others]) => [side, ...Object.keys(others)]), ...Object.keys(scenario.men ?? {}), ...Object.keys(scenario.skill ?? {}), ...(scenario.landings ?? []), ...(scenario.blockades ?? []), ...(surprised ? [surprised.side] : []),
  ];
  if (!named.every((side) => sides.includes(side))) throw problem('it names a side that is not in it');

  for (const { tree, done = [] } of Object.values(scenario.focuses ?? {})) {
    if (!done.every((id) => rules.focuses[tree]?.[id])) throw problem(`"${tree}" lacks a focus that is done`);
  }

  const relations = { factions, wars: wars.map(([a, b]) => pairOf(a, b)) };
  const owners = Object.fromEntries(Object.entries(regions).map(([id, { home, holder }]) => [id, holder ?? home]));
  const holders = Object.fromEntries(Object.entries(provinces).map(([id, { region }]) => [id, owners[region]!]));

  const raised: Record<string, number> = {};
  const units = Object.entries(armies).flatMap(([place, counts]) => {
    const region = provinces[place]?.region;
    const def = region === undefined ? undefined : regions[region];
    if (region === undefined || !def) throw problem(`an army stands in unknown place "${place}"`);
    const side = owners[region]!;
    const nation = troops[region] ?? (def.holder ? undefined : def.nation) ?? side;
    const posts = place === region ? postsIn({ ...relations, holders }, world, side, region) : [place];
    let turn = 0;
    return Object.entries(counts).flatMap(([type, count]) =>
      Array.from({ length: count }, () => {
        // Wings need the airfields of the city.
        const post = rules.battle.unitTypes[type]?.air ? region : posts[turn++ % posts.length]!;
        const unit = newUnit(world, raised, side, nation, type, post);
        const ready = { ...unit, org: FULL_ORG, dug: rules.combat.digDays };
        return surprised?.side === side
          ? { ...ready, hp: Math.min(surprised.hp, unit.hp), org: surprised.org, dug: 0 }
          : ready;
      }),
    );
  });

  const base = {
    holders,
    owners,
    factories: Object.fromEntries(Object.entries(regions).flatMap(([id, def]) => (def.factories ? [[id, def.factories]] : []))),
    homes: Object.fromEntries(Object.entries(regions).map(([id, { home }]) => [id, home])),
    ...relations,
    guarantees: (scenario.guarantees ?? []).map(([a, b]) => `${a}|${b}`),
    fallen: scenario.surrender ? sides.filter((side) => {
      const { home, holder = home } = regions[capitals[side] ?? ''] ?? { home: side };
      return holder !== side && wars.some((pair) => pair.includes(side) && pair.includes(holder));
    }) : [],
    caught: surprised ? { [surprised.side]: surprised.until } : {},
    focus: Object.fromEntries(sides.map((side) => [side, { done: [...(scenario.focuses?.[side]?.done ?? [])], current: null, days: 0 }])),
  };
  return {
    schema: 9,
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
    story: pastStory(world),
    paths: free ? drawPaths(world, seed) : {},
    lasting: {},
    trust: pastTrust(world),
    aims: {},
    pockets: [],
    prisoners: {},
    offers: [],
    asked: {},
    truces: {},
    trades: [],
    pledges: [],
    scorched: {},
    politics: startPolitics(world),
    influence: [],
    begun: {},
    attackers: Object.fromEntries((scenario.wars ?? []).map(([a, b]) => [pairOf(a, b), a])),
    hexBattle: null,
    winner: null,
  };
}

/** Where the army of a region stands at the start: in the provinces next to an enemy, else in those at the country's edge, else in the city. */
function postsIn(state: Relations & Pick<CampaignState, 'holders'>, world: World, side: string, region: string): string[] {
  const own = provincesOf(world, region);
  const next = (is: (other: string, id: string) => boolean) => own.filter((id) => neighborsOf(world, id).some((other) => is(other, id)));
  const facing = next((other) => areEnemies(state, side, state.holders[other]!));
  const edge = facing.length > 0 ? facing : next((other, id) =>
    !provinceDef(world, id).sea?.includes(other) && !areFriends(state, side, state.holders[other]!));
  // The most important place first
  const points = (id: string) => provinceDef(world, id).points ?? 0;
  return edge.length > 0 ? edge.toSorted((a, b) => points(b) - points(a)) : [region];
}

/** A fresh unit. Counts it in `raised`, which the caller owns. */
export function newUnit(
  { rules }: World,
  raised: Record<string, number>,
  side: string,
  nation: string,
  type: string,
  province: string,
): CampaignUnit {
  const def = rules.battle.unitTypes[type];
  if (!def || !rules.speed[type]) throw new Error(`Unknown unit type "${type}"`);
  const key = `${nation} ${type}`;
  const number = (raised[key] ?? 0) + 1;
  raised[key] = number;
  return {
    id: `${nation}-${type}-${number}`, side, nation, type, number, province,
    hp: def.hp, org: FULL_ORG / 3, path: [], covered: 0, dug: 0, group: null, byHand: false,
  };
}

/* ---------- Who is with whom ---------- */

export function pairOf(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

type Relations = Pick<CampaignState, 'factions' | 'wars'>;

const foes = new WeakMap<readonly string[], ReadonlyMap<string, ReadonlySet<string>>>();

export function areEnemies({ wars }: Relations, a: string, b: string): boolean {
  if (a === b) return false;
  let known = foes.get(wars);
  if (!known) {
    const found = new Map<string, Set<string>>();
    const add = (side: string, on: string) => found.set(side, (found.get(side) ?? new Set()).add(on));
    for (const pair of wars) {
      const [one, other] = pair.split('|') as [string, string];
      add(one, other);
      add(other, one);
    }
    foes.set(wars, (known = found));
  }
  return known.get(a)?.has(b) ?? false;
}

/** Whether two sides may not attack each other for now. Enemies who have an armistice are still at war. */
export function isOnHold({ truces }: Pick<CampaignState, 'truces'>, a: string, b: string): boolean {
  // This is asked very often, and there is hardly ever one.
  for (const _ in truces) return truces[pairOf(a, b)] !== undefined;
  return false;
}

/** How a country is governed now. */
export const ruleOf = ({ politics }: Pick<CampaignState, 'politics'>, side: string): Ideology => politics[side]?.rule ?? 'neutral';

/** Whether two sides fight together. They may use each other's land. */
export function areFriends({ factions }: Relations, a: string, b: string): boolean {
  return a === b || (factions[a] !== undefined && factions[a] === factions[b]);
}

/** Whether a side has changed its government, and with it the camp, after it had fought those who win. It is spared, but it has not won. */
export function isTurncoat(state: CampaignState, world: World, side: string): boolean {
  const winners = state.winner === null ? undefined : state.factions[state.winner];
  if (typeof state.politics[side]?.since !== 'number' || winners === undefined || winners !== state.factions[side]) return false;
  return (world.scenario.majors ?? []).some((id) => id !== side && state.factions[id] === winners && state.attackers[pairOf(id, side)] !== undefined);
}

/** Whether a side has changed its government and joined those who win, without ever having done anything for it. */
function isBystander(state: CampaignState, world: World, side: string): boolean {
  const winners = state.winner === null ? undefined : state.factions[state.winner];
  if (typeof state.politics[side]?.since !== 'number' || winners === undefined || winners !== state.factions[side]) return false;
  const { sides, wars, regions } = world.scenario;
  const fought = new Set([...state.wars, ...Object.keys(state.begun), ...wars.map(([a, b]) => pairOf(a, b))]);
  const friends = sides.filter((id) => id !== side && state.factions[id] === winners);
  const foes = sides.filter((id) => friends.some((friend) => fought.has(pairOf(friend, id))));
  if (foes.some((id) => fought.has(pairOf(side, id)))) return false;
  return !aimsOf(state, world, winners).some((id) => state.holders[id] === side && regions[id]!.home !== side);
}

/** Whether a side has won the campaign, by itself or through a friend. */
export function sharesVictory(state: CampaignState, world: World, side: string): boolean {
  if (state.winner === null || isTurncoat(state, world, side) || isBystander(state, world, side)) return false;
  return areFriends(state, side, state.winner) || (world.scenario.victory !== undefined && hasWon(state, world, side));
}

const fleets = new WeakMap<World, WeakMap<readonly string[], boolean>>();

/** Whether a side has ships to land on an enemy coast: from the start, or because of a focus. */
export function hasShips({ focus, lasting }: Pick<CampaignState, 'focus' | 'lasting'>, world: World, side: string): boolean {
  const { scenario, rules } = world;
  if (!scenario.landings || scenario.landings.includes(side)) return true;
  if (lasting[side]?.some((key) => lastingEffect(world, key)?.type === 'ships')) return true;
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

/** Whether a side can attack one province from its neighbor now. */
export function canInvade(
  state: Pick<CampaignState, 'focus' | 'lasting' | 'holders' | 'factions' | 'wars' | 'truces'>, world: World, side: string, from: string, to: string,
): boolean {
  return couldInvade(state, world, side, from, to) && !isOnHold(state, side, state.holders[to]!);
}

/**
 * The same as if there was no armistice, which is what the fronts go by. A friend who is at peace with the enemy lets troops
 * pass, but nobody starts an attack from there.
 */
export function couldInvade(
  state: Pick<CampaignState, 'focus' | 'lasting' | 'holders' | 'factions' | 'wars'>, world: World, side: string, from: string, to: string,
): boolean {
  const enemy = state.holders[to]!;
  const host = state.holders[from]!;
  if (!areEnemies(state, side, enemy)) return false;
  if (host !== side && areFriends(state, side, host) && !areEnemies(state, host, enemy)) return false;
  const { sea, strait } = provinceDef(world, from);
  return !sea?.includes(to) || Boolean(strait?.includes(to)) || hasShips(state, world, side);
}

/** What a faction has to hold to win. A decision can change it. */
export const aimsOf = ({ aims }: Pick<CampaignState, 'aims'>, { scenario }: World, faction: string): readonly string[] =>
  aims[faction] ?? scenario.victory?.[faction] ?? [];

/** Whether a side holds the cities of all its goals, with the help of its friends. */
export function hasWon(state: Pick<CampaignState, 'holders' | 'factions' | 'wars' | 'aims' | 'politics'>, world: World, side: string): boolean {
  const { victory, blocs = {} } = world.scenario;
  if (!victory) {
    const goals = world.scenario.goals[side] ?? [];
    return goals.length > 0 && goals.every((id) => areFriends(state, side, state.holders[id]!));
  }
  const faction = state.factions[side] ?? '';
  const cities = aimsOf(state, world, faction);
  return cities.length > 0 && cities.every((id) => {
    const owner = state.holders[id]!;
    if (areFriends(state, side, owner)) return true;
    // Somebody else has taken it, or it has a government now that nobody has to fight any more.
    return !areEnemies(state, side, owner) && (
      owner !== world.scenario.regions[id]!.home || state.politics[owner]?.rule === blocs[faction] ||
      (typeof state.politics[owner]?.since === 'number' && !state.factions[owner] && state.politics[owner].rule !== (world.scenario.ideologies?.[owner] ?? 'neutral')));
  });
}

const known = new WeakMap<object, ReadonlySet<string>>();

/** Whether a side is part of this campaign and still has land. */
export function isThere({ holders }: Pick<CampaignState, 'holders'>, world: World, side: string): boolean {
  let sides = known.get(holders);
  if (!sides) known.set(holders, (sides = new Set(Object.values(holders))));
  return sides.has(side) && world.scenario.sides.includes(side);
}

/** Whether a side is at war with another one that still has land, or with a certain one. */
export function isAtWar(state: Pick<CampaignState, 'holders' | 'wars' | 'factions'>, world: World, side: string, on?: string): boolean {
  if (on !== undefined) return areEnemies(state, side, on) && isThere(state, world, on);
  return state.wars.some((pair) => {
    const [a, b] = pair.split('|') as [string, string];
    return (a === side && isThere(state, world, b)) || (b === side && isThere(state, world, a));
  });
}

/* ---------- The map ---------- */

export function regionDef(world: World, id: string): RegionDef {
  const region = world.scenario.regions[id];
  if (!region) throw new Error(`Unknown region "${id}"`);
  return region;
}

export function provinceDef(world: World, id: string): ProvinceDef {
  const province = world.scenario.provinces[id];
  if (!province) throw new Error(`Unknown province "${id}"`);
  return province;
}

/** The region that a province is a part of. */
export function regionOf(world: World, province: string): string {
  return provinceDef(world, province).region;
}

/** What never changes about the map of a scenario, worked out once. */
interface Atlas {
  readonly ids: readonly string[];
  readonly number: ReadonlyMap<string, number>;
  readonly near: ReadonlyMap<string, readonly string[]>;
  /** Neighbors by number, for searches over the whole map. */
  readonly links: readonly (readonly number[])[];
  readonly inRegion: ReadonlyMap<string, readonly string[]>;
  readonly within: Map<string, readonly string[]>;
}

const atlases = new WeakMap<object, Atlas>();

export function atlasOf({ scenario }: World): Atlas {
  let atlas = atlases.get(scenario.provinces);
  if (atlas) return atlas;
  const ids = Object.keys(scenario.provinces);
  const number = new Map(ids.map((id, i) => [id, i]));
  const near = new Map(ids.map((id) => [id, Object.keys(scenario.provinces[id]!.neighbors)]));
  const inRegion = new Map<string, string[]>();
  for (const id of ids) {
    const { region } = scenario.provinces[id]!;
    const list = inRegion.get(region);
    if (list) list.push(id);
    else inRegion.set(region, [id]);
  }
  const links = ids.map((id) => near.get(id)!.map((other) => number.get(other)!));
  atlases.set(scenario.provinces, (atlas = { ids, number, near, links, inRegion, within: new Map() }));
  return atlas;
}

/** The provinces next to one, over land and water. */
export function neighborsOf(world: World, id: string): readonly string[] {
  const list = atlasOf(world).near.get(id);
  if (!list) throw new Error(`Unknown province "${id}"`);
  return list;
}

/** The provinces that a region is made of. */
export function provincesOf(world: World, region: string): readonly string[] {
  return atlasOf(world).inRegion.get(region) ?? [];
}

/** The provinces that are at most so many steps away, with the one itself first. */
export function provincesWithin(world: World, id: string, steps: number): readonly string[] {
  const { within } = atlasOf(world);
  const key = `${steps} ${id}`;
  let found = within.get(key);
  if (!found) {
    const all = new Map([[id, 0]]);
    for (const [at, step] of all) if (step < steps) for (const next of neighborsOf(world, at)) if (!all.has(next)) all.set(next, step + 1);
    within.set(key, (found = [...all.keys()]));
  }
  return found;
}

/** The side that a province belongs to by right. */
export function homeOf({ homes }: Pick<CampaignState, 'homes'>, world: World, province: string): string {
  return homes[regionOf(world, province)]!;
}

/** Share of a region that its owner and friends hold, from 0 to 1: how many of its provinces. */
export function heldShare(state: Pick<CampaignState, 'holders' | 'owners' | 'factions'>, world: World, region: string): number {
  const own = provincesOf(world, region);
  const owner = state.owners[region]!;
  let held = 0;
  for (const id of own) if (areFriends({ factions: state.factions, wars: [] }, owner, state.holders[id]!)) held++;
  return held / own.length;
}

/** Who holds how much of a region, as shares from 0 to 1, the most first. */
export function sharesOf({ holders }: Pick<CampaignState, 'holders'>, world: World, region: string): (readonly [side: string, share: number])[] {
  const own = provincesOf(world, region);
  const counts = new Map<string, number>();
  for (const id of own) counts.set(holders[id]!, (counts.get(holders[id]!) ?? 0) + 1);
  return [...counts].map(([side, count]) => [side, count / own.length] as const).toSorted((a, b) => b[1] - a[1]);
}

/**
 * A region goes to a new owner once the old one and its friends have lost every province of it, or once the old one has no land
 * left anywhere. Returns who that is, or null.
 */
export function heirOf(state: Pick<CampaignState, 'holders' | 'owners' | 'homes' | 'factions'>, world: World, region: string): string | null {
  if (isThere(state, world, state.owners[region]!) && heldShare(state, world, region) > 0) return null;
  const holder = state.holders[region]!;
  const home = state.homes[region]!;
  return isThere(state, world, home) && areFriends({ factions: state.factions, wars: [] }, home, holder) ? home : holder;
}

const contacts = new WeakMap<object, readonly (readonly [string, string])[]>();

/** All pairs of neighboring provinces that two different sides hold. Only there can anything happen. */
export function contactsOf({ holders }: Pick<CampaignState, 'holders'>, world: World): readonly (readonly [string, string])[] {
  let pairs = contacts.get(holders);
  if (!pairs) {
    const { ids, links } = atlasOf(world);
    const by = ids.map((id) => holders[id]!);
    const found: (readonly [string, string])[] = [];
    links.forEach((near, i) => {
      for (const j of near) if (j > i && by[i] !== by[j]) found.push([ids[i]!, ids[j]!]);
    });
    contacts.set(holders, (pairs = found));
  }
  return pairs;
}

/* ---------- Units ---------- */

export function armyIn(state: Pick<CampaignState, 'units'>, province: string): CampaignUnit[] {
  return state.units.filter((unit) => unit.province === province);
}

export function isWing({ rules }: World, { type }: Pick<CampaignUnit, 'type'>): boolean {
  return Boolean(rules.battle.unitTypes[type]!.air);
}

/** The units that hold a province: all but the air wings. */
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

/** Units that a side cannot raise because its men are in captivity. */
export function missingMen({ prisoners }: Pick<CampaignState, 'prisoners'>, { rules }: World, side: string): number {
  let men = 0;
  for (const key in prisoners) if (key.endsWith(`|${side}`)) men += prisoners[key]!;
  return Math.floor((men * rules.prisoners.missing) / rules.prisoners.perUnit);
}

/** The most units a side can have now. In peace, most men stay at home. */
export function menFor(state: Pick<CampaignState, 'holders' | 'wars' | 'factions' | 'prisoners' | 'politics'>, world: World, side: string): number {
  const { men } = world.scenario;
  const most = men?.[side];
  if (most === undefined) return Infinity;
  const called = isAtWar(state, world, side) ? most : Math.ceil(most * world.rules.mobilized[ruleOf(state, side)]);
  return Math.max(called - missingMen(state, world, side), 1);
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
  if (state.owners[region] !== side || state.holders[region] !== side || state.homes[region] !== side || !state.factories[region]) return 'notHome';
  if (def.trains && !def.trains.includes(unitType)) return 'type';
  const busy = state.training.filter((order) => order.region === region).length;
  if (busy >= world.rules.trainLimit) return 'busy';
  if (sizeOf(state, side) >= menFor(state, world, side)) return 'men';
  if (!hasFor(state.industry[side]!.pool, needsOf(world, unitType))) return 'equipment';
  return null;
}

/* ---------- Supply ---------- */

type Supplying = Pick<CampaignState, 'holders' | 'homes' | 'factories' | 'factions' | 'wars'>;

const knownSources = new WeakMap<object, readonly string[]>();
/** Every list of sources there has been, so that the same regions are always the same list. */
const sourceLists = new Map<string, readonly string[]>();

/** The regions with factories. One more factory somewhere seldom changes which ones that are. */
function sourcesOf({ factories }: Pick<CampaignState, 'factories'>): readonly string[] {
  let sources = knownSources.get(factories);
  if (sources) return sources;
  const found = Object.keys(factories).filter((id) => factories[id]! > 0);
  const key = found.join();
  sources = sourceLists.get(key);
  if (!sources) sourceLists.set(key, (sources = found));
  knownSources.set(factories, sources);
  return sources;
}

interface KnownSupply {
  readonly sources: readonly string[];
  readonly bySide: Map<string, ReadonlySet<string>>;
}
const knownSupply = new WeakMap<object, WeakMap<object, KnownSupply>>();

/**
 * Provinces a side can supply: its own and its friends', joined through such provinces to a home city with factories.
 * Remembered until a province changes hands or a city gets its first factories, since it is asked for all the time.
 */
export function suppliedProvinces(state: Supplying, world: World, side: string): ReadonlySet<string> {
  const { holders, factions } = state;
  let byFactions = knownSupply.get(holders);
  if (!byFactions) knownSupply.set(holders, (byFactions = new WeakMap()));
  const sources = sourcesOf(state);
  let known = byFactions.get(factions);
  if (known?.sources !== sources) byFactions.set(factions, (known = { sources, bySide: new Map() }));
  const key = factions[side] ?? side;
  let supplied = known.bySide.get(key);
  if (!supplied) known.bySide.set(key, (supplied = supplyReach(state, world, side)));
  return supplied;
}

/** The same, worked out afresh, and also for the case that the side has lost one of its provinces. */
export function supplyReach(state: Supplying, world: World, side: string, without?: string): ReadonlySet<string> {
  const { holders, homes } = state;
  const friends = new Set([side, ...world.scenario.sides.filter((other) => areFriends(state, other, side))]);
  const { ids, number, links } = atlasOf(world);
  const found = new Set<string>();
  const queue: number[] = [];
  for (const id of sourcesOf(state)) {
    if (id === without || !friends.has(holders[id]!) || !friends.has(homes[id]!)) continue;
    found.add(id);
    queue.push(number.get(id)!);
  }
  const seen = new Uint8Array(ids.length);
  for (const at of queue) seen[at] = 1;
  if (without !== undefined) seen[number.get(without)!] = 1;
  for (const at of queue) {
    for (const next of links[at]!) {
      if (seen[next]) continue;
      seen[next] = 1;
      const id = ids[next]!;
      if (!friends.has(holders[id]!)) continue;
      found.add(id);
      queue.push(next);
    }
  }
  return found;
}
