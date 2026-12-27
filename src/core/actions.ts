import { armyHp, breakingPoint, terrainAt, terrainDef, unitById, unitTypeDef, wingById } from './battle';
import { counterattacker, damage, flakSize, resolveHit, strikeSize, strikeTargets, targetsOf } from './combat';
import { hexKey, sameHex, type Hex } from './hex';
import { entryHexes, hasWayOut, pathTo, reachableHexes } from './movement';
import { nextRandom } from './random';
import type {
  ActionResult, BattleAction, BattleEvent, BattleState, Ruleset, Unit, Victory,
} from './types';

/** Thrown when an action breaks the rules. The state is never changed in that case. */
export class IllegalActionError extends Error {
  override name = 'IllegalActionError';
}

/** The only way a battle changes: takes a state and an action, returns the next state. */
export function applyAction(
  state: BattleState,
  rules: Ruleset,
  action: BattleAction,
): ActionResult {
  if (state.victory) throw new IllegalActionError('The battle is over');
  switch (action.type) {
    case 'move':
      return moveUnit(state, rules, action.unitId, action.to);
    case 'attack':
      return attack(state, rules, action.unitId, action.targetId);
    case 'strike':
      return strike(state, rules, action.wingId, action.targetId);
    case 'holdBack':
      return holdBack(state, rules, action.unitId);
    case 'commit':
      return commit(state, rules, action.unitId, action.to);
    case 'endTurn':
      return endTurn(state, rules);
  }
}

function activeUnit(state: BattleState, id: string): Unit {
  const unit = unitById(state, id);
  if (!unit) throw new IllegalActionError(`No unit "${id}"`);
  if (unit.side !== state.activeSide) throw new IllegalActionError(`It is not ${unit.side}'s turn`);
  return unit;
}

/** Replaces a unit, or removes it when it has no HP left. */
function withUnit(state: BattleState, changed: Unit): BattleState {
  const units = state.units.flatMap((unit) => {
    if (unit.id !== changed.id) return [unit];
    return changed.hp > 0 ? [changed] : [];
  });
  return { ...state, units };
}

/* ---------- Move ---------- */

function moveUnit(state: BattleState, rules: Ruleset, unitId: string, to: Hex): ActionResult {
  const unit = activeUnit(state, unitId);
  if (sameHex(unit.hex, to)) throw new IllegalActionError(`${unitId} is already there`);
  const reach = reachableHexes(state, rules, unit);
  const target = reach.get(hexKey(to));
  if (!target?.canStop) throw new IllegalActionError(`${unitId} cannot move to ${hexKey(to)}`);

  const moved = { ...unit, hex: target.hex, movesLeft: unit.movesLeft - target.cost, dug: 0 };
  return claimObjectives(withUnit(state, moved), [
    { type: 'moved', unitId, path: pathTo(reach, to) },
  ]);
}

/* ---------- The reserve ---------- */

/** Why a unit cannot be held back now, or null when it can. */
export function holdProblem(state: BattleState, rules: Ruleset, unit: Unit): 'late' | 'acted' | 'full' | 'few' | null {
  if (state.turn > 1 || !state.home?.[unit.side]) return 'late';
  if (unit.attacked || unit.fresh || unit.movesLeft < unitTypeDef(rules, unit.type).movement) return 'acted';
  if (state.reserve.filter(({ side }) => side === unit.side).length >= rules.combat.control.reserve) return 'full';
  return state.units.filter(({ side }) => side === unit.side).length < 3 ? 'few' : null;
}

function holdBack(state: BattleState, rules: Ruleset, unitId: string): ActionResult {
  const unit = activeUnit(state, unitId);
  const problem = holdProblem(state, rules, unit);
  if (problem) throw new IllegalActionError(`${unitId} cannot be held back: ${problem}`);
  const { hex, movesLeft: _, attacked: __, dug: ___, fresh: ____, ...waiting } = unit;
  return {
    state: {
      ...withBrought(state, unit.side, -unit.hp),
      units: state.units.filter((other) => other !== unit),
      reserve: [...state.reserve, waiting],
    },
    events: [{ type: 'heldBack', unitId, hex }],
  };
}

function commit(state: BattleState, rules: Ruleset, unitId: string, to: Hex): ActionResult {
  const unit = state.reserve.find(({ id }) => id === unitId);
  if (!unit) throw new IllegalActionError(`No unit "${unitId}" in the reserve`);
  if (unit.side !== state.activeSide) throw new IllegalActionError(`It is not ${unit.side}'s turn`);
  if (state.committed || state.turn < 2) throw new IllegalActionError('No reserve can come in now');
  if (!entryHexes(state, rules, unit.type, unit.side).some((hex) => sameHex(hex, to))) {
    throw new IllegalActionError(`${unitId} cannot come in at ${hexKey(to)}`);
  }
  const arrived: Unit = { ...unit, hex: { q: to.q, r: to.r }, movesLeft: unitTypeDef(rules, unit.type).movement, attacked: false, dug: 0, fresh: true };
  return claimObjectives({
    ...withBrought(state, unit.side, unit.hp),
    units: [...state.units, arrived],
    reserve: state.reserve.filter((other) => other !== unit),
    committed: true,
  }, [{ type: 'committed', unitId, hex: arrived.hex }]);
}

