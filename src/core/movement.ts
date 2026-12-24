import { terrainAt, terrainDef, unitTypeDef } from './battle';
import { gridIndex, hexKey, inGrid, neighbors, type Hex, type HexKey } from './hex';
import type { BattleMap, BattleState, Ruleset, Unit } from './types';

export interface ReachedHex {
  readonly hex: Hex;
  /** Movement points spent to get here. */
  readonly cost: number;
  /** The hex before this one on the cheapest path. Null at the start. */
  readonly from: HexKey | null;
  /** False on a hex held by a friendly unit: it can be passed through, not stopped on. */
  readonly canStop: boolean;
}

export type Reach = ReadonlyMap<HexKey, ReachedHex>;

/** Movement points this unit pays to enter a hex, or undefined if it never can. */
export function enterCost(
  state: BattleState,
  rules: Ruleset,
  unit: Unit,
  hex: Hex,
): number | undefined {
  const terrain = terrainAt(state, hex);
  if (terrain === undefined) return undefined;
  return terrainDef(rules, terrain).moveCost[unitTypeDef(rules, unit.type).moveClass];
}

/**
 * Every hex the unit can get to with the movement it has left, with the cheapest path to each.
 * Enemy units block the way. The unit's own hex is included at cost 0.
 */
export function reachableHexes(state: BattleState, rules: Ruleset, unit: Unit): Reach {
  const occupants = new Map(state.units.map((other) => [hexKey(other.hex), other]));
  const startKey = hexKey(unit.hex);
  const start: ReachedHex = { hex: unit.hex, cost: 0, from: null, canStop: true };
  const open = new Map<HexKey, ReachedHex>([[startKey, start]]);
  const done = new Map<HexKey, ReachedHex>();

  while (open.size > 0) {
    // Cheapest first; on a tie the one found first, so the result never varies.
    let next: [HexKey, ReachedHex] | undefined;
    for (const entry of open) {
      if (!next || entry[1].cost < next[1].cost) next = entry;
    }
    const [key, current] = next!;
    open.delete(key);
    done.set(key, current);

    for (const hex of neighbors(current.hex)) {
      const hexId = hexKey(hex);
      if (done.has(hexId)) continue;
      const occupant = occupants.get(hexId);
      if (occupant && occupant.side !== unit.side) continue;
      const step = enterCost(state, rules, unit, hex);
      if (step === undefined) continue;
      const cost = current.cost + step;
      if (cost > unit.movesLeft) continue;
      const known = open.get(hexId);
      if (known && known.cost <= cost) continue;
      open.set(hexId, { hex, cost, from: key, canStop: occupant === undefined });
    }
  }
  return done;
}

/** The hexes from the unit to the target, both included. Empty when the target is out of reach. */
export function pathTo(reach: Reach, target: Hex): Hex[] {
  const path: Hex[] = [];
  let step = reach.get(hexKey(target));
  while (step) {
    path.unshift(step.hex);
    step = step.from === null ? undefined : reach.get(step.from);
  }
  return path;
}

/** The terrain of a battle never changes, so each table is worked out once per map. */
const travelTables = new WeakMap<Ruleset, WeakMap<BattleMap, Map<string, readonly number[]>>>();

/**
 * Movement points a unit of this type needs from every hex to the goal, ignoring other units.
 * Row by row, like the map; Infinity where there is no way.
 */
export function travelCosts(
  state: BattleState,
  rules: Ruleset,
  unitType: string,
  goal: Hex,
): readonly number[] {
  const { map } = state;
  const byMap = travelTables.get(rules) ?? new WeakMap();
  travelTables.set(rules, byMap);
  const tables = byMap.get(map) ?? new Map<string, readonly number[]>();
  byMap.set(map, tables);
  const { moveClass } = unitTypeDef(rules, unitType);
  const key = `${moveClass} ${hexKey(goal)}`;
  const known = tables.get(key);
  if (known) return known;

  const costs = new Array<number>(map.cols * map.rows).fill(Infinity);
  const open = new Set<Hex>([goal]);
  costs[gridIndex(map, goal)] = 0;
  while (open.size > 0) {
    let current: Hex | undefined;
    for (const hex of open) {
      if (!current || costs[gridIndex(map, hex)]! < costs[gridIndex(map, current)]!) current = hex;
    }
    open.delete(current!);
    // Walking backwards from the goal: the step from a neighbor costs what entering this hex costs.
    const step = terrainDef(rules, terrainAt(state, current!)!).moveCost[moveClass];
    if (step === undefined) continue;
    const cost = costs[gridIndex(map, current!)]! + step;
    for (const hex of neighbors(current!)) {
      if (!inGrid(map, hex) || cost >= costs[gridIndex(map, hex)]!) continue;
      costs[gridIndex(map, hex)] = cost;
      for (const other of open) if (hexKey(other) === hexKey(hex)) open.delete(other);
      open.add(hex);
    }
  }
  tables.set(key, costs);
  return costs;
}
