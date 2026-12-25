import { unitTypeDef } from '../core/battle';
import { hexDistance } from '../core/hex';
import type { BattleState, Ruleset } from '../core/types';

/** Two hexes away is close enough to be nervous. */
const CLOSE = 2;

/**
 * How tense a battle is for whoever plays a side, from 0 to 1: how much of the front has met the enemy, what it has
 * cost, and how little time is left.
 */
export function tensionOf(state: BattleState, ruleset: Ruleset, side: string | null): number {
  const own = state.units.filter((unit) => side === null || unit.side === side);
  if (own.length === 0 || state.victory) return 0;
  const met = own.filter((unit) => state.units.some((other) => other.side !== unit.side && hexDistance(unit.hex, other.hex) <= CLOSE)).length / own.length;
  const started = state.limits && Object.values(state.limits.startHp).reduce((sum, hp) => sum + hp, 0);
  const full = started ?? state.units.reduce((sum, { type }) => sum + unitTypeDef(ruleset, type).hp, 0);
  const lost = 1 - Math.min(state.units.reduce((sum, { hp }) => sum + hp, 0) / full, 1);
  const late = state.limits ? Math.min(state.turn / state.limits.lastTurn, 1) ** 2 : 0;
  return Math.min(0.08 + 0.42 * met + 0.8 * lost + 0.2 * late, 1);
}