/** An army breaks by what it has on the map, so whoever comes in gives it new heart. */
function withBrought(state: BattleState, side: string, hp: number): BattleState {
  const { limits } = state;
  return limits ? { ...state, limits: { ...limits, startHp: { ...limits.startHp, [side]: limits.startHp[side]! + hp } } } : state;
}

function withCaptured(state: BattleState, unitId: string, hp: number): BattleState {
  return hp > 0 ? { ...state, captured: { ...state.captured, [unitId]: (state.captured[unitId] ?? 0) + hp } } : state;
}

/* ---------- Attack ---------- */

function attack(
  before: BattleState,
  rules: Ruleset,
  unitId: string,
  targetId: string,
): ActionResult {
  const attacker = activeUnit(before, unitId);
  const target = targetsOf(before, rules, attacker).find((unit) => unit.id === targetId);
  if (!target) throw new IllegalActionError(`${unitId} cannot attack ${targetId}`);

  const events: BattleEvent[] = [];
  const luck = nextRandom(before.seed);
  const hit = damage(before, rules, attacker, target, luck.value);
  const result = resolveHit(before, rules, attacker, target, hit);

  // Attacking ends the unit's turn.
  let state = withUnit(
    { ...before, seed: luck.seed },
    { ...attacker, movesLeft: 0, attacked: true, fresh: false },
  );
  state = withUnit(state, {
    ...target,
    hp: result.hpLeft,
    hex: result.retreatTo ?? target.hex,
    dug: result.retreatTo ? 0 : target.dug,
  });
  state = withCaptured(state, targetId, result.captured);
  events.push({
    type: 'hit', unitId: targetId, byId: unitId, hex: target.hex, damage: result.damage, counter: false,
  });
  if (result.trappedLoss > 0) {
    events.push({
      type: 'trapped', unitId: targetId, hex: target.hex, damage: result.trappedLoss,
    });
  }
  if (result.captured > 0) events.push({ type: 'routed', unitId: targetId, hex: target.hex, damage: result.captured });
  if (result.retreatTo) {
    events.push({ type: 'retreated', unitId: targetId, from: target.hex, to: result.retreatTo });
  }
  if (result.hpLeft === 0) events.push({ type: 'destroyed', unitId: targetId });

  const back = counterattacker(rules, attacker, target, result);
  if (back) {
    const backLuck = nextRandom(state.seed);
    const lost = Math.min(damage(state, rules, back, attacker, backLuck.value), attacker.hp);
    const hp = attacker.hp - lost;
    state = withUnit(
      { ...state, seed: backLuck.seed },
      { ...attacker, hp, movesLeft: 0, attacked: true, fresh: false },
    );
    events.push({
      type: 'hit', unitId, byId: targetId, hex: attacker.hex, damage: lost, counter: true,
    });
    if (hp === 0) events.push({ type: 'destroyed', unitId });
  }

  return afterLosses(state, events, rules);
}

/** A wing hits any enemy unit, and the ground shoots back. */
function strike(before: BattleState, rules: Ruleset, wingId: string, targetId: string): ActionResult {
  const wing = wingById(before, wingId);
  if (!wing) throw new IllegalActionError(`No wing "${wingId}"`);
  if (wing.side !== before.activeSide) throw new IllegalActionError(`It is not ${wing.side}'s turn`);
  const target = strikeTargets(before, wing).find((unit) => unit.id === targetId);
  if (!target) throw new IllegalActionError(`${wingId} cannot strike ${targetId}`);

  const terrain = terrainAt(before, target.hex)!;
  const luck = nextRandom(before.seed);
  const flakLuck = nextRandom(luck.seed);
  const hit = Math.min(strikeSize(before, rules, wing, target, luck.value), target.hp);
  const flak = Math.min(flakSize(rules, terrain, flakLuck.value), wing.hp);

  const state: BattleState = {
    ...withUnit({ ...before, seed: flakLuck.seed }, { ...target, hp: target.hp - hit }),
    wings: before.wings.flatMap((other) => {
      if (other.id !== wingId) return [other];
      return flak < wing.hp ? [{ ...wing, hp: wing.hp - flak, struck: true, calls: wing.calls - 1 }] : [];
    }),
  };
  const events: BattleEvent[] = [
    { type: 'hit', unitId: targetId, byId: wingId, hex: target.hex, damage: hit, counter: false },
  ];
  if (hit === target.hp) events.push({ type: 'destroyed', unitId: targetId });
  if (flak > 0) events.push({ type: 'shotAt', wingId, hex: target.hex, damage: flak });
  if (flak === wing.hp) events.push({ type: 'destroyed', unitId: wingId });
  return afterLosses(state, events, rules);
}

