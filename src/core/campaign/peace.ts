import { dissolve, goBack } from './politics';
import type { CampaignEvent, CampaignState, PeaceTerms, World } from './types';
import { areEnemies, areFriends, isAtWar, isThere, pairOf, provincesOf, ticksPerDay } from './world';

/*
 * How wars end before one side is beaten: an armistice, in which the guns fall silent for a while, and a peace between two countries
 * and those they sign for.
 */

/** Days after a peace in which none of those who signed it attacks another one. */
export const PEACE_DAYS = 365;

/** Factories of a country at the start. That does not change, unlike what it has left. */
const sizes = new WeakMap<World, Map<string, number>>();
function sizeOf(world: World, side: string): number {
  let known = sizes.get(world);
  if (!known) {
    sizes.set(world, (known = new Map()));
    for (const { home, factories = 0 } of Object.values(world.scenario.regions)) known.set(home, (known.get(home) ?? 0) + factories);
  }
  return known.get(side) ?? 0;
}

/** Whether a country signs for others. Without a list of great powers, the biggest of a faction does. */
export function isMajor(state: Pick<CampaignState, 'factions'>, world: World, side: string): boolean {
  const { majors } = world.scenario;
  if (majors) return majors.includes(side);
  return !world.scenario.sides.some((other) => state.factions[other] === state.factions[side] && sizeOf(world, other) > sizeOf(world, side));
}

/**
 * Those a country signs for when it talks to another one: itself, and for a great power also the small countries of its faction and
 * the friends who have lost their capital, as far as they are at war with the other one. With a small country, one of a faction
 * signs for all of them.
 */
export function partiesOf(state: CampaignState, world: World, side: string, other: string): string[] {
  const faction = state.factions[side];
  if (faction === undefined || !isMajor(state, world, side)) return [side];
  const isSmall = !isMajor(state, world, other);
  const { sides, capitals = {} } = world.scenario;
  return [side, ...sides.filter((id) => {
    if (id === side || state.factions[id] !== faction || !areFriends(state, side, id) || !areEnemies(state, id, other)) return false;
    const capital = capitals[id];
    return isSmall || !isMajor(state, world, id) || (capital !== undefined && state.holders[capital] !== id);
  })];
}

/** All pairs of enemies between two groups of countries. */
const quarrels = (state: CampaignState, ours: readonly string[], theirs: readonly string[]): string[] =>
  ours.flatMap((a) => theirs.filter((b) => areEnemies(state, a, b)).map((b) => pairOf(a, b)));

/** Nobody goes on with an attack on somebody they may not attack any more. */
function holdFire(state: CampaignState, pairs: ReadonlySet<string>): CampaignState {
  const isOver = (a: string, b: string) => pairs.has(pairOf(a, b));
  return {
    ...state,
    units: state.units.map((unit) => (unit.path.some((id) => isOver(unit.side, state.holders[id]!)) ? { ...unit, path: [], covered: 0 } : unit)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([, { attacker, defender }]) => !isOver(attacker, defender))),
  };
}

export function stopShooting(state: CampaignState, world: World, side: string, other: string, days: number, events: CampaignEvent[]): CampaignState {
  const pairs = quarrels(state, partiesOf(state, world, side, other), partiesOf(state, world, other, side));
  const until = state.tick + days * ticksPerDay(world);
  events.push({ type: 'armistice', side, with: other, until });
  return holdFire({ ...state, truces: { ...state.truces, ...Object.fromEntries(pairs.map((pair) => [pair, until])) } }, new Set(pairs));
}

/** Once a day: an armistice runs out, or the time after a peace in which nobody starts again. */
export function endTruces(state: CampaignState, events: CampaignEvent[]): CampaignState {
  const over = Object.keys(state.truces).filter((pair) => state.truces[pair]! <= state.tick);
  if (over.length === 0) return state;
  for (const pair of over) {
    const [side, other] = pair.split('|') as [string, string];
    if (state.wars.includes(pair)) events.push({ type: 'truceOver', side, with: other });
  }
  return { ...state, truces: Object.fromEntries(Object.entries(state.truces).filter(([pair]) => !over.includes(pair))) };
}

