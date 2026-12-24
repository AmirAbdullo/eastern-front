import { terrainAt, terrainDef, unitTypeDef } from './battle';
import { hexDistance, hexKey, neighbors, type Hex } from './hex';
import { enterCost } from './movement';
import type { BattleState, Ruleset, Unit, Wing } from './types';

/** The enemies this unit can attack from where it stands, this turn. */
export function targetsOf(state: BattleState, rules: Ruleset, unit: Unit): Unit[] {
  if (state.victory || unit.attacked) return [];
  return state.units.filter((other) => other.side !== unit.side && inRange(rules, unit, other));
}

/** True while the unit can still move or attack this turn. */
export function canAct(state: BattleState, rules: Ruleset, unit: Unit): boolean {
  return !state.victory && (unit.movesLeft > 0 || targetsOf(state, rules, unit).length > 0);
}

function inRange(rules: Ruleset, attacker: Unit, target: Unit): boolean {
  const [min, max] = unitTypeDef(rules, attacker.type).range;
  const distance = hexDistance(attacker.hex, target.hex);
  return distance >= min && distance <= max;
}

/**
 * HP one hit takes off, before looking at how much the target has left. `terrain` is what the
 * target stands on, and `luck` runs from 0 (worst) to 1 (best). Every fight in the game, in
 * battles and between armies on the campaign map, goes through this formula.
 */
export function hitSize(
  rules: Ruleset,
  attacker: { readonly type: string; readonly hp: number },
  targetType: string,
  terrain: string,
  luck: number,
): number {
  const from = unitTypeDef(rules, attacker.type);
  const to = unitTypeDef(rules, targetType);
  const ground = terrainDef(rules, terrain);
  const { baseDamage, weakest, luck: spread } = rules.combat;

  const strength = weakest + (1 - weakest) * (attacker.hp / from.hp);
  const attack = from.attack * strength * (1 + (ground.assault[from.moveClass] ?? 0));
  const defense = to.defense * (1 + (ground.cover[to.moveClass] ?? 0));
  const roll = 1 - spread + 2 * spread * luck;
  return Math.max(1, Math.round(baseDamage * (attack / defense) * roll));
}

/** The same for two units in a battle. */
export function damage(
  state: BattleState,
  rules: Ruleset,
  attacker: Unit,
  target: Unit,
  luck: number,
): number {
  return hitSize(rules, attacker, target.type, terrainAt(state, target.hex)!, luck);
}

export interface HitResult {
  /** HP lost to the hit itself, never more than the unit had. */
  readonly damage: number;
  /** HP lost on top because it had to fall back and could not. */
  readonly trappedLoss: number;
  readonly hpLeft: number;
  /** Where the target falls back to, or null when it stays or is destroyed. */
  readonly retreatTo: Hex | null;
  /** It is still there and not falling back, so it can hit back if the attacker is in its range. */
  readonly holds: boolean;
}

/** What a hit of this size does to the target. */
export function resolveHit(
  state: BattleState,
  rules: Ruleset,
  attacker: Unit,
  target: Unit,
  hit: number,
): HitResult {
  const { breakAt, trappedLoss } = rules.combat;
  const lost = Math.min(hit, target.hp);
  const left = target.hp - lost;
  const result = { damage: lost, trappedLoss: 0, hpLeft: left, retreatTo: null, holds: left > 0 };
  if (left === 0 || lost < target.hp * breakAt) return result;

  const retreatTo = retreatHex(state, rules, attacker, target);
  if (retreatTo) return { ...result, retreatTo, holds: false };
  const extra = Math.min(trappedLoss, left);
  return { ...result, trappedLoss: extra, hpLeft: left - extra, holds: left > extra };
}

/** The free hex behind the target with the fewest enemies next to it, then the best cover. */
function retreatHex(
  state: BattleState,
  rules: Ruleset,
  attacker: Unit,
  target: Unit,
): Hex | null {
  const occupied = new Set(state.units.map((unit) => hexKey(unit.hex)));
  const enemies = state.units.filter((unit) => unit.side !== target.side);
  const { moveClass } = unitTypeDef(rules, target.type);
  const distance = hexDistance(attacker.hex, target.hex);

  let best: { hex: Hex; danger: number; cover: number } | null = null;
  for (const hex of neighbors(target.hex)) {
    if (hexDistance(attacker.hex, hex) <= distance || occupied.has(hexKey(hex))) continue;
    if (enterCost(state, rules, target, hex) === undefined) continue;
    const danger = enemies.filter((enemy) => hexDistance(enemy.hex, hex) === 1).length;
    const cover = terrainDef(rules, terrainAt(state, hex)!).cover[moveClass] ?? 0;
    if (!best || danger < best.danger || (danger === best.danger && cover > best.cover)) {
      best = { hex, danger, cover };
    }
  }
  return best?.hex ?? null;
}

