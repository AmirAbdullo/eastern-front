import { campaignRules } from '../data/campaigns/campaignRules';
import { strategicWeights } from '../data/strategicAi';
import { playTick, type StrategicWeights } from '../src/ai/strategic';
import type { CampaignRules, CampaignScenario } from '../src/core/campaign/types';
import { areFriends, createCampaign, dayOf } from '../src/core/campaign/world';
import { worldOf } from './campaigns';

export interface Trial {
  readonly rules?: Partial<CampaignRules>;
  readonly combat?: Partial<CampaignRules['combat']>;
  readonly weights?: Partial<StrategicWeights>;
  readonly scenario?: Partial<CampaignScenario>;
  /** Ways through the decisions, by country, or whether the seed draws them. */
  readonly paths?: Readonly<Record<string, string>>;
  readonly free?: boolean;
}

/** Lets the computer play campaigns with other numbers than the data files have, and counts who wins. */
export function tune(id: string, games: number, { rules, combat, weights, scenario }: Trial): string {
  const base = worldOf(id);
  const world = {
    scenario: { ...base.scenario, ...scenario },
    rules: { ...campaignRules, ...rules, politics: { ...campaignRules.politics, ...rules?.politics }, combat: { ...campaignRules.combat, ...combat } },
  };
  const wins: Record<string, number> = {};
  const days: string[] = [];
  for (let game = 0; game < games; game++) {
    let state = createCampaign(world, game * 7919 + 1);
    while (!state.winner && state.tick < 6000) state = playTick(state, world, { ...strategicWeights, ...weights }).state;
    const { winner } = state;
    const key = winner ? base.scenario.sides.filter((side) => areFriends(state, side, winner)).join('+') : 'nobody';
    wins[key] = (wins[key] ?? 0) + 1;
    days.push(dayOf(world, state.tick));
  }
  days.sort();
  return `${id.padEnd(14)} ${JSON.stringify(wins)} ${days[0]} ${days[days.length >> 1]} ${days.at(-1)}`;
}
