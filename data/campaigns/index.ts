import type { CampaignScenario } from '../../src/core/campaign/types';
import type { Edges } from '../../src/render/regionShapes';
import { mapEdges } from '../map/projection';
import { barbarossa } from './barbarossa';
import { grandCampaign } from './grandCampaign';
import { overlord } from './overlord';
import { world1936, world1939, world1941 } from './worldWar';

export interface CampaignChoice {
  readonly scenario: CampaignScenario;
  /** The part of the map it shows, in degrees. */
  readonly view: Edges;
}

/** The campaigns a player can pick, in the order they are offered. A new one only needs a line here. */
export const campaigns: readonly CampaignChoice[] = [
  { scenario: world1936, view: mapEdges },
  { scenario: world1939, view: mapEdges },
  { scenario: world1941, view: mapEdges },
  { scenario: grandCampaign, view: { west: -10.8, east: 49, south: 28.4, north: 64.4 } },
  { scenario: barbarossa, view: { west: 10.4, east: 49, south: 42.4, north: 64.4 } },
  { scenario: overlord, view: { west: -11.5, east: 21, south: 35.6, north: 59.2 } },
];
