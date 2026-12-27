import { fromOffset, gridIndex, hexKey, inGrid, sameHex, type Hex } from './hex';
import type {
  BattleScenario, BattleState, Ruleset, TerrainDef, Unit, UnitTypeDef, Waiting, Wing, WingPlacement,
} from './types';

/**
 * Builds the opening state of a battle. Throws when the scenario data has a mistake in it.
 * The same seed gives the same luck, so pass a different one for each new battle.
 */
export function createBattle(scenario: BattleScenario, rules: Ruleset, seed = 1): BattleState {
  const fail = (problem: string): never => {
    throw new Error(`Scenario "${scenario.id}": ${problem}`);
  };

  const firstSide = scenario.sides[0] ?? fail('needs at least one side');
  const rows = scenario.map.length;
  const cols = scenario.map[0]?.length ?? 0;
  if (cols === 0) fail('the map is empty');

  const terrain = scenario.map.flatMap((line, row) => {
    if (line.length !== cols) fail(`map row ${row} has ${line.length} hexes, expected ${cols}`);
    return [...line].map((char, col) => {
      const id = scenario.legend[char];
      if (id === undefined || !rules.terrain[id]) {
        return fail(`unknown terrain "${char}" at column ${col}, row ${row}`);
      }
      return id;
    });
  });
  const map = { cols, rows, terrain };

  const taken = new Set<string>();
  const counts = new Map<string, number>();
  /** What units and wings have in common: who they are. */
  const enlist = (placement: WingPlacement, where: string, air: boolean) => {
    const { side, type, nation } = placement;
    const def = rules.unitTypes[type] ?? fail(`unknown unit type: ${where}`);
    if (!scenario.sides.includes(side)) fail(`unknown side: ${where}`);
    if (Boolean(def.air) !== air) fail(`${air ? 'not an air wing' : 'an air wing has no place on the map'}: ${where}`);
    const group = `${side}-${type}`;
    const number = placement.number ?? (counts.get(group) ?? 0) + 1;
    counts.set(group, number);
    const { id = `${group}-${number}`, hp = def.hp } = placement;
    if (hp <= 0 || hp > def.hp) fail(`${hp} HP is not possible: ${where}`);
    return { id, side, ...(nation !== undefined && { nation }), type, number, hp };
  };
  const units = scenario.units.map((placement): Unit => {
    const { side, type, at: [col, row] } = placement;
    const where = `${side} ${type} at column ${col}, row ${row}`;
    const hex = fromOffset(col, row);
    const unit = enlist(placement, where, false);
    const def = rules.unitTypes[type]!;
    if (!inGrid(map, hex)) fail(`off the map: ${where}`);
    if (taken.has(hexKey(hex))) fail(`two units on one hex: ${where}`);
    const ground = rules.terrain[terrain[gridIndex(map, hex)]!]!;
    if (ground.moveCost[def.moveClass] === undefined) fail(`cannot stand on this terrain: ${where}`);
    taken.add(hexKey(hex));
    return { ...unit, hex, movesLeft: def.movement, attacked: false, dug: Math.min(placement.dug ?? 0, rules.combat.control.dugMost), fresh: false };
  });
  const wings = (scenario.wings ?? []).map((placement): Wing => ({
    ...enlist(placement, `${placement.side} ${placement.type}`, true), struck: false, calls: placement.calls ?? rules.combat.control.calls,
  }));
  const reserve = (scenario.reserve ?? []).map((placement): Waiting => enlist(placement, `${placement.side} ${placement.type}`, false));
  if (reserve.some(({ side }) => !scenario.home?.[side])) fail('a reserve needs an edge to come in from');
  const ids = [...units, ...wings, ...reserve].map(({ id }) => id);
  if (new Set(ids).size < ids.length) fail('two units have the same id');

  const objectives = scenario.objectives.map(({ at: [col, row], owner }) => {
    const hex = fromOffset(col, row);
    if (!inGrid(map, hex)) fail(`objective off the map at column ${col}, row ${row}`);
    if (owner !== undefined && !scenario.sides.includes(owner)) fail(`unknown owner "${owner}"`);
    const holder = units.find((unit) => sameHex(unit.hex, hex))?.side;
    return { hex, owner: holder ?? owner ?? null };
  });

  const { limits } = scenario;
  if (limits && (scenario.sides.length !== 2 || !scenario.sides.includes(limits.holder))) {
    fail('limits need two sides, one of them the holder');
  }
  const startHp = Object.fromEntries(scenario.sides.map((side) => [side, armyHp(units, side)]));

  return {
    schema: 3,
    scenarioId: scenario.id,
    seed: seed >>> 0,
    turn: 1,
    sides: [...scenario.sides],
    activeSide: firstSide,
    map,
    objectives,
    units,
    wings,
    reserve,
    committed: false,
    home: scenario.home ?? null,
    captured: {},
    limits: limits ? { ...limits, startHp } : null,
    victory: null,
  };
}

export function armyHp(units: readonly Unit[], side: string): number {
  return units.reduce((sum, unit) => (unit.side === side ? sum + unit.hp : sum), 0);
}

/** An army this weak, or weaker, gives way. Null when armies fight to the end. */
export function breakingPoint({ limits }: BattleState, side: string): number | null {
  if (!limits) return null;
  // Whole HP, and never so high that an army gives way unhurt.
  return Math.floor(limits.startHp[side]! * (1 - limits.giveWay) + 1e-9);
}

export function unitById(state: BattleState, id: string): Unit | undefined {
  return state.units.find((unit) => unit.id === id);
}

export function wingById(state: BattleState, id: string): Wing | undefined {
  return state.wings.find((wing) => wing.id === id);
}

export function unitAt(state: BattleState, hex: Hex): Unit | undefined {
  return state.units.find((unit) => sameHex(unit.hex, hex));
}

/** The terrain id at a hex, or undefined off the map. */
export function terrainAt(state: BattleState, hex: Hex): string | undefined {
  return inGrid(state.map, hex) ? state.map.terrain[gridIndex(state.map, hex)] : undefined;
}

export function terrainDef(rules: Ruleset, id: string): TerrainDef {
  const def = rules.terrain[id];
  if (!def) throw new Error(`Unknown terrain "${id}"`);
  return def;
}

export function unitTypeDef(rules: Ruleset, id: string): UnitTypeDef {
  const def = rules.unitTypes[id];
  if (!def) throw new Error(`Unknown unit type "${id}"`);
  return def;
}
