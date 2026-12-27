import { campaigns, tutorial } from '../data/campaigns';
import { campaignRules } from '../data/campaigns/campaignRules';
import { strategicWeights } from '../data/strategicAi';
import { playTick } from '../src/ai/strategic';
import type { CampaignEvent, CampaignState, World } from '../src/core/campaign/types';
import { areFriends, createCampaign, dayOf, hasWon, ticksPerDay } from '../src/core/campaign/world';
import { battleground, loadBattlegrounds } from '../src/screens/battlegrounds';
import type { Outcome } from './simulate';

export const worlds: readonly World[] = campaigns.map(({ scenario }) => ({ scenario, rules: campaignRules, battleground }));
await loadBattlegrounds();
export const tutorialWorld: World = { scenario: tutorial.scenario, rules: campaignRules, battleground };

export function worldOf(id: string): World {
  const world = [...worlds, tutorialWorld].find(({ scenario }) => scenario.id === id);
  if (!world) throw new Error(`No campaign "${id}"`);
  return world;
}

/**
 * Plays one campaign, tick by tick, for so many days at most. The computer plays every side but
 * the `idle` ones, which do nothing at all. `watch` sees every tick.
 */
export function playCampaign(
  world: World,
  seed: number,
  { idle = [], days = 1500, watch, paths = {} }: {
    idle?: readonly string[];
    days?: number;
    watch?: (state: CampaignState, events: readonly CampaignEvent[]) => void;
    /** Ways that countries take through their decisions, other than that of history. */
    paths?: Readonly<Record<string, string>>;
  } = {},
): { state: CampaignState; slowest: number } {
  let state: CampaignState = { ...createCampaign(world, seed), paths };
  let slowest = 0;
  const last = days * ticksPerDay(world);
  while (!state.winner && state.tick < last) {
    const start = performance.now();
    const result = playTick(state, world, strategicWeights, (side) => !idle.includes(side));
    slowest = Math.max(slowest, performance.now() - start);
    state = result.state;
    watch?.(state, result.events);
  }
  return { state, slowest };
}

/** The AI on all sides, for the seeds from `first` up to `last`. */
export function simulate(first: number, last: number, id = worlds[0]!.scenario.id): Outcome[] {
  const world = worldOf(id);
  return Array.from({ length: last - first }, (_, i) => {
    const { state, slowest } = playCampaign(world, (first + i) * 7919 + 1);
    const { winner, tick } = state;
    const by = winner && (hasWon(state, world, winner) ? 'goal' : 'deadline');
    // Friends win together, so they count as one.
    const winners = winner && world.scenario.sides.filter((side) => areFriends(state, side, winner)).join(' and ');
    return { winner: winners, by, turns: Math.round(tick / ticksPerDay(world)), day: dayOf(world, tick), slowest };
  });
}
