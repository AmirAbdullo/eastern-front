import type { Amounts, CampaignEvent, CampaignState, CampaignUnit, World } from './types';
import {
  areEnemies, areFriends, contactsOf, heirOf, homeOf, isAtWar, isOnHold, isThere, neighborsOf, onGround, pairOf, provinceDef, provincesOf, regionOf, ruleOf, sharesOf,
} from './world';

/*
 * What sides do to each other besides fighting: declare war, take each other's side, and take over land without
 * a battle. Each function returns the new state, and adds what happened to the events.
 */

export function enemiesOf(state: Pick<CampaignState, 'wars'>, side: string): string[] {
  return state.wars.flatMap((pair) => {
    const [a, b] = pair.split('|') as [string, string];
    return a === side ? [b] : b === side ? [a] : [];
  });
}

/** Puts two sides at war, unless they already are, or stand together. */
function fightEachOther(state: CampaignState, a: string, b: string, events: CampaignEvent[]): CampaignState {
  if (a === b || areEnemies(state, a, b) || areFriends(state, a, b)) return state;
  events.push({ type: 'war', side: a, on: b });
  // Whatever they had agreed on is worth nothing now.
  const { [pairOf(a, b)]: _, ...truces } = state.truces;
  return { ...state, truces, begun: { ...state.begun, [pairOf(a, b)]: state.tick },
    attackers: { ...state.attackers, [pairOf(a, b)]: a }, wars: [...state.wars, pairOf(a, b)].toSorted() };
}

/** Changes what two sides think of each other. */
export function trusted(state: CampaignState, a: string, b: string, by: number): CampaignState {
  const pair = pairOf(a, b);
  return { ...state, trust: { ...state.trust, [pair]: Math.min(Math.max((state.trust[pair] ?? 0) + by, -100), 100) } };
}

/**
 * One side attacks another. Whoever stands with the one attacked, or has promised to help it, fights too.
 * The attacker's friends only come along when they are countries that follow it.
 */
export function declareWar(state: CampaignState, world: World, side: string, on: string, events: CampaignEvent[]): CampaignState {
  if (!isThere(state, world, on) || areEnemies(state, side, on)) return state;
  if (areFriends(state, side, on)) return state;
  const { sides, followers = {} } = world.scenario;
  const there = sides.filter((id) => isThere(state, world, id));
  const attackers = [side, ...there.filter((id) => id !== side && followers[id] === side && areFriends(state, id, side))];
  const promised = there.filter((id) =>
    state.guarantees.includes(`${id}|${on}`) && !areFriends(state, id, side) && !isOnHold(state, id, side) && !isInDisorder(state, id));
  const defenders = new Set([on, ...promised]);
  for (const id of there) if ([...defenders].some((one) => areFriends(state, id, one))) defenders.add(id);
  for (const a of attackers) for (const b of defenders) state = fightEachOther(state, a, b, events);
  // Those who keep their promise take the victim in.
  const [helper] = promised;
  const faction = helper && state.factions[helper];
  if (faction && !state.factions[on]) state = { ...state, factions: { ...state.factions, [on]: faction } };
  return state;
}

/** A side that did not see it coming: its army is in disorder, and it takes until a day to get over it. */
export function catchOffGuard(state: CampaignState, world: World, side: string, until: string): CampaignState {
  if (!isThere(state, world, side) || (state.caught[side] ?? '') >= until) return state;
  return {
    ...state,
    caught: { ...state.caught, [side]: until },
    units: state.units.map((unit) => (unit.side === side ? { ...unit, org: Math.min(unit.org, SHOCKED), dug: 0 } : unit)),
  };
}

/** Organization of units that were caught off guard. */
const SHOCKED = 60;

/** Takes a side into a faction. Unless it is only on paper, that means fighting the faction's wars. */
export function joinFaction(
  state: CampaignState, world: World, side: string, faction: string, events: CampaignEvent[], onPaper = false,
): CampaignState {
  if (!isThere(state, world, side) || state.factions[side] === faction) return state;
  const members = Object.keys(state.factions).filter((id) => state.factions[id] === faction);
  if (members.some((id) => areEnemies(state, id, side))) return state;
  state = { ...state, factions: { ...state.factions, [side]: faction } };
  events.push({ type: 'joined', side, faction });
  if (onPaper) return state;
  for (const id of members) state = enterWars(state, world, side, id, events);
  return state;
}

