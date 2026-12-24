import { campaigns } from '../data/campaigns';
import { campaignRules } from '../data/campaigns/campaignRules';
import { strategicWeights } from '../data/strategicAi';
import { planCampaignStep } from '../src/ai/strategic';
import { applyCampaignAction } from '../src/core/campaign/actions';
import type { CampaignAction, CampaignState, World } from '../src/core/campaign/types';
import { createCampaign, hasWon } from '../src/core/campaign/world';
import type { Outcome } from './simulate';

export const worlds: readonly World[] = campaigns.map(({ scenario }) => ({ scenario, rules: campaignRules }));

export function worldOf(id: string): World {
  const world = worlds.find(({ scenario }) => scenario.id === id);
  if (!world) throw new Error(`No campaign "${id}"`);
  return world;
}

export type Commander = (state: CampaignState, world: World) => CampaignAction;

export const computer: Commander = (state, world) => planCampaignStep(state, world, strategicWeights);

/** Plays one campaign. A side without a commander of its own is played by the AI. */
export function playCampaign(
  world: World,
  seed: number,
  commanders: Readonly<Record<string, Commander>> = {},
  maxTurns = 80,
): { state: CampaignState; slowest: number } {
  let state = createCampaign(world, seed);
  let slowest = 0;
  while (!state.winner && state.turn <= maxTurns) {
    const start = performance.now();
    const action = (commanders[state.activeSide] ?? computer)(state, world);
    slowest = Math.max(slowest, performance.now() - start);
    state = applyCampaignAction(state, world, action).state;
  }
  return { state, slowest };
}

/** The AI on all sides, for the seeds from `first` up to `last`. */
export function simulate(first: number, last: number, id = worlds[0]!.scenario.id): Outcome[] {
  const world = worldOf(id);
  return Array.from({ length: last - first }, (_, i) => {
    const { state, slowest } = playCampaign(world, (first + i) * 7919 + 1);
    const { winner, turn, owners } = state;
    const by = winner && (hasWon(owners, world, winner) ? 'goal' : 'deadline');
    // Partners win together, so they count as one.
    const { partners = [] } = world.scenario;
    return { winner: winner && partners.includes(winner) ? partners.join(' and ') : winner, by, turns: turn, slowest };
  });
}
