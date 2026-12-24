import { armyHp, breakingPoint, terrainAt, unitById, unitTypeDef, wingById } from './battle';
import { counterattacker, damage, flakSize, hitSize, resolveHit, strikeTargets, targetsOf } from './combat';
import { hexKey, sameHex, type Hex } from './hex';
import { pathTo, reachableHexes } from './movement';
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

  const moved = { ...unit, hex: target.hex, movesLeft: unit.movesLeft - target.cost };
  return claimObjectives(withUnit(state, moved), [
    { type: 'moved', unitId, path: pathTo(reach, to) },
  ]);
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
    { ...attacker, movesLeft: 0, attacked: true },
  );
  state = withUnit(state, {
    ...target,
    hp: result.hpLeft,
    hex: result.retreatTo ?? target.hex,
  });
  events.push({
    type: 'hit', unitId: targetId, byId: unitId, hex: target.hex, damage: result.damage, counter: false,
  });
  if (result.trappedLoss > 0) {
    events.push({
      type: 'trapped', unitId: targetId, hex: target.hex, damage: result.trappedLoss,
    });
  }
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
      { ...attacker, hp, movesLeft: 0, attacked: true },
    );
    events.push({
      type: 'hit', unitId, byId: targetId, hex: attacker.hex, damage: lost, counter: true,
    });
    if (hp === 0) events.push({ type: 'destroyed', unitId });
  }

  return afterLosses(state, events);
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
  const hit = Math.min(hitSize(rules, wing, target.type, terrain, luck.value), target.hp);
  const flak = Math.min(flakSize(rules, terrain, flakLuck.value), wing.hp);

  const state: BattleState = {
    ...withUnit({ ...before, seed: flakLuck.seed }, { ...target, hp: target.hp - hit }),
    wings: before.wings.flatMap((other) => {
      if (other.id !== wingId) return [other];
      return flak < wing.hp ? [{ ...wing, hp: wing.hp - flak, struck: true }] : [];
    }),
  };
  const events: BattleEvent[] = [
    { type: 'hit', unitId: targetId, byId: wingId, hex: target.hex, damage: hit, counter: false },
  ];
  if (hit === target.hp) events.push({ type: 'destroyed', unitId: targetId });
  if (flak > 0) events.push({ type: 'shotAt', wingId, hex: target.hex, damage: flak });
  if (flak === wing.hp) events.push({ type: 'destroyed', unitId: wingId });
  return afterLosses(state, events);
}

/** Flags change hands, and an army can be gone or have had enough. */
function afterLosses(state: BattleState, events: readonly BattleEvent[]): ActionResult {
  const claimed = claimObjectives(state, events);
  const standing = new Set(claimed.state.units.map((unit) => unit.side));
  if (standing.size === 1) return win(claimed, { side: [...standing][0]!, by: 'destruction' });
  const standsFirm = stillFirm(claimed.state);
  return standsFirm ? win(claimed, { side: standsFirm, by: 'rout' }) : claimed;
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
    units: state.units.map((unit) =>
      unit.side === activeSide
        ? { ...unit, movesLeft: unitTypeDef(rules, unit.type).movement, attacked: false }
        : unit,
    ),
    wings: state.wings.map((wing) => (wing.side === activeSide ? { ...wing, struck: false } : wing)),
  };
  const result: ActionResult = {
    state: next,
    events: [{ type: 'turnStarted', side: activeSide }],
  };
  // Holding every objective wins once the others have had a full turn to take one back.
  if (holdsAllObjectives(next, activeSide)) {
    return win(result, { side: activeSide, by: 'objectives' });
  }
  const { limits } = next;
  return limits && next.turn > limits.lastTurn
    ? win(result, { side: limits.holder, by: 'time' })
    : result;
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

function win({ state, events }: ActionResult, victory: Victory): ActionResult {
  return { state: { ...state, victory }, events: [...events, { type: 'won', victory }] };
}