/** Declares war on everybody a friend is fighting, apart from those it has just made peace with. */
export function enterWars(state: CampaignState, world: World, side: string, friend: string, events: CampaignEvent[]): CampaignState {
  const invaders = enemiesOf(state, side).filter((id) => state.attackers[pairOf(side, id)] === id);
  for (const enemy of enemiesOf(state, friend)) {
    if (!isThere(state, world, enemy) || isOnHold(state, side, enemy) || areEnemies(state, side, enemy)) continue;
    state = fightEachOther(state, side, enemy, events);
    // Whoever looks for help against an invader has not begun the war with the invader's friends.
    if (areEnemies(state, side, enemy) && invaders.some((id) => areFriends(state, id, enemy))) state = { ...state, attackers: { ...state.attackers, [pairOf(side, enemy)]: enemy } };
  }
  return state;
}

/** Hands regions over without a fight. Those who stood there go home, or lay down their arms. */
export function takeRegions(
  state: CampaignState, world: World, side: string, regions: readonly string[], events: CampaignEvent[],
): CampaignState {
  const taken = regions.filter((id) => state.owners[id] !== undefined && state.owners[id] !== side);
  if (taken.length === 0) return state;
  const provinces = new Set(taken.flatMap((id) => provincesOf(world, id)));
  const losers = new Set([...taken.map((id) => state.owners[id]!), ...[...provinces].map((id) => state.holders[id]!)]);
  losers.delete(side);
  const owners = { ...state.owners };
  const homes = { ...state.homes };
  for (const id of taken) {
    owners[id] = homes[id] = side;
    events.push({ type: 'handedOver', side, region: id });
  }
  const holders = { ...state.holders };
  for (const id of provinces) holders[id] = side;
  const units = goBack({ ...state, holders }, world, provinces);
  const next = {
    ...state, holders, owners, homes, units,
    training: state.training.filter((order) => !taken.includes(order.region)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([id]) => !provinces.has(id))),
  };
  // An army without land is an army no more.
  const gone = [...losers].filter((id) => !isThere(next, world, id));
  return gone.reduce<CampaignState>((now, id) => dissolve(now, id), next);
}

/** Most provinces a unit crosses to get out of a country that has given up. */
const WAY_OUT = 15;

/** Units on land that is no longer their side's or a friend's go to the closest that is. Some have no way there. */
export function goBack(state: CampaignState, world: World, provinces: ReadonlySet<string>): CampaignUnit[] {
  return state.units.flatMap((unit) => {
    const ours = (id: string) => areFriends(state, state.holders[id]!, unit.side);
    if (!provinces.has(unit.province) || ours(unit.province)) return [unit];
    const steps = new Map([[unit.province, 0]]);
    for (const [id, count] of steps) {
      if (ours(id)) return [{ ...unit, province: id, path: [], covered: 0, dug: 0 }];
      if (count < WAY_OUT) for (const next of neighborsOf(world, id)) if (!steps.has(next)) steps.set(next, count + 1);
    }
    return [];
  });
}

/* ---------- Giving up ---------- */

const mainlands = new WeakMap<object, Map<string, readonly string[]>>();

/** A country's own provinces that hang together with its capital over land, and the islands of its regions. */
function mainland({ homes }: Pick<CampaignState, 'homes'>, world: World, side: string): readonly string[] {
  let bySide = mainlands.get(homes);
  if (!bySide) mainlands.set(homes, (bySide = new Map()));
  const known = bySide.get(side);
  if (known) return known;
  const capital = world.scenario.capitals?.[side];
  if (capital === undefined) return [];
  const found = new Set([capital]);
  for (const id of found) {
    const { sea, region } = provinceDef(world, id);
    for (const next of neighborsOf(world, id)) {
      const other = regionOf(world, next);
      if (homes[other] === side && (other === region || !sea?.includes(next))) found.add(next);
    }
  }
  const all = [...found];
  bySide.set(side, all);
  return all;
}

