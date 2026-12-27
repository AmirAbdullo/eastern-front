import { helpFor, openedUp, treeOf, focusStatus } from '../core/campaign/focus';
import {
  aidFor, BUILDING, factoriesOf, lineIds, missingOf, outputOf, resourcesOf, supplyOf, wearOf,
} from '../core/campaign/industry';
import { enemiesOf } from '../core/campaign/politics';
import { burdenOf, listOf } from '../core/campaign/prisoners';
import type { Amounts, CampaignState, World } from '../core/campaign/types';
import { dayOf, isAtWar, isThere, menFor, missingMen, sizeOf, suppliedProvinces } from '../core/campaign/world';

/*
 * What a country has, as the ledger at the top of the campaign shows it. Every number comes from the rules of the game. What the
 * rules do not know, such as a store of oil, has no place here.
 */

export interface LineSum {
  readonly id: string;
  readonly factories: number;
  /** Equipment, or for building the share of a factory, in a month. */
  readonly made: number;
  /** What it lacks, or null when it runs at full speed. */
  readonly short: string | null;
}

export interface StoreSum {
  readonly id: string;
  readonly stock: number;
  /** In a month: from the own lines, from others, and what the units wear out. */
  readonly made: number;
  readonly sent: number;
  readonly worn: number;
  /** What it would take to bring all units back to full strength. */
  readonly missing: number;
}

export interface FlowSum {
  readonly id: string;
  /** From the states, from outside the map, from focuses, and from friends who can spare it. */
  readonly states: number;
  readonly imports: number;
  readonly focuses: number;
  readonly friends: number;
  readonly have: number;
  readonly need: number;
  readonly short: boolean;
}

export interface Factories {
  readonly all: number;
  readonly idle: number;
  readonly lines: readonly LineSum[];
}

export function factorySums(state: CampaignState, world: World, side: string): Factories {
  const all = factoriesOf(state, world, side);
  const { lines } = state.industry[side]!;
  const sums = lineIds(world).map((id): LineSum => ({
    id, factories: lines[id]!.factories, made: outputOf(state, world, side, id),
    short: lines[id]!.factories > 0 ? supplyOf(state, world, side, id).short : null,
  }));
  return { all, idle: idleFactories(state, world, side), lines: sums };
}

/** Factories that work on nothing. */
export function idleFactories(state: CampaignState, world: World, side: string): number {
  const busy = Object.values(state.industry[side]!.lines).reduce((sum, { factories }) => sum + factories, 0);
  return Math.max(factoriesOf(state, world, side) - busy, 0);
}

/** What others give a side in a month, from outside the map and by their focuses. */
export function aidNow(state: CampaignState, world: World, side: string): Amounts {
  const sum: Record<string, number> = { ...aidFor(world, side, dayOf(world, state.tick)) };
  const help = helpFor(state, world, side);
  for (const kind in help) sum[kind] = (sum[kind] ?? 0) + help[kind]!;
  return sum;
}

export function storeSums(state: CampaignState, world: World, side: string): StoreSum[] {
  const { pool } = state.industry[side]!;
  const [worn, missing, sent] = [wearOf(state, world, side), missingOf(state, world, side), aidNow(state, world, side)];
  return lineIds(world).filter((id) => id !== BUILDING).map((id) => ({
    id, stock: Math.floor(pool[id] ?? 0), made: outputOf(state, world, side, id), sent: sent[id] ?? 0, worn: worn[id] ?? 0, missing: missing[id] ?? 0,
  }));
}

export function flowSums(state: CampaignState, world: World, side: string): FlowSum[] {
  const imports = world.scenario.imports?.[side] ?? {};
  const opened = openedUp(state, world, side);
  return Object.entries(resourcesOf(state, world, side)).map(([id, { own, need, got }]) => {
    const [traded, focuses] = [imports[id] ?? 0, opened[id] ?? 0];
    return {
      id, states: own - traded - focuses, imports: traded, focuses, friends: Math.max(got - Math.min(own, need), 0),
      have: Math.max(own, got), need, short: got < need - 0.05,
    };
  });
}

export interface MenSum {
  readonly field: number;
  readonly training: number;
  /** The most units there can be now, and in a war. Infinity where nobody counts. */
  readonly most: number;
  readonly inWar: number;
  readonly atWar: boolean;
  /** Its men in captivity and its prisoners, in HP, and the units it cannot raise for the ones, and the rest it loses to the others. */
  readonly captive: number;
  readonly held: number;
  readonly missing: number;
  readonly burden: number;
}

export function menSum(state: CampaignState, world: World, side: string): MenSum {
  const training = state.training.filter((order) => order.side === side).length;
  return {
    field: sizeOf(state, side) - training, training, most: menFor(state, world, side), inWar: world.scenario.men?.[side] ?? Infinity,
    atWar: isAtWar(state, world, side),
    captive: listOf(state, side, 'lost').reduce((sum, [, men]) => sum + men, 0),
    held: listOf(state, side, 'held').reduce((sum, [, men]) => sum + men, 0),
    missing: missingMen(state, world, side), burden: burdenOf(state, world, side),
  };
}

export interface SupplySum {
  readonly units: number;
  /** The provinces with units that no supply gets to, the most units first. */
  readonly cut: readonly (readonly [province: string, units: number])[];
  /** From 0 to 1. A country without an army lacks nothing. */
  readonly share: number;
}

export function supplySum(state: CampaignState, world: World, side: string): SupplySum {
  const supplied = suppliedProvinces(state, world, side);
  const cut = new Map<string, number>();
  let units = 0;
  let hungry = 0;
  for (const unit of state.units) {
    if (unit.side !== side) continue;
    units++;
    if (supplied.has(unit.province)) continue;
    hungry++;
    cut.set(unit.province, (cut.get(unit.province) ?? 0) + 1);
  }
  return { units, cut: [...cut].toSorted((a, b) => b[1] - a[1]), share: units === 0 ? 1 : 1 - hungry / units };
}

export interface PoliticsSum {
  readonly done: number;
  readonly all: number;
  /** Focuses that could start right now. */
  readonly open: number;
  readonly current: string | null;
  readonly faction: string | null;
  readonly enemies: number;
}

export function politicsSum(state: CampaignState, world: World, side: string): PoliticsSum {
  const ids = Object.keys(treeOf(world, side));
  const own = state.focus[side];
  return {
    done: own?.done.length ?? 0, all: ids.length,
    open: ids.filter((id) => focusStatus(state, world, side, id) === 'open').length,
    current: own?.current ?? null, faction: state.factions[side] ?? null,
    enemies: enemiesOf(state, side).filter((id) => isThere(state, world, id)).length,
  };
}
