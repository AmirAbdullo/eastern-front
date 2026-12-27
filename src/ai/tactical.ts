import { holdsAllObjectives } from '../core/actions';
import { armyHp, breakingPoint, unitTypeDef } from '../core/battle';
import { damage, forecast, forecastStrike, strikeTargets, targetsOf } from '../core/combat';
import { allHexes, gridIndex, hexDistance, hexKey, sameHex, type Hex, type HexKey } from '../core/hex';
import { entryHexes, reachableHexes, travelCosts } from '../core/movement';
import type { BattleAction, BattleState, Ruleset, Unit, Wing } from '../core/types';

/**
 * How much each thing counts, in units of UnitTypeDef.cost.
 */
export interface TacticalWeights {
  /** Times the cost of what is lost, on either side. */
  readonly damage: number;
  /** Extra for destroying a unit, times its cost. */
  readonly kill: number;
  /** Extra for attacking a unit that has already lost HP, times the share it lost. */
  readonly weakened: number;
  /** Extra for driving a unit back, and for driving it off an objective. */
  readonly driveOff: number;
  readonly driveOffFlag: number;
  /** Extra for attacks the target cannot answer, so guns fire before others charge. */
  readonly noReply: number;
  /** Taking an objective; taking the last one missing; taking one when losing is the alternative. */
  readonly capture: number;
  readonly lastFlag: number;
  readonly rescue: number;
  /** Standing on an own objective that the enemy can reach. */
  readonly hold: number;
  /** Lost per turn of travel to the unit's goal. */
  readonly approach: number;
  /** Times the cost of what the enemy may destroy in its next turn. */
  readonly danger: number;
  /** How much of its caution a side loses each turn, so that nobody waits forever. */
  readonly patience: number;
  /** Lost by guns with no friend between them and the nearest enemy. */
  readonly exposedGuns: number;
  /** Standing in front of own guns. */
  readonly screen: number;
  /** For each friend next to it, up to two. */
  readonly company: number;
  /** What a call for the air force has to be worth early in a battle, while few are left. */
  readonly call: number;
  /** The reserve comes in when an army has only this share of what it can lose left, or from this turn on. */
  readonly commitAt: number;
  readonly commitTurn: number;
  /** Size of the random part, so that two battles do not open the same way. */
  readonly whim: number;
}

/** What stays the same while the side to move weighs its next step. */
interface Situation {
  readonly state: BattleState;
  readonly rules: Ruleset;
  readonly weights: TacticalWeights;
  readonly friends: readonly Unit[];
  readonly enemies: readonly Unit[];
  /** The hexes each enemy could attack in its next turn. */
  readonly threats: ReadonlyMap<string, ReadonlySet<HexKey>>;
  readonly goals: ReadonlyMap<string, Hex>;
  /** How much own losses count right now: less for the stronger side, and less every turn. */
  readonly caution: number;
}

interface Plan {
  readonly gain: number;
  readonly actions: readonly BattleAction[];
}

/** A plan has to beat doing nothing by this much. */
const WORTH_IT = 0.15;

/**
 * The next thing the side to move should do: a move, an attack, a move followed by an attack, a
 * strike from the air, or ending the turn. Call it again after carrying it out. It sees only what a player can see and
 * acts through the same rules.
 */
export function planNextStep(
  state: BattleState,
  rules: Ruleset,
  weights: TacticalWeights,
): readonly BattleAction[] {
  const situation = assess(state, rules, weights);
  let best: Plan | null = null;
  for (const unit of situation.friends) {
    const plan = bestPlan(situation, unit);
    if (plan && (!best || plan.gain > best.gain)) best = plan;
  }
  for (const wing of state.wings) {
    if (wing.side !== state.activeSide) continue;
    const plan = bestStrike(situation, wing);
    if (plan && (!best || plan.gain > best.gain)) best = plan;
  }
  return callReserve(situation) ?? (best ? best.actions : [{ type: 'endTurn' }]);
}