/** What losing a province means to a country: some of what its region is worth, and most of that is in the city and the other towns. */
function weightOf(world: World, id: string): number {
  const { region, points = 0 } = provinceDef(world, id);
  const { factories = 0 } = world.scenario.regions[region]!;
  const all = provincesOf(world, region).reduce((sum, other) => sum + 1 + (provinceDef(world, other).points ?? 0), 0);
  return ((0.5 + factories) * (1 + points)) / all;
}

const losses = new WeakMap<object, WeakMap<object, { world: World; shares: Map<string, number> }>>();

/** How much of its own land and factories the enemies of a country hold, from 0 to 1. */
export function shareLost(state: CampaignState, world: World, side: string): number {
  // It only changes with the land and the wars. Where land belongs changes together with one of them.
  let byWars = losses.get(state.holders);
  if (!byWars) losses.set(state.holders, (byWars = new WeakMap()));
  let known = byWars.get(state.wars);
  if (known?.world !== world) byWars.set(state.wars, (known = { world, shares: new Map() }));
  let share = known!.shares.get(side);
  if (share === undefined) known!.shares.set(side, (share = measureLoss(state, world, side)));
  return share;
}

function measureLoss(state: CampaignState, world: World, side: string): number {
  let all = 0;
  let lost = 0;
  for (const id of mainland(state, world, side)) {
    const worth = weightOf(world, id);
    all += worth;
    if (areEnemies(state, side, state.holders[id]!)) lost += worth;
  }
  return all > 0 ? lost / all : 0;
}

/** Whether a country at war has lost so much of its own land that it gives up. */
export function mustGiveUp(state: CampaignState, world: World, side: string): boolean {
  const { surrender, capitals = {} } = world.scenario;
  const capital = capitals[side];
  if (!surrender || capital === undefined || state.fallen.includes(side) || !isAtWar(state, world, side)) return false;
  const [withCapital, without] = world.rules.giveUp;
  const limit = surrender.limits[side] ?? withCapital;
  return shareLost(state, world, side) >= (areEnemies(state, side, state.holders[capital]!) ? limit : Math.max(limit, without));
}

/**
 * A country gives up. Its army is gone, and its enemies share what it still holds. What is left of a region goes to whoever has
 * its city or most of it, or else to the closest one, and countries it had occupied get their own land back. The overseas land
 * of some fights on. A country in a faction is only gone until its friends take its land back.
 */
export function capitulate(state: CampaignState, world: World, side: string, events: CampaignEvent[]): CampaignState {
  state = calmed(state, side);
  const exile = world.scenario.surrender?.exiles.includes(side);
  const own = new Set(mainland(state, world, side));
  const lost = Object.keys(state.holders).filter((id) =>
    state.holders[id] === side && !(exile && homeOf(state, world, id) === side && !own.has(id)));
  const holders = { ...state.holders };
  const isEnemy = (id: string) => areEnemies(state, side, id);
  const enemies = enemiesOf(state, side).filter((id) => isThere(state, world, id));
  const winnerOf = (region: string): string => {
    const home = state.homes[region]!;
    if (home !== side && (isEnemy(home) || enemies.some((other) => areFriends(state, other, home)))) return home;
    if (isEnemy(state.holders[region]!)) return state.holders[region]!;
    const most = sharesOf(state, world, region).find(([other]) => isEnemy(other));
    if (most) return most[0];
    const seen = new Set([region]);
    for (const at of seen) {
      if (isEnemy(state.holders[at]!)) return state.holders[at]!;
      for (const next of neighborsOf(world, at)) seen.add(next);
    }
    return enemies[0] ?? side;
  };
  const winners = new Map([...new Set(lost.map((id) => regionOf(world, id)))].map((region) => [region, winnerOf(region)]));
  for (const id of lost) holders[id] = winners.get(regionOf(world, id))!;
  events.push({ type: 'capitulated', side });
  const gone = new Set(lost);
  const left = {
    ...state, holders, owners: passOn({ ...state, holders }, world), fallen: [...state.fallen, side],
    units: state.units.filter((unit) => unit.side !== side || (exile && !gone.has(unit.province))),
    groups: exile ? state.groups : state.groups.filter((group) => group.side !== side),
    training: state.training.filter((order) => !gone.has(order.region)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([id]) => !gone.has(id))),
  };
  const next = { ...left, units: goBack(left, world, gone) };
  return isThere(next, world, side) || next.factions[side] ? next : dissolve(next, side);
}

