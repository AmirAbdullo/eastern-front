import { hasFor, needsOf, take } from './industry';
import { addTo, mainRegion } from './politics';
import type { CampaignEvent, CampaignState, CampaignUnit, Pocket, Reason, World } from './types';
import {
  areEnemies, areFriends, homeOf, isThere, isWing, menFor, neighborsOf, newUnit, provinceDef, provincesWithin, sizeOf, suppliedProvinces, ticksPerDay,
} from './world';

/*
 * Pockets and prisoners. Troops that are cut off weaken every day, and can lay down their arms at any time. Prisoners are only
 * counted: who holds how many of whom. They cost whoever holds them a little supply, and are something to talk about.
 * A number of prisoners is in HP, like the strength of a unit: one is about a thousand men.
 */

/* ---------- Pockets ---------- */

/** Unsupplied land of a side and its friends around some provinces, without going over the sea. */
function cutOffAround(state: CampaignState, world: World, side: string, start: string): string[] {
  const supplied = suppliedProvinces(state, world, side);
  const found = new Set([start]);
  for (const id of found) {
    const { sea, strait } = provinceDef(world, id);
    for (const next of neighborsOf(world, id)) {
      if (found.has(next) || supplied.has(next) || !areFriends(state, side, state.holders[next]!)) continue;
      if (!sea?.includes(next) || strait?.includes(next)) found.add(next);
    }
  }
  return [...found];
}

