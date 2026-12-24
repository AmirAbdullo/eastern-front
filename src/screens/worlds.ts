import { campaigns } from '../../data/campaigns';
import { campaignRules } from '../../data/campaigns/campaignRules';
import type { World } from '../core/campaign/types';
import { battleground } from './battlegrounds';
import { buildShapes, type WorldShapes } from '../render/regionShapes';

/** The campaigns a player can pick, in order. */
export const worlds: readonly World[] = campaigns.map(({ scenario }) => ({ scenario, rules: campaignRules, battleground }));

export function worldOf(id: string): World {
  const world = worlds.find(({ scenario }) => scenario.id === id);
  if (!world) throw new Error(`No campaign "${id}"`);
  return world;
}

const known = new Map<string, WorldShapes>();

/** The map of a campaign, drawn up when it is first needed. */
export function shapesOf(id: string): WorldShapes {
  let shapes = known.get(id);
  if (!shapes) {
    const { scenario, view } = campaigns.find((choice) => choice.scenario.id === id)!;
    known.set(id, (shapes = buildShapes(view, (region) => region in scenario.regions)));
  }
  return shapes;
}
