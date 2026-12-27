import { terrainAt, terrainDef, unitTypeDef } from './battle';
import { allHexes, gridIndex, hexKey, inGrid, neighbors, toOffset, type Hex, type HexKey } from './hex';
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

/** Whether a hex lies at the edge that a side comes from, at most this many columns in. */
export function atHome({ map, home }: BattleState, side: string, hex: Hex, depth = 1): boolean {
  const { col } = toOffset(hex);
  return home !== null && inGrid(map, hex) && (home[side] === 'left' ? col < depth : col >= map.cols - depth);
}

/** Where a side can bring in a reserve: a free hex near its own edge, with no enemy beside it. */
export function entryHexes(state: BattleState, rules: Ruleset, unitType: string, side: string): Hex[] {
  const { moveClass } = unitTypeDef(rules, unitType);
  const taken = new Set(state.units.map(({ hex }) => hexKey(hex)));
  const enemies = new Set(state.units.filter((unit) => unit.side !== side).map(({ hex }) => hexKey(hex)));
  return allHexes(state.map).filter((hex) => atHome(state, side, hex, 2) && !taken.has(hexKey(hex)) &&
    terrainDef(rules, terrainAt(state, hex)!).moveCost[moveClass] !== undefined &&
    !neighbors(hex).some((near) => enemies.has(hexKey(near))));
}

/**
 * Whether a unit could get out by the edge of its own side. Enemies block the hexes they stand on and those beside them, unless
 * a friend stands there. The first step does not count, or nobody in a fight could ever fall back.
 */
export function hasWayOut(state: BattleState, rules: Ruleset, unit: Pick<Unit, 'side' | 'type' | 'hex'>): boolean {
  if (!state.home?.[unit.side] || atHome(state, unit.side, unit.hex)) return true;
  const { moveClass } = unitTypeDef(rules, unit.type);
  const friends = new Set<HexKey>();
  const enemies = new Set<HexKey>();
  const watched = new Set<HexKey>();
  for (const other of state.units) {
    if (other.side === unit.side) friends.add(hexKey(other.hex));
    else {
      enemies.add(hexKey(other.hex));
      for (const near of neighbors(other.hex)) watched.add(hexKey(near));
    }
  }
  const seen = new Set([hexKey(unit.hex)]);
  const open: Hex[] = [unit.hex];
  for (let first = true; open.length > 0; first = false) {
    for (const hex of neighbors(open.shift()!)) {
      const key = hexKey(hex);
      if (seen.has(key) || enemies.has(key) || (!first && watched.has(key) && !friends.has(key))) continue;
      const terrain = terrainAt(state, hex);
      if (terrain === undefined || terrainDef(rules, terrain).moveCost[moveClass] === undefined) continue;
      if (atHome(state, unit.side, hex)) return true;
      seen.add(key);
      open.push(hex);
    }
  }
  return false;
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