/** The enemy who stands around most of some provinces, or null when no enemy is next to them on land. */
export function captorAt(state: Pick<CampaignState, 'holders' | 'factions' | 'wars'>, world: World, side: string, provinces: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const id of provinces) {
    const { sea, strait } = provinceDef(world, id);
    for (const next of neighborsOf(world, id)) {
      const holder = state.holders[next]!;
      if (areEnemies(state, side, holder) && (!sea?.includes(next) || strait?.includes(next))) counts.set(holder, (counts.get(holder) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  for (const [id, count] of counts) if (best === null || count > counts.get(best)!) best = id;
  return best;
}

/** Everybody who is cut off with an enemy around them. A pocket keeps its age as long as somebody in it was there before. */
function findPockets(state: CampaignState, world: World): Pocket[] {
  const hungry = new Map<string, CampaignUnit[]>();
  for (const unit of state.units) {
    if (isWing(world, unit) || suppliedProvinces(state, world, unit.side).has(unit.province)) continue;
    const list = hungry.get(unit.side);
    if (list) list.push(unit);
    else hungry.set(unit.side, [unit]);
  }
  const pockets: Pocket[] = [];
  for (const [side, units] of hungry) {
    const old = state.pockets.filter((pocket) => pocket.side === side);
    const left = new Set(units);
    for (const unit of units) {
      if (!left.has(unit)) continue;
      const provinces = cutOffAround(state, world, side, unit.province);
      const inside = [...left].filter((other) => provinces.includes(other.province));
      for (const other of inside) left.delete(other);
      if (captorAt(state, world, side, provinces) === null) continue;
      const unitIds = inside.map(({ id }) => id);
      const since = Math.min(state.tick, ...old.filter((pocket) => pocket.unitIds.some((id) => unitIds.includes(id))).map((pocket) => pocket.since));
      pockets.push({ side, provinces, unitIds, since });
    }
  }
  return pockets;
}

/** Looks who is cut off after a tick, and tells of new pockets and of those that have been relieved. */
export function watchPockets(state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  if (state.winner) return state;
  const pockets = findPockets(state, world);
  if (pockets.length === 0 && state.pockets.length === 0) return state;
  for (const { side, provinces, unitIds } of pockets) {
    if (state.pockets.some((old) => old.unitIds.some((id) => unitIds.includes(id)))) continue;
    events.push({ type: 'encircled', side, by: captorAt(state, world, side, provinces)!, province: provinces[0]!, units: unitIds.length });
  }
  const there = new Map(state.units.map((unit) => [unit.id, unit]));
  const still = new Set(pockets.flatMap(({ unitIds }) => unitIds));
  for (const { side, unitIds } of state.pockets) {
    if (unitIds.some((id) => still.has(id))) continue;
    const saved = unitIds.flatMap((id) => there.get(id) ?? []);
    if (saved.length > 0) events.push({ type: 'relieved', side, province: saved[0]!.province, units: saved.length });
  }
  return { ...state, pockets };
}

/** The pocket that a side has in a province. */
export const pocketAt = (state: CampaignState, side: string, province: string): Pocket | null =>
  state.pockets.find((pocket) => pocket.side === side && pocket.provinces.includes(province)) ?? null;

/** What units are worth in a fight, tired and hurt ones less. */
export function powerOf({ rules }: World, units: readonly CampaignUnit[]): number {
  const { unitTypes } = rules.battle;
  return units.reduce((sum, { type, hp, org }) => sum + (unitTypes[type]!.cost * hp * (0.4 + (0.6 * org) / 100)) / unitTypes[type]!.hp, 0);
}

/** How many provinces away help can be and still give hope. */
const HELP = 3;

/**
 * Why a pocket would fight on or give up. Above zero together, there is still hope. The same reasons decide for the computer
 * and are shown to a player.
 */
export function hopeOf(state: CampaignState, world: World, { side, provinces, unitIds, since }: Pocket): Reason[] {
  const inside = state.units.filter(({ id }) => unitIds.includes(id));
  if (inside.length === 0) return [];
  const { unitTypes } = world.rules.battle;
  const shape = inside.reduce((sum, { type, hp, org }) => sum + (0.7 * org) / 100 + (0.3 * hp) / unitTypes[type]!.hp, 0) / inside.length;
  const own = powerOf(world, inside);
  const near = new Set(provinces.flatMap((id) => provincesWithin(world, id, 1)));
  const around = powerOf(world, state.units.filter((unit) => near.has(unit.province) && !isWing(world, unit) && areEnemies(state, unit.side, side)));
  // How far friends in supply are, and whether they could fight their way through
  const supplied = suppliedProvinces(state, world, side);
  let relief = 0;
  for (let steps = 1; steps <= HELP && relief === 0; steps++) {
    const reach = new Set(provinces.flatMap((id) => provincesWithin(world, id, steps)));
    const help = powerOf(world, state.units.filter((unit) =>
      reach.has(unit.province) && supplied.has(unit.province) && !isWing(world, unit) && areFriends(state, unit.side, side)));
    if (help > 0) relief = ((HELP + 1 - steps) / HELP) * 1.8 * Math.min(help / Math.max(around, 1), 1);
  }
  const home = provinces.some((id) => id in world.scenario.regions && homeOf(state, world, id) === side && state.factories[id]);
  const reasons: Reason[] = [
    { id: 'shape', weight: 3 * shape - 0.5 },
    { id: 'relief', weight: relief },
    { id: 'odds', weight: -Math.min((0.5 * around) / Math.max(own, 0.1), 1.6) },
    { id: 'time', weight: -(state.tick - since) / ticksPerDay(world) / 40 },
    { id: 'home', weight: home ? 0.7 : 0 },
  ];
  return reasons.filter(({ weight }) => Math.abs(weight) > 0.005);
}

export const sumOf = (reasons: readonly Reason[]): number => reasons.reduce((sum, { weight }) => sum + weight, 0);

/** A pocket lays down its arms: everybody in it goes into captivity. */
export function surrender(state: CampaignState, world: World, pocket: Pocket, events: CampaignEvent[]): CampaignState {
  const { side, provinces, unitIds } = pocket;
  const by = captorAt(state, world, side, provinces);
  const inside = state.units.filter(({ id }) => unitIds.includes(id));
  if (by === null || inside.length === 0) return state;
  const men = inside.reduce((sum, { hp }) => sum + hp, 0);
  events.push({ type: 'surrendered', side, by, province: inside[0]!.province, units: inside.length, men });
  const gone = new Set(unitIds);
  return {
    ...state,
    units: state.units.filter(({ id }) => !gone.has(id)),
    pockets: state.pockets.filter((other) => other !== pocket),
    prisoners: withMore(state.prisoners, by, side, men),
  };
}

/* ---------- Prisoners ---------- */

type Held = CampaignState['prisoners'];

/** A sum with some more prisoners of a side in the hands of another. */
export function withMore(prisoners: Held, holder: string, side: string, men: number): Held {
  return men > 0 ? addTo(prisoners, { [`${holder}|${side}`]: men }) : prisoners;
}

export const heldBy = ({ prisoners }: Pick<CampaignState, 'prisoners'>, holder: string, side: string): number => prisoners[`${holder}|${side}`] ?? 0;

/** Prisoners by the other side: whom a side holds, or who holds its people. The most first. */
export function listOf({ prisoners }: Pick<CampaignState, 'prisoners'>, side: string, which: 'held' | 'lost'): [other: string, men: number][] {
  return Object.entries(prisoners).flatMap(([key, men]): [string, number][] => {
    const [holder, whose] = key.split('|') as [string, string];
    return which === 'held' ? (holder === side ? [[whose, men]] : []) : whose === side ? [[holder, men]] : [];
  }).toSorted((a, b) => b[1] - a[1]);
}

const total = (list: readonly (readonly [string, number])[]): number => list.reduce((sum, [, men]) => sum + men, 0);

/** Share of its rest that an army loses, because its prisoners eat and need guards and trains, too. */
export function burdenOf(state: Pick<CampaignState, 'prisoners' | 'units' | 'training'>, world: World, holder: string): number {
  const held = total(listOf(state, holder, 'held'));
  if (held === 0) return 0;
  const { upkeep, mostUpkeep, perUnit } = world.rules.prisoners;
  return Math.min((upkeep * held) / (perUnit * Math.max(sizeOf(state, holder), 1)), mostUpkeep);
}

/**
 * Some prisoners go home. A part of them takes up arms again at once: first they fill the ranks of units that are in supply, then
 * they form new ones, as far as there is equipment. The rest is missing from the army no longer, which leaves room for others.
 */
export function release(state: CampaignState, world: World, holder: string, side: string, men: number, events: CampaignEvent[]): CampaignState {
  const freed = Math.min(men, heldBy(state, holder, side));
  if (freed <= 0) return state;
  const { [`${holder}|${side}`]: held, ...others } = state.prisoners;
  state = { ...state, prisoners: held! - freed > 0.05 ? { ...others, [`${holder}|${side}`]: held! - freed } : others };
  if (!isThere(state, world, side)) return state;
  const { fit, unitType, perUnit } = world.rules.prisoners;
  const { unitTypes } = world.rules.battle;
  let left = freed * fit;
  const supplied = suppliedProvinces(state, world, side);
  const units = state.units.map((unit) => {
    if (left <= 0 || unit.side !== side || isWing(world, unit) || !supplied.has(unit.province)) return unit;
    const gain = Math.min(unitTypes[unit.type]!.hp - unit.hp, left);
    if (gain <= 0) return unit;
    left -= gain;
    return { ...unit, hp: unit.hp + gain };
  });
  state = { ...state, units };
  const at = mainRegion(state, world, side);
  const needs = needsOf(world, unitType);
  const raised = { ...state.raised };
  const fresh: CampaignUnit[] = [];
  let { pool } = state.industry[side]!;
  while (at !== null && left >= perUnit / 2 && hasFor(pool, needs) && sizeOf(state, side) + fresh.length < menFor(state, world, side)) {
    const unit = newUnit(world, raised, side, world.scenario.regions[at]!.nation ?? side, unitType, at);
    fresh.push({ ...unit, hp: Math.min(left, unit.hp) });
    left -= unit.hp;
    pool = take(pool, needs);
  }
  events.push({ type: 'freed', side, from: holder, men: freed, units: fresh.length });
  return { ...state, raised, units: [...state.units, ...fresh], industry: { ...state.industry, [side]: { ...state.industry[side]!, pool } } };
}

/** Once a day: nobody keeps the men of a friend or of a country it has made peace with, and who has given up keeps nobody. */
export function sendHome(state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  for (const key in state.prisoners) {
    const [holder, side] = key.split('|') as [string, string];
    if (!isThere(state, world, side)) {
      // There is no army left that they could go back to.
      if (!state.factions[side]) state = release(state, world, holder, side, Infinity, events);
    } else if (!isThere(state, world, holder) || state.fallen.includes(holder) || (!areEnemies(state, holder, side) && !isOnHold(state, holder, side))) {
      state = release(state, world, holder, side, Infinity, events);
    }
  }
  return state;
}

/** Whether two sides have only stopped shooting. Until there is peace, they keep their prisoners. */
export function isOnHold({ truces }: Pick<CampaignState, 'truces'>, a: string, b: string): boolean {
  return truces[a < b ? `${a}|${b}` : `${b}|${a}`] !== undefined;
}