/** Flags change hands, and an army can be gone or have had enough. */
function afterLosses(state: BattleState, events: readonly BattleEvent[], rules: Ruleset): ActionResult {
  const claimed = claimObjectives(state, events);
  const standing = new Set(claimed.state.units.map((unit) => unit.side));
  if (standing.size === 1) return win(claimed, { side: [...standing][0]!, by: 'destruction' }, rules);
  const standsFirm = stillFirm(claimed.state);
  return standsFirm ? win(claimed, { side: standsFirm, by: 'rout' }, rules) : claimed;
}

/** The side that wins because the other one has lost too much, or null. */
function stillFirm(state: BattleState): string | null {
  const { limits, sides, units, activeSide } = state;
  if (!limits) return null;
  const broken = sides.filter((side) => armyHp(units, side) <= breakingPoint(state, side)!);
  if (broken.length === 0) return null;
  // One exchange can break both. Then the side that made the attack has kept the upper hand.
  if (broken.length === sides.length) return activeSide;
  return sides.find((side) => !broken.includes(side))!;
}

/* ---------- End of turn ---------- */

function endTurn(state: BattleState, rules: Ruleset): ActionResult {
  const count = state.sides.length;
  const current = state.sides.indexOf(state.activeSide);
  const alive = (side: string) => state.units.some((unit) => unit.side === side);
  // A side with nothing left is skipped.
  let step = 1;
  while (step < count && !alive(state.sides[(current + step) % count]!)) step++;
  const activeSide = state.sides[(current + step) % count]!;

  const next: BattleState = {
    ...state,
    activeSide,
    turn: current + step >= count ? state.turn + 1 : state.turn,
    committed: false,
    units: state.units.map((unit) => {
      if (unit.side !== activeSide) return unit.side === state.activeSide ? settled(state, rules, unit) : unit;
      return { ...unit, movesLeft: unitTypeDef(rules, unit.type).movement, attacked: false };
    }),
    wings: state.wings.map((wing) => (wing.side === activeSide ? { ...wing, struck: false } : wing)),
  };
  const result: ActionResult = {
    state: next,
    events: [{ type: 'turnStarted', side: activeSide }],
  };
  // Holding every objective wins once the others have had a full turn to take one back.
  if (holdsAllObjectives(next, activeSide)) {
    return win(result, { side: activeSide, by: 'objectives' }, rules);
  }
  const { limits } = next;
  return limits && next.turn > limits.lastTurn
    ? win(result, { side: limits.holder, by: 'time' }, rules)
    : result;
}

/** A unit at the end of its turn: whoever has stood still and held their fire has dug in deeper. Nobody digs in water. */
function settled(state: BattleState, rules: Ruleset, unit: Unit): Unit {
  const { moveClass, movement } = unitTypeDef(rules, unit.type);
  const still = !unit.attacked && unit.movesLeft === movement;
  const wet = (terrainDef(rules, terrainAt(state, unit.hex)!).cover[moveClass] ?? 0) < 0;
  const dug = still && !wet ? Math.min(unit.dug + 1, rules.combat.control.dugMost) : unit.dug;
  return dug === unit.dug ? unit : { ...unit, dug };
}

/* ---------- Objectives and winning ---------- */

export function holdsAllObjectives(state: BattleState, side: string): boolean {
  return state.objectives.length > 0 && state.objectives.every(({ owner }) => owner === side);
}

/** Gives every objective to the side whose unit stands on it. */
function claimObjectives(state: BattleState, events: readonly BattleEvent[]): ActionResult {
  const captured: BattleEvent[] = [];
  const objectives = state.objectives.map((objective) => {
    const side = state.units.find((unit) => sameHex(unit.hex, objective.hex))?.side;
    if (side === undefined || side === objective.owner) return objective;
    captured.push({ type: 'captured', hex: objective.hex, side });
    return { ...objective, owner: side };
  });
  return {
    state: captured.length > 0 ? { ...state, objectives } : state,
    events: [...events, ...captured],
  };
}

/** The battle is over. Those of the beaten who have no way out lose a part of their men as prisoners. */
function win({ state, events }: ActionResult, victory: Victory, rules: Ruleset): ActionResult {
  const lost: BattleEvent[] = [];
  let next = state;
  for (const unit of state.units) {
    if (unit.side === victory.side || hasWayOut(state, rules, unit)) continue;
    const captured = Math.ceil(unit.hp * rules.combat.control.routed);
    next = withCaptured(withUnit(next, { ...unit, hp: unit.hp - captured }), unit.id, captured);
    lost.push({ type: 'routed', unitId: unit.id, hex: unit.hex, damage: captured });
    if (captured === unit.hp) lost.push({ type: 'destroyed', unitId: unit.id });
  }
  return { state: { ...next, victory }, events: [...events, ...lost, { type: 'won', victory }] };
}