/** Brings in a unit that waits, once the battle needs it: where it is safest and closest to what matters. */
function callReserve(situation: Situation): readonly BattleAction[] | null {
  const { state, rules, weights, friends } = situation;
  const unit = state.reserve.find(({ side }) => side === state.activeSide);
  if (!unit || state.committed || state.turn < 2) return null;
  const breaks = breakingPoint(state, unit.side) ?? 0;
  const spare = armyHp(state.units, unit.side) - breaks;
  const lost = state.objectives.some(({ hex, owner }) => owner !== unit.side && hexDistance(hex, friends[0]!.hex) <= 3);
  if (spare > weights.commitAt * breaks && state.turn < weights.commitTurn && !lost) return null;
  const movesLeft = unitTypeDef(rules, unit.type).movement;
  let best: { readonly to: Hex; readonly value: number } | null = null;
  for (const to of entryHexes(state, rules, unit.type, unit.side)) {
    const value = placeValue(situation, { ...unit, hex: to, movesLeft, attacked: false, dug: 0, fresh: true }, to);
    if (!best || value > best.value) best = { to, value };
  }
  return best && [{ type: 'commit', unitId: unit.id, to: best.to }];
}

function assess(state: BattleState, rules: Ruleset, weights: TacticalWeights): Situation {
  const friends = state.units.filter((unit) => unit.side === state.activeSide);
  const enemies = state.units.filter((unit) => unit.side !== state.activeSide);
  const threats = new Map(enemies.map((enemy) => [enemy.id, threatenedBy(state, rules, enemy)]));
  // Without units on one side the battle is over, so neither sum is ever 0.
  const strength = (units: readonly Unit[]) =>
    units.reduce((sum, { type, hp }) => {
      const def = unitTypeDef(rules, type);
      return sum + def.cost * (0.5 + hp / def.hp / 2);
    }, 0);
  const odds = Math.min(1.4, Math.max(0.5, strength(enemies) / strength(friends)));
  const caution = odds * Math.max(0.1, 1 - weights.patience * state.turn);
  const goals = chooseGoals(state, rules, friends, enemies, caution);
  return { state, rules, weights, friends, enemies, threats, goals, caution };
}

/** Every hex the unit could attack in its next turn, after moving. */
function threatenedBy(state: BattleState, rules: Ruleset, unit: Unit): Set<HexKey> {
  const { movement, range: [min, max] } = unitTypeDef(rules, unit.type);
  const stops = [...reachableHexes(state, rules, { ...unit, movesLeft: movement }).values()]
    .filter((step) => step.canStop);
  const inRange = (hex: Hex) =>
    stops.some((stop) => {
      const distance = hexDistance(stop.hex, hex);
      return distance >= min && distance <= max;
    });
  return new Set(allHexes(state.map).filter(inRange).map(hexKey));
}

function isGun(rules: Ruleset, unit: Unit): boolean {
  return unitTypeDef(rules, unit.type).range[0] > 1;
}

/** Turns the unit needs to get from a hex to the goal, as a fraction. */
function turnsTo(state: BattleState, rules: Ruleset, unit: Unit, from: Hex, goal: Hex): number {
  const cost = travelCosts(state, rules, unit.type, goal)[gridIndex(state.map, from)]!;
  return cost / unitTypeDef(rules, unit.type).movement;
}

/* ---------- Goals: which objective each unit works on ---------- */

/** An enemy this many turns away from an own objective makes it need defenders. */
const ALARM_TURNS = 2;
/** Below this much caution a side leaves its objectives alone and sends everyone forward. */
const ALL_OUT = 0.55;
/** Above this much caution a side that wins by holding out stays on its flags. */
const PATIENT = 0.55;

function chooseGoals(
  state: BattleState,
  rules: Ruleset,
  friends: readonly Unit[],
  enemies: readonly Unit[],
  caution: number,
): Map<string, Hex> {
  // With time on our side, there is no need to go anywhere: stay with what the enemy has to take.
  const waits = state.limits?.holder === state.activeSide && caution > PATIENT;
  const held = state.objectives.filter(({ owner }) => owner === state.activeSide).length;
  const tasks = state.objectives.map(({ hex, owner }) => {
    const near = enemies.filter((unit) => turnsTo(state, rules, unit, unit.hex, hex) <= ALARM_TURNS);
    const own = owner === state.activeSide;
    // A small guard for what is threatened, so that the rest is free to attack.
    const guard = near.length > 0 && caution > ALL_OUT ? 1 + Math.floor(near.length / 3) : 0;
    if (waits && held > 0) return { hex, own, wanted: own ? Math.ceil(friends.length / held) : 0 };
    return { hex, own, wanted: own ? guard : Math.max(2, near.length + 1) };
  });
  const goals = new Map<string, Hex>();
  const pairs = friends.flatMap((unit) =>
    tasks.map((task) => ({ unit, task, turns: turnsTo(state, rules, unit, unit.hex, task.hex) })),
  );
  pairs.sort((a, b) => a.turns - b.turns);
  for (const { unit, task } of pairs) {
    if (goals.has(unit.id) || task.wanted <= 0) continue;
    goals.set(unit.id, task.hex);
    task.wanted--;
  }

  // Everyone left over goes for the nearest objective to take, or for the nearest enemy.
  for (const unit of friends) {
    if (goals.has(unit.id)) continue;
    const places = tasks.filter((task) => !task.own).map((task) => task.hex);
    const nearest = (places.length > 0 ? places : enemies.map((enemy) => enemy.hex))
      .map((hex) => ({ hex, turns: turnsTo(state, rules, unit, unit.hex, hex) }))
      .sort((a, b) => a.turns - b.turns)[0];
    if (nearest) goals.set(unit.id, nearest.hex);
  }
  return goals;
}

