import { attackersOf, forecast } from '../core/campaign/combat';
import { frontProvinces } from '../core/campaign/groups';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies, areFriends, armyIn, isAtWar, isThere, isWing, neighborsOf, onGround, provinceDef } from '../core/campaign/world';
import { leanPercent, meanOrg } from './campaignText';
import { flowSums, idleFactories, supplySum } from './ledgerSums';

/*
 * What the lamps at the top of the campaign watch for. Each one asks the rules a question, and lists where to look. A lamp that
 * is lit most of the time would soon be overlooked, so the limits are where something can and should be done.
 */

export const alarmIds = ['supply', 'battles', 'worn', 'gaps', 'units', 'factories', 'resources', 'stores'] as const;
export type AlarmId = (typeof alarmIds)[number];

/** Lamps that mean losses are red, the others amber. */
export const isGrave = (id: AlarmId): boolean => id === 'supply' || id === 'battles';

/** Where a click goes: to a province, to an army, or to the board with the factories. */
export type Spot = { readonly province: string } | { readonly group: string } | 'production';

export interface Alarm {
  readonly id: AlarmId;
  /** What the lamp shows. 0 is dark. */
  readonly count: number;
  /** One after the other with each click, the worst first. */
  readonly spots: readonly Spot[];
  /** For lamps that are about goods: which ones. */
  readonly goods?: readonly string[];
}

/** A defense that stands this badly, in percent, is about to fall back. */
const LOSING = 43;
/** An army with less organization than this on average needs rest. */
const WORN = 40;

/** Battles that a side defends and is losing, the worst first. */
export function losingBattles(state: CampaignState, world: World, side: string): string[] {
  return Object.keys(state.battles).flatMap((province) => {
    const defenders = onGround(world, armyIn(state, province));
    if (!defenders.some((unit) => unit.side === side)) return [];
    const attackers = attackersOf(state, world, province);
    if (attackers.length === 0 || !attackers.some((unit) => areEnemies(state, unit.side, side))) return [];
    const lean = leanPercent(1 - forecast(state, world, attackers, defenders, province).balance);
    return lean <= LOSING ? [{ province, lean }] : [];
  }).toSorted((a, b) => a.lean - b.lean).map(({ province }) => province);
}

/** Towns of a side that count for something, with an enemy next door on land and nobody to hold them. The most important first. */
export function openTowns(state: CampaignState, world: World, side: string): string[] {
  const guarded = new Set(state.units.filter((unit) => !isWing(world, unit) && areFriends(state, unit.side, side)).map(({ province }) => province));
  const points = (id: string) => provinceDef(world, id).points ?? 0;
  return frontProvinces(state, world, side).filter((id) => {
    if (state.holders[id] !== side || points(id) === 0 || guarded.has(id)) return false;
    const { sea } = provinceDef(world, id);
    return neighborsOf(world, id).some((near) => !sea?.includes(near) && areEnemies(state, side, state.holders[near]!));
  }).toSorted((a, b) => points(b) - points(a));
}

/** Units on the ground that belong to no army and have nowhere to go, by province, the most first. In peace, that is nothing special. */
export function looseUnits(state: CampaignState, world: World, side: string): Map<string, CampaignUnit[]> {
  const found = new Map<string, CampaignUnit[]>();
  if (!isAtWar(state, world, side)) return found;
  for (const unit of state.units) {
    if (unit.side !== side || unit.group !== null || unit.path.length > 0 || isWing(world, unit)) continue;
    const there = found.get(unit.province);
    if (there) there.push(unit);
    else found.set(unit.province, [unit]);
  }
  return new Map([...found].toSorted((a, b) => b[1].length - a[1].length));
}

function wornArmies(state: CampaignState, side: string): string[] {
  const members = Map.groupBy(state.units.filter((unit) => unit.side === side && unit.group !== null), ({ group }) => group!);
  return [...members].map(([group, units]) => ({ group, org: meanOrg(units) })).filter(({ org }) => org < WORN)
    .toSorted((a, b) => a.org - b.org).map(({ group }) => group);
}

const at = (provinces: Iterable<string>): Spot[] => [...provinces].map((province) => ({ province }));

/** All lamps in their order, lit or not. */
export function alarmsOf(state: CampaignState, world: World, side: string): Alarm[] {
  if (state.winner !== null || !isThere(state, world, side)) return alarmIds.map((id) => ({ id, count: 0, spots: [] }));
  const { cut } = supplySum(state, world, side);
  const battles = losingBattles(state, world, side);
  const worn = wornArmies(state, side);
  const gaps = openTowns(state, world, side);
  const loose = looseUnits(state, world, side);
  const idle = idleFactories(state, world, side);
  const short = flowSums(state, world, side).filter((flow) => flow.short).map(({ id }) => id);
  const { pool } = state.industry[side]!;
  const empty = Object.keys(world.rules.industry.equipment).filter((id) => (pool[id] ?? 0) < 1);
  const sum = (counts: Iterable<number>) => [...counts].reduce((a, b) => a + b, 0);
  return [
    { id: 'supply', count: sum(cut.map(([, units]) => units)), spots: at(cut.map(([province]) => province)) },
    { id: 'battles', count: battles.length, spots: at(battles) },
    { id: 'worn', count: worn.length, spots: worn.map((group) => ({ group })) },
    { id: 'gaps', count: gaps.length, spots: at(gaps) },
    { id: 'units', count: sum([...loose.values()].map(({ length }) => length)), spots: at(loose.keys()) },
    { id: 'factories', count: idle, spots: idle > 0 ? ['production'] : [] },
    { id: 'resources', count: short.length, spots: short.length > 0 ? ['production'] : [], goods: short },
    { id: 'stores', count: empty.length, spots: empty.length > 0 ? ['production'] : [], goods: empty },
  ];
}
