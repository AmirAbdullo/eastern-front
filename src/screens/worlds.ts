import { campaigns } from '../../data/campaigns';
import { campaignRules } from '../../data/campaigns/campaignRules';
import * as geography from '../../data/campaigns/geography';
import type { World } from '../core/campaign/types';
import { buildShapes, type WorldShapes } from '../render/regionShapes';

/** The campaigns a player can pick, in order. */
export const worlds: readonly World[] = campaigns.map(({ scenario }) => ({ scenario, rules: campaignRules }));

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
    known.set(id, (shapes = buildShapes(geography, view, (region) => region in scenario.regions)));
  }
  return shapes;
}