/** The owners of all regions, with an heir for those whose owner has nothing left there. */
function passOn(state: CampaignState, world: World): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(state.owners).map(([region, owner]) => [region, heirOf(state, world, region) ?? owner]));
}

/** Gives a region to a new owner. Friends who hold a part of it leave that to the new owner, too. */
export function handTo<S extends Pick<CampaignState, 'holders' | 'owners' | 'factions'>>(state: S, world: World, region: string, heir: string): S {
  const parts = provincesOf(world, region).filter((id) => {
    const holder = state.holders[id]!;
    return holder !== heir && areFriends({ factions: state.factions, wars: [] }, heir, holder);
  });
  return {
    ...state,
    owners: { ...state.owners, [region]: heir },
    ...(parts.length > 0 && { holders: { ...state.holders, ...Object.fromEntries(parts.map((id) => [id, heir])) } }),
  };
}

/** Every region has an owner who can run it: not one without any land left, even if a friend still holds a part of the region. */
export function settleEstates(state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  for (const region in state.owners) {
    const from = state.owners[region]!;
    const heir = heirOf(state, world, region);
    if (heir === null) continue;
    state = handTo(state, world, region, heir);
    events.push({ type: 'regionTaken', side: heir, from, region });
  }
  return state;
}

/** Most of its land that a country can still miss when it stands on its own feet again. */
const MOSTLY_FREE = 0.2;

/** Countries whose friends have taken their capital and most of their land back can give up once more. */
export function backHome(state: CampaignState, world: World): CampaignState {
  if (state.fallen.length === 0) return state;
  const fallen = state.fallen.filter((side) =>
    state.holders[world.scenario.capitals![side]!] !== side || shareLost(state, world, side) > MOSTLY_FREE);
  return fallen.length === state.fallen.length ? state : { ...state, fallen };
}

/* ---------- Choosing sides ---------- */

/** Whether a country is busy with itself: with a civil war, or with a government that has only just come in. */
export const isInDisorder = ({ politics, tick }: Pick<CampaignState, 'politics' | 'tick'>, side: string): boolean =>
  !!politics[side]?.war || (politics[side]?.unrest ?? 0) > tick;

/** Why a side cannot join a faction now, or null when it can. */
export function joinProblem(state: CampaignState, world: World, side: string, faction: string): 'faction' | 'ideology' | 'enemy' | 'reason' | 'disorder' | null {
  const { blocs = {}, sides } = world.scenario;
  if (state.factions[side]) return 'faction';
  if (isInDisorder(state, side)) return 'disorder';
  const members = sides.filter((id) => state.factions[id] === faction && isThere(state, world, id));
  const ideology = ruleOf(state, side);
  const isKin = ideology === blocs[faction];
  const isGreat = (id: string) => world.scenario.majors?.includes(id) ?? false;
  // A great power can bring the faction of its kind back to life when everybody else has left it.
  if (members.length === 0 && isKin && isGreat(side)) return null;
  if (members.length === 0 || (ideology !== 'neutral' && !isKin)) return 'ideology';
  // Whoever has just made peace with somebody does not stand next to them the day after.
  if (members.some((id) => areEnemies(state, id, side) || isOnHold(state, id, side))) return 'enemy';
  // A war in common, or the same ideas while the others are at war
  const foes = enemiesOf(state, side).filter((id) => isThere(state, world, id));
  if (members.some((id) => foes.some((foe) => areEnemies(state, id, foe)))) return null;
  if (!isKin) return 'reason';
  const isTrusted = (id: string) => isGreat(id) && (state.trust[pairOf(id, side)] ?? 0) >= world.rules.politics.joinAt;
  return members.some((id) => isAtWar(state, world, id) || isTrusted(id)) ? null : 'reason';
}

/** Whether the wars of a faction are somebody else's for a country: none in common, and no enemy next door. Then it joins on paper. */
export function isFarFrom(state: CampaignState, world: World, side: string, faction: string): boolean {
  const members = Object.keys(state.factions).filter((id) => state.factions[id] === faction);
  const foes = new Set(members.flatMap((id) => enemiesOf(state, id)).filter((id) => isThere(state, world, id)));
  if (enemiesOf(state, side).some((id) => foes.has(id))) return false;
  return !contactsOf(state, world).some(([a, b]) => {
    const [one, other] = [state.holders[a]!, state.holders[b]!];
    return ((one === side && foes.has(other)) || (other === side && foes.has(one))) && !provinceDef(world, a).sea?.includes(b);
  });
}