/* ---------- Weighing one unit's options ---------- */

function bestPlan(situation: Situation, unit: Unit): Plan | null {
  const { state, rules } = situation;
  const stay = placeValue(situation, unit, unit.hex);
  let best: Plan | null = null;
  const consider = (value: number, actions: readonly BattleAction[]) => {
    const gain = value - stay;
    if (gain > WORTH_IT && (!best || gain > best.gain)) best = { gain, actions };
  };

  for (const { hex, canStop } of reachableHexes(state, rules, unit).values()) {
    if (!canStop) continue;
    const there: Unit = { ...unit, hex, dug: sameHex(hex, unit.hex) ? unit.dug : 0 };
    const move: BattleAction[] = sameHex(hex, unit.hex)
      ? []
      : [{ type: 'move', unitId: unit.id, to: hex }];
    if (move.length > 0) consider(placeValue(situation, unit, hex), move);

    const targets = targetsOf(state, rules, there);
    if (targets.length === 0) continue;
    const after = { ...state, units: state.units.map((u) => (u.id === unit.id ? there : u)) };
    for (const target of targets) {
      const fight = attackValue(situation, after, there, target);
      const place = placeValue(situation, there, hex, { target, ...fight });
      consider(fight.value + place, [
        ...move,
        { type: 'attack', unitId: unit.id, targetId: target.id },
      ]);
    }
  }
  return best;
}

/** The strike that gains the most. Calls are few, so early in a battle it has to be a good one. */
function bestStrike({ state, rules, weights, caution }: Situation, wing: Wing): Plan | null {
  const own = unitTypeDef(rules, wing.type);
  const price = Math.min(1, caution) * weights.damage;
  const left = state.limits ? state.limits.lastTurn - state.turn + 1 : wing.calls;
  const least = Math.max(WORTH_IT, weights.call * (1 - wing.calls / Math.max(left, wing.calls, 1)));
  let best: Plan | null = null;
  for (const target of strikeTargets(state, wing)) {
    const other = unitTypeDef(rules, target.type);
    const { average } = forecastStrike(state, rules, wing, target);
    const onFlag = state.objectives.some(({ hex }) => sameHex(hex, target.hex));
    let gain = weights.damage * other.cost * (average.dealt / other.hp);
    gain += (weights.kill * other.cost + (onFlag ? weights.driveOffFlag : 0)) * average.destroys;
    gain += weights.weakened * (1 - target.hp / other.hp);
    gain -= price * own.cost * (average.taken / own.hp);
    if (average.taken >= wing.hp) gain -= price * weights.kill * own.cost;
    if (gain > least && (!best || gain > best.gain)) {
      best = { gain, actions: [{ type: 'strike', wingId: wing.id, targetId: target.id }] };
    }
  }
  return best;
}

interface Fight {
  readonly value: number;
  readonly hpAfter: number;
  /** How likely the target is gone afterwards. */
  readonly destroys: number;
}

function attackValue(
  { rules, weights, caution }: Situation,
  state: BattleState,
  unit: Unit,
  target: Unit,
): Fight {
  const own = unitTypeDef(rules, unit.type);
  const other = unitTypeDef(rules, target.type);
  const { taken, average } = forecast(state, rules, unit, target);
  const onFlag = state.objectives.some(({ hex }) => sameHex(hex, target.hex));

  let value = weights.damage * other.cost * (average.dealt / other.hp);
  value += weights.kill * other.cost * average.destroys;
  value += weights.weakened * (1 - target.hp / other.hp);
  value += average.retreats * (weights.driveOff + (onFlag ? weights.driveOffFlag : 0));
  if (onFlag) value += weights.driveOffFlag * average.destroys;
  const price = Math.min(1, caution);
  value -= price * weights.damage * own.cost * (average.taken / own.hp);
  if (average.taken >= unit.hp) value -= price * weights.kill * own.cost;
  if (taken[1] === 0) value += weights.noReply;
  return { value, hpAfter: Math.max(1, unit.hp - average.taken), destroys: average.destroys };
}