/** The target after the hit, if it is able to hit back at the attacker. */
export function counterattacker(
  rules: Ruleset,
  attacker: Unit,
  target: Unit,
  result: HitResult,
): Unit | null {
  return result.holds && inRange(rules, target, attacker) ? { ...target, hp: result.hpLeft } : null;
}

/* ---------- Strikes from the air ---------- */

/** The enemies this wing can strike this turn: all of them, once. */
export function strikeTargets(state: BattleState, wing: Wing): Unit[] {
  if (state.victory || wing.struck) return [];
  return state.units.filter((unit) => unit.side !== wing.side);
}

/** HP a wing loses when it strikes something on this ground, before looking at how much it has left. */
export function flakSize(rules: Ruleset, terrain: string, luck: number): number {
  const { luck: spread, groundFire } = rules.combat;
  const guns = terrainDef(rules, terrain).antiAir;
  // Rifles always do about the same. Guns can miss or hit well.
  return guns === undefined ? groundFire : Math.round(guns * (1 - 2 * spread + 4 * spread * luck));
}

/** The same as `forecast`, for a strike. Nobody falls back from one. */
export function forecastStrike(state: BattleState, rules: Ruleset, wing: Wing, target: Unit): Forecast {
  const terrain = terrainAt(state, target.hex)!;
  const spread = (size: (luck: number) => number, most: number): [number, number] =>
    [Math.min(size(0), most), Math.min(size(1), most)];
  const dealt = spread((luck) => hitSize(rules, wing, target.type, terrain, luck), target.hp);
  const taken = spread((luck) => flakSize(rules, terrain, luck), wing.hp);
  const low = hitSize(rules, wing, target.type, terrain, 0);
  const high = hitSize(rules, wing, target.type, terrain, 1);
  const deadly = Math.max(0, high - Math.max(low, target.hp) + 1) / (high - low + 1);
  return {
    dealt,
    taken,
    destroys: deadly === 0 ? 'no' : deadly === 1 ? 'yes' : 'maybe',
    retreats: 'no',
    average: { dealt: (dealt[0] + dealt[1]) / 2, taken: (taken[0] + taken[1]) / 2, destroys: deadly, retreats: 0 },
  };
}

export type Chance = 'no' | 'maybe' | 'yes';

export interface Forecast {
  /** Lowest and highest HP the target can lose. */
  readonly dealt: readonly [number, number];
  /** Lowest and highest HP the attacker can lose. */
  readonly taken: readonly [number, number];
  readonly destroys: Chance;
  readonly retreats: Chance;
  /** The same as plain averages over the possible hits, for the AI. */
  readonly average: {
    readonly dealt: number;
    readonly taken: number;
    /** Shares of the possible hits, from 0 to 1. */
    readonly destroys: number;
    readonly retreats: number;
  };
}

/** Everything that can come out of an attack, for the player and the AI to weigh. */
export function forecast(
  state: BattleState,
  rules: Ruleset,
  attacker: Unit,
  target: Unit,
): Forecast {
  const low = damage(state, rules, attacker, target, 0);
  const high = damage(state, rules, attacker, target, 1);
  const results: HitResult[] = [];
  const taken: number[] = [];
  for (let hit = low; hit <= high; hit++) {
    const result = resolveHit(state, rules, attacker, target, hit);
    results.push(result);
    const back = counterattacker(rules, attacker, target, result);
    for (const luck of [0, 1]) {
      taken.push(back ? Math.min(damage(state, rules, back, attacker, luck), attacker.hp) : 0);
    }
  }
  const dealt = results.map((result) => result.damage + result.trappedLoss);
  const share = (test: (result: HitResult) => boolean) =>
    results.filter(test).length / results.length;
  const chance = (part: number): Chance => (part === 0 ? 'no' : part === 1 ? 'yes' : 'maybe');
  const mean = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length;
  const destroys = share((result) => result.hpLeft === 0);
  const retreats = share((result) => result.retreatTo !== null);
  return {
    dealt: [Math.min(...dealt), Math.max(...dealt)],
    taken: [Math.min(...taken), Math.max(...taken)],
    destroys: chance(destroys),
    retreats: chance(retreats),
    average: { dealt: mean(dealt), taken: mean(taken), destroys, retreats },
  };
}
