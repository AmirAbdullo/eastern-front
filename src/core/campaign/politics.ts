import type { Amounts, CampaignEvent, CampaignState, World } from './types';
import { areEnemies, areFriends, neighborsOf, onGround, pairOf } from './world';

/*
 * What sides do to each other besides fighting: declare war, take each other's side, and take over land without
 * a battle. Each function returns the new state, and adds what happened to the events.
 */

/** Whether a side is part of this campaign and still has land. */
export function isThere(state: Pick<CampaignState, 'owners'>, world: World, side: string): boolean {
  if (!world.scenario.sides.includes(side)) return false;
  for (const id in state.owners) if (state.owners[id] === side) return true;
  return false;
}

export function isAtWar(state: Pick<CampaignState, 'wars' | 'factions'>, side: string, on?: string): boolean {
  if (on !== undefined) return areEnemies(state, side, on);
  return state.wars.some((pair) => pair.startsWith(`${side}|`) || pair.endsWith(`|${side}`));
}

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
  const { sides, followers = [] } = world.scenario;
  const there = sides.filter((id) => isThere(state, world, id));
  const attackers = [side, ...there.filter((id) => id !== side && followers.includes(id) && areFriends(state, id, side))];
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
  const units = state.units.flatMap((unit) => {
    if (!taken.includes(unit.region) || areFriends(state, unit.side, side)) return [unit];
    const back = neighborsOf(world, unit.region).find((id) => areFriends(state, owners[id]!, unit.side));
    return back === undefined ? [] : [{ ...unit, region: back, path: [], covered: 0, dug: 0 }];
  });
  const next = {
    ...state, owners, homes, units,
    training: state.training.filter((order) => !taken.includes(order.region)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([id]) => !taken.includes(id))),
  };
  // An army without land is an army no more.
  const gone = [...losers].filter((id) => !isThere(next, world, id));
  return gone.reduce<CampaignState>((now, id) => dissolve(now, id), next);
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
