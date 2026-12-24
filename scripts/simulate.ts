import { riverCrossing } from '../data/battles/riverCrossing';
import { ruleset } from '../data/ruleset';
import { tacticalWeights } from '../data/tacticalAi';
import { planNextStep, type TacticalWeights } from '../src/ai/tactical';
import { applyAction } from '../src/core/actions';
import { createBattle } from '../src/core/battle';
import type { BattleState } from '../src/core/types';

/** Plays one battle between two sets of weights, by side. Gives up after `maxTurns`. */
export function playBattle(
  seed: number,
  weights: Readonly<Record<string, TacticalWeights>>,
  maxTurns = 60,
): { state: BattleState; steps: number; slowest: number } {
  let state = createBattle(riverCrossing, ruleset, seed);
  let steps = 0;
  let slowest = 0;
  while (!state.victory && state.turn <= maxTurns) {
    const start = performance.now();
    const actions = planNextStep(state, ruleset, weights[state.activeSide]!);
    slowest = Math.max(slowest, performance.now() - start);
    for (const action of actions) state = applyAction(state, ruleset, action).state;
    steps++;
  }
  return { state, steps, slowest };
}

export interface Outcome {
  readonly winner: string | null;
  readonly by: string | null;
  /** Turns of a battle, or days of a campaign. */
  readonly turns: number;
  /** The day a campaign ended. */
  readonly day?: string;
  readonly slowest: number;
}

/** The AI on both sides, for the seeds from `first` up to `last`. */
export function simulate(first: number, last: number): Outcome[] {
  const sides = Object.fromEntries(riverCrossing.sides.map((side) => [side, tacticalWeights]));
  const outcomes: Outcome[] = [];
  for (let i = first; i < last; i++) {
    const { state, slowest } = playBattle(i * 7919 + 1, sides);
    const { victory, turn } = state;
    outcomes.push({ winner: victory?.side ?? null, by: victory?.by ?? null, turns: turn, slowest });
  }
  return outcomes;
}
