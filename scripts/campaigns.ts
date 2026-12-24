import { barbarossa } from '../data/campaigns/barbarossa';
import { campaignRules } from '../data/campaigns/campaignRules';
import { strategicWeights } from '../data/strategicAi';
import { planCampaignStep } from '../src/ai/strategic';
import { applyCampaignAction } from '../src/core/campaign/actions';
import type { CampaignAction, CampaignState, World } from '../src/core/campaign/types';
import { createCampaign } from '../src/core/campaign/world';
import type { Outcome } from './simulate';

export const world: World = { scenario: barbarossa, rules: campaignRules };

export type Commander = (state: CampaignState) => CampaignAction;

export const computer: Commander = (state) => planCampaignStep(state, world, strategicWeights);

/** Plays one campaign. A side without a commander of its own is played by the AI. */
export function playCampaign(
  seed: number,
  commanders: Readonly<Record<string, Commander>> = {},
  maxTurns = 80,
): { state: CampaignState; slowest: number } {
  let state = createCampaign(world, seed);
  let slowest = 0;
  while (!state.winner && state.turn <= maxTurns) {
    const start = performance.now();
    const action = (commanders[state.activeSide] ?? computer)(state);
    slowest = Math.max(slowest, performance.now() - start);
    state = applyCampaignAction(state, world, action).state;
  }
  return { state, slowest };
}

/** The AI on both sides, for the seeds from `first` up to `last`. */
export function simulate(first: number, last: number): Outcome[] {
  return Array.from({ length: last - first }, (_, i) => {
    const { state, slowest } = playCampaign((first + i) * 7919 + 1);
    const { winner, turn } = state;
    return { winner, by: winner && 'capital', turns: turn, slowest };
  });
}
