import type { Amounts, CampaignEvent, CampaignState, CampaignUnit, World } from './types';
import { areEnemies, areFriends, isAtWar, isThere, neighborsOf, onGround, pairOf, regionDef } from './world';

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
  return { ...state, wars: [...state.wars, pairOf(a, b)].toSorted() };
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
  const promised = there.filter((id) => state.guarantees.includes(`${id}|${on}`) && !areFriends(state, id, side));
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

/** Declares war on everybody a friend is fighting. */
export function enterWars(state: CampaignState, world: World, side: string, friend: string, events: CampaignEvent[]): CampaignState {
  for (const enemy of enemiesOf(state, friend)) {
    if (isThere(state, world, enemy)) state = fightEachOther(state, side, enemy, events);
  }
  return state;
}

/** Hands regions over without a fight. Those who stood there go home, or lay down their arms. */
export function takeRegions(
  state: CampaignState, world: World, side: string, regions: readonly string[], events: CampaignEvent[],
): CampaignState {
  const taken = regions.filter((id) => state.owners[id] !== undefined && state.owners[id] !== side);
  if (taken.length === 0) return state;
  const losers = new Set(taken.map((id) => state.owners[id]!));
  const owners = { ...state.owners };
  const homes = { ...state.homes };
  for (const id of taken) {
    owners[id] = homes[id] = side;
    events.push({ type: 'handedOver', side, region: id });
  }
  const units = goBack({ ...state, owners }, world, new Set(taken));
  const next = {
    ...state, owners, homes, units,
    training: state.training.filter((order) => !taken.includes(order.region)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([id]) => !taken.includes(id))),
  };
  // An army without land is an army no more.
  const gone = [...losers].filter((id) => !isThere(next, world, id));
  return gone.reduce<CampaignState>((now, id) => dissolve(now, id), next);
}

/** Most regions a unit crosses to get out of a country that has given up. */
const WAY_OUT = 6;

/** Units on land that is no longer their side's or a friend's go to the closest that is. Some have no way there. */
function goBack(state: CampaignState, world: World, regions: ReadonlySet<string>): CampaignUnit[] {
  return state.units.flatMap((unit) => {
    const ours = (id: string) => areFriends(state, state.owners[id]!, unit.side);
    if (!regions.has(unit.region) || ours(unit.region)) return [unit];
    const steps = new Map([[unit.region, 0]]);
    for (const [id, count] of steps) {
      if (ours(id)) return [{ ...unit, region: id, path: [], covered: 0, dug: 0 }];
      if (count < WAY_OUT) for (const next of neighborsOf(world, id)) if (!steps.has(next)) steps.set(next, count + 1);
    }
    return [];
  });
}

/* ---------- Giving up ---------- */

/** A country's own regions that hang together with its capital over land. */
function mainland({ homes }: Pick<CampaignState, 'homes'>, world: World, side: string): string[] {
  const capital = world.scenario.capitals?.[side];
  if (capital === undefined) return [];
  const found = new Set([capital]);
  for (const id of found) {
    const { sea } = regionDef(world, id);
    for (const next of neighborsOf(world, id)) if (homes[next] === side && !sea?.includes(next)) found.add(next);
  }
  return [...found];
}

/** How much of its own land and factories the enemies of a country hold, from 0 to 1. */
function shareLost(state: CampaignState, world: World, side: string): number {
  let all = 0;
  let lost = 0;
  for (const id of mainland(state, world, side)) {
    const worth = 0.5 + (world.scenario.regions[id]!.factories ?? 0);
    all += worth;
    if (areEnemies(state, side, state.owners[id]!)) lost += worth;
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
  return shareLost(state, world, side) >= (areEnemies(state, side, state.owners[capital]!) ? limit : Math.max(limit, without));
}

/**
 * A country gives up. Its army is gone, and its enemies share what it still holds: everybody gets what is closest
 * to where they stand, and countries it had occupied get their own land back. The overseas land of some fights on.
 * A country in a faction is only gone until its friends take its land back.
 */
export function capitulate(state: CampaignState, world: World, side: string, events: CampaignEvent[]): CampaignState {
  const exile = world.scenario.surrender?.exiles.includes(side);
  const own = new Set(mainland(state, world, side));
  const lost = Object.keys(state.owners).filter((id) =>
    state.owners[id] === side && !(exile && state.homes[id] === side && !own.has(id)));
  const owners = { ...state.owners };
  const isEnemy = (id: string) => areEnemies(state, side, id);
  const enemies = enemiesOf(state, side).filter((id) => isThere(state, world, id));
  for (const id of lost) {
    const home = state.homes[id]!;
    if (home !== side && (isEnemy(home) || enemies.some((other) => areFriends(state, other, home)))) {
      owners[id] = home;
      continue;
    }
    const seen = new Set([id]);
    let winner: string | undefined;
    for (const at of seen) {
      if (isEnemy(state.owners[at]!)) {
        winner = state.owners[at]!;
        break;
      }
      for (const next of neighborsOf(world, at)) seen.add(next);
    }
    owners[id] = winner ?? enemies[0] ?? side;
  }
  events.push({ type: 'capitulated', side });
  const gone = new Set(lost);
  const left = {
    ...state, owners, fallen: [...state.fallen, side],
    units: state.units.filter((unit) => unit.side !== side || (exile && !gone.has(unit.region))),
    groups: exile ? state.groups : state.groups.filter((group) => group.side !== side),
    training: state.training.filter((order) => !gone.has(order.region)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([id]) => !gone.has(id))),
  };
  const next = { ...left, units: goBack(left, world, gone) };
  return isThere(next, world, side) || next.factions[side] ? next : dissolve(next, side);
}