/** Why a side cannot attack another one now, or null when it can. */
export function warProblem(state: CampaignState, world: World, side: string, on: string): 'friend' | 'war' | 'truce' | 'democracy' | 'disorder' | null {
  if (areFriends(state, side, on)) return 'friend';
  if (areEnemies(state, side, on) || !isThere(state, world, on)) return 'war';
  if (isOnHold(state, side, on)) return 'truce';
  if (isInDisorder(state, side)) return 'disorder';
  // Democracies only take on those who are fighting others already.
  if (ruleOf(state, side) !== 'democratic') return null;
  return ruleOf(state, on) !== 'democratic' && isAtWar(state, world, on) ? null : 'democracy';
}

/** Takes over a whole country, with its army and what it has in store. */
export function annex(state: CampaignState, world: World, side: string, other: string, events: CampaignEvent[]): CampaignState {
  if (!isThere(state, world, other) || side === other) return state;
  const stock = state.industry[other]!.pool;
  const own = state.industry[side]!;
  const pool: Record<string, number> = { ...own.pool };
  for (const kind in stock) pool[kind] = (pool[kind] ?? 0) + stock[kind]!;
  const units = state.units.map((unit) =>
    (unit.side === other ? { ...unit, side, group: null, path: [], covered: 0 } : unit));
  // Whom it held changes hands with it. What it had lost itself is nobody's to give back any more: sendHome looks after that.
  let { prisoners } = state;
  for (const key in state.prisoners) {
    if (!key.startsWith(`${other}|`)) continue;
    const { [key]: men, ...rest } = prisoners;
    prisoners = addTo(rest, { [key.replace(`${other}|`, `${side}|`)]: men! });
  }
  const swapped = { ...state, units, prisoners, industry: { ...state.industry, [side]: { ...own, pool } } };
  events.push({ type: 'annexed', side, other });
  const next = takeRegions(swapped, world, side, Object.keys(state.owners).filter((id) => state.owners[id] === other), []);
  // And what it had taken of other countries
  const holders = Object.fromEntries(Object.entries(next.holders).map(([id, holder]) => [id, holder === other ? side : holder]));
  return dissolve({ ...next, holders }, other);
}

/** Nobody is left to fight over the government. */
export function calmed(state: CampaignState, side: string): CampaignState {
  const own = state.politics[side];
  return own?.crisis || own?.war ? { ...state, politics: { ...state.politics, [side]: { ...own, crisis: null, war: null } } } : state;
}

/** Takes a side without land off the map: its wars end, and what is left of its army is gone. */
export function dissolve(state: CampaignState, side: string): CampaignState {
  const { [side]: _, ...factions } = state.factions;
  return {
    ...calmed(state, side),
    factions,
    wars: state.wars.filter((pair) => !pair.split('|').includes(side)),
    units: state.units.filter((unit) => unit.side !== side),
    groups: state.groups.filter((group) => group.side !== side),
    training: state.training.filter((order) => order.side !== side),
  };
}

/** The region of a side where new troops from nowhere gather: its own, with the most factories. */
export function mainRegion(state: CampaignState, world: World, side: string): string | null {
  let best: string | null = null;
  let most = -1;
  for (const id in state.owners) {
    if (state.owners[id] !== side || state.holders[id] !== side) continue;
    const enemyHere = onGround(world, state.units).some((unit) => unit.province === id && unit.side !== side && !areFriends(state, unit.side, side));
    const score = (state.factories[id] ?? 0) + (state.homes[id] === side ? 100 : 0);
    if (!enemyHere && score > most) [best, most] = [id, score];
  }
  return best;
}

export function addTo(pool: Amounts, more: Amounts): Record<string, number> {
  const sum: Record<string, number> = { ...pool };
  for (const kind in more) sum[kind] = Math.max((sum[kind] ?? 0) + more[kind]!, 0);
  return sum;
}