/** How good it is for the unit to end its turn on this hex. */
function placeValue(
  situation: Situation,
  unit: Unit,
  hex: Hex,
  fight?: { readonly target: Unit; readonly hpAfter: number; readonly destroys: number },
): number {
  const { state, rules, weights, friends, enemies } = situation;
  const def = unitTypeDef(rules, unit.type);
  const gun = isGun(rules, unit);
  let value = whim(state.seed, unit.id, hex) * weights.whim;

  // Objectives: take them, keep them, get closer to them.
  const objective = state.objectives.find((o) => sameHex(o.hex, hex));
  if (objective) value += flagValue(situation, objective);
  const goal = situation.goals.get(unit.id);
  if (goal) {
    // Guns are close enough once the goal is in range.
    const near = gun && hexDistance(hex, goal) <= def.range[1];
    if (!near) value -= weights.approach * turnsTo(state, rules, unit, hex, goal);
  }

  // Danger: what the enemy could do to it here. The damage formula already knows the terrain.
  const here: Unit = { ...unit, hex, dug: sameHex(hex, unit.hex) ? unit.dug : 0 };
  const key = hexKey(hex);
  let loss = 0;
  for (const enemy of enemies) {
    if (!situation.threats.get(enemy.id)!.has(key)) continue;
    const alive = fight?.target.id === enemy.id ? 1 - fight.destroys : 1;
    loss += alive * damage(state, rules, enemy, here, 0.5);
  }
  const share = Math.min(1, loss / 2 / (fight?.hpAfter ?? unit.hp));
  value -= weights.danger * situation.caution * def.cost * share;

  // Formation: guns behind the others, the others in front of the guns and near each other.
  const others = friends.filter((friend) => friend.id !== unit.id);
  const besides = others.filter((friend) => hexDistance(friend.hex, hex) === 1);
  value += weights.company * Math.min(2, besides.length);
  const nearest = closest(enemies, hex);
  if (nearest) {
    const distance = hexDistance(nearest.hex, hex);
    const inFront = (front: Hex, back: Hex) =>
      hexDistance(front, nearest.hex) < hexDistance(back, nearest.hex);
    if (gun) {
      const covered = others.some(
        (friend) => !isGun(rules, friend) && hexDistance(friend.hex, hex) <= 3 && inFront(friend.hex, hex),
      );
      if (!covered && distance <= 8) value -= weights.exposedGuns;
    } else if (besides.some((friend) => isGun(rules, friend) && inFront(hex, friend.hex))) {
      value += weights.screen;
    }
  }
  return value;
}

function flagValue(
  { state, weights, enemies, threats, caution }: Situation,
  { hex, owner }: BattleState['objectives'][number],
): number {
  const side = state.activeSide;
  if (owner !== side) {
    const mustRetake = state.sides.some((other) => other !== side && holdsAllObjectives(state, other));
    if (mustRetake) return weights.rescue;
    const missing = state.objectives.filter((objective) => objective.owner !== side).length;
    return missing === 1 ? weights.lastFlag : weights.capture;
  }
  const inReach = enemies.some(
    (enemy) => threats.get(enemy.id)!.has(hexKey(hex)) || hexDistance(enemy.hex, hex) <= 2,
  );
  return inReach ? weights.hold * Math.min(1, caution) : 0;
}

function closest(units: readonly Unit[], hex: Hex): Unit | undefined {
  let best: Unit | undefined;
  for (const unit of units) {
    if (!best || hexDistance(unit.hex, hex) < hexDistance(best.hex, hex)) best = unit;
  }
  return best;
}

/**
 * A number from 0 to 1 that is always the same for the same battle, unit and hex. It only reads
 * the seed: the luck of the next attack stays unknown to the AI and unchanged.
 */
function whim(seed: number, unitId: string, hex: Hex): number {
  let hash = seed ^ 0x9e3779b9;
  for (const char of `${unitId} ${hexKey(hex)}`) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}
