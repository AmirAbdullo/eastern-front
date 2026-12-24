import type { CampaignScenario } from '../../src/core/campaign/types';
import type { Edges } from '../../src/render/regionShapes';
import { barbarossa } from './barbarossa';
import { grandCampaign } from './grandCampaign';
import { overlord } from './overlord';

export interface CampaignChoice {
  readonly scenario: CampaignScenario;
  /** The part of the map it shows, in degrees. */
  readonly view: Edges;
}

/** The campaigns a player can pick, in the order they are offered. A new one only needs a line here. */
export const campaigns: readonly CampaignChoice[] = [
  { scenario: barbarossa, view: { west: 12.4, east: 47.3, south: 43.2, north: 62.2 } },
  { scenario: overlord, view: { west: -11.5, east: 22, south: 35, north: 58.8 } },
  { scenario: grandCampaign, view: { west: -9, east: 47.3, south: 29.8, north: 62.2 } },
];