/** Most of its land that a country can still miss when it stands on its own feet again. */
const MOSTLY_FREE = 0.2;

/** Countries whose friends have taken their capital and most of their land back can give up once more. */
export function backHome(state: CampaignState, world: World): CampaignState {
  if (state.fallen.length === 0) return state;
  const fallen = state.fallen.filter((side) =>
    state.owners[world.scenario.capitals![side]!] !== side || shareLost(state, world, side) > MOSTLY_FREE);
  return fallen.length === state.fallen.length ? state : { ...state, fallen };
}

/* ---------- Choosing sides ---------- */

/** Why a side cannot join a faction now, or null when it can. */
export function joinProblem(state: CampaignState, world: World, side: string, faction: string): 'faction' | 'ideology' | 'enemy' | 'reason' | null {
  const { ideologies = {}, blocs = {}, sides } = world.scenario;
  if (state.factions[side]) return 'faction';
  const members = sides.filter((id) => state.factions[id] === faction && isThere(state, world, id));
  const ideology = ideologies[side] ?? 'neutral';
  if (members.length === 0 || (ideology !== 'neutral' && ideology !== blocs[faction])) return 'ideology';
  if (members.some((id) => areEnemies(state, id, side))) return 'enemy';
  // A war in common, or the same ideas while the others are at war
  const foes = enemiesOf(state, side).filter((id) => isThere(state, world, id));
  if (members.some((id) => foes.some((foe) => areEnemies(state, id, foe)))) return null;
  return ideology === blocs[faction] && members.some((id) => isAtWar(state, world, id)) ? null : 'reason';
}

/** Why a side cannot attack another one now, or null when it can. */
export function warProblem(state: CampaignState, world: World, side: string, on: string): 'friend' | 'war' | 'democracy' | null {
  if (areFriends(state, side, on)) return 'friend';
  if (areEnemies(state, side, on) || !isThere(state, world, on)) return 'war';
  // Democracies only take on those who are fighting others already.
  const { ideologies = {} } = world.scenario;
  if (ideologies[side] !== 'democratic') return null;
  return ideologies[on] !== 'democratic' && isAtWar(state, world, on) ? null : 'democracy';
}

/** Takes over a whole country, with its army and what it has in store. */
export function annex(state: CampaignState, world: World, side: string, other: string, events: CampaignEvent[]): CampaignState {
  if (!isThere(state, world, other) || side === other) return state;
  const mine = (id: string) => state.owners[id] === other;
  const stock = state.industry[other]!.pool;
  const own = state.industry[side]!;
  const pool: Record<string, number> = { ...own.pool };
  for (const kind in stock) pool[kind] = (pool[kind] ?? 0) + stock[kind]!;
  const units = state.units.map((unit) =>
    (unit.side === other ? { ...unit, side, group: null, path: [], covered: 0 } : unit));
  const swapped = { ...state, units, industry: { ...state.industry, [side]: { ...own, pool } } };
  events.push({ type: 'annexed', side, other });
  return dissolve(takeRegions(swapped, world, side, Object.keys(state.owners).filter(mine), []), other);
}

/** Takes a side without land off the map: its wars end, and what is left of its army is gone. */
export function dissolve(state: CampaignState, side: string): CampaignState {
  const { [side]: _, ...factions } = state.factions;
  return {
    ...state,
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
    if (state.owners[id] !== side) continue;
    const enemyHere = onGround(world, state.units).some((unit) => unit.region === id && unit.side !== side && !areFriends(state, unit.side, side));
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