/** Regions that change hands with a peace: who has them after it. */
export function settlement(state: CampaignState, world: World, side: string, other: string, terms: PeaceTerms): Readonly<Record<string, string>> {
  const [ours, theirs] = [partiesOf(state, world, side, other), partiesOf(state, world, other, side)];
  const across = (a: string, b: string) => (ours.includes(a) && theirs.includes(b)) || (theirs.includes(a) && ours.includes(b));
  return Object.fromEntries(Object.keys(state.owners).flatMap((region) => {
    const [owner, home] = [state.owners[region]!, state.homes[region]!];
    if (!across(owner, home)) return [];
    return [[region, terms === 'before' ? home : owner]];
  }));
}

/**
 * Peace between two countries and those they sign for. Either everybody keeps the regions they run, for good, or all of them go back to
 * where they were. Troops on the wrong side of the new border go home, and prisoners do as well.
 */
export function makePeace(state: CampaignState, world: World, side: string, other: string, terms: PeaceTerms, events: CampaignEvent[]): CampaignState {
  const [ours, theirs] = [partiesOf(state, world, side, other), partiesOf(state, world, other, side)];
  const pairs = new Set(quarrels(state, ours, theirs));
  const after = settlement(state, world, side, other, terms);
  events.push({ type: 'peace', side, with: other, terms });
  state = holdFire(state, pairs);
  const isParty = (id: string) => ours.includes(id) || theirs.includes(id);
  // Every province goes to whoever runs its region, unless somebody holds it who has not signed.
  const holders = { ...state.holders };
  const moved = new Set<string>();
  for (const region in state.owners) {
    const to = after[region] ?? state.owners[region]!;
    if (!isParty(to)) continue;
    for (const id of provincesOf(world, region)) {
      const holder = holders[id]!;
      if (holder === to || !isParty(holder) || (areFriends(state, holder, to) && after[region] === undefined)) continue;
      holders[id] = to;
      moved.add(id);
    }
  }
  const owners = { ...state.owners, ...after };
  let next: CampaignState = {
    ...state, holders, owners, homes: { ...state.homes, ...after },
    wars: state.wars.filter((pair) => !pairs.has(pair)), truces: { ...state.truces, ...Object.fromEntries([...pairs].map((pair) => [pair, state.tick + PEACE_DAYS * ticksPerDay(world)])) },
    training: state.training.filter((order) => owners[order.region] === order.side),
  };
  // First those who stand on land that is somebody else's now, and then those who are only guests in a country that is at peace with them.
  next = { ...next, units: goBack(next, world, new Set(next.units.filter((unit) => !areFriends(next, next.holders[unit.province]!, unit.side)).map((unit) => unit.province))) };
  for (const id of [...ours, ...theirs]) if (!isThere(next, world, id) && isThere(state, world, id)) next = dissolve(next, id);
  // A small country that makes a peace of its own leaves those who fight on, unless it has another war in common with them.
  for (const [id, foe] of [[side, other], [other, side]] as const) {
    const fightsOn = Object.keys(next.factions).some((friend) => friend !== id && areFriends(next, friend, id) && areEnemies(next, friend, foe));
    if (!fightsOn || isMajor(next, world, id) || isAtWar(next, world, id)) continue;
    const { [id]: _, ...factions } = next.factions;
    next = { ...next, factions };
  }
  // Plans across land that has changed hands are off. Those of others go on.
  const isOff = ({ side: of, plan }: CampaignState['groups'][number]) => isParty(of) || (plan?.provinces.some((id) => moved.has(id)) ?? false);
  return moved.size === 0 ? next : { ...next, groups: next.groups.map((group) => (isOff(group) ? { ...group, plan: null, running: false } : group)) };
}

/** What each side runs of the other's land, in regions. */
export const occupied = (state: CampaignState, side: string, of: string): string[] =>
  Object.keys(state.owners).filter((region) => state.owners[region] === side && state.homes[region] === of);

