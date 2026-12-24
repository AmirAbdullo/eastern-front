import type { CampaignScenario } from '../../src/core/campaign/types';
import type { Edges, Geography } from '../../src/render/regionShapes';
import { barbarossa } from './barbarossa';
import { grandCampaign } from './grandCampaign';
import { overlord } from './overlord';
import * as europe from './geography';
import * as world from './worldMap';
import { world1936, world1939, world1941 } from './worldWar';

export interface CampaignChoice {
  readonly scenario: CampaignScenario;
  /** The part of the map it shows, in degrees. */
  readonly view: Edges;
  readonly geography: Geography;
}

/** The campaigns a player can pick, in the order they are offered. A new one only needs a line here. */
export const campaigns: readonly CampaignChoice[] = [
  { scenario: barbarossa, view: { west: 12.4, east: 47.3, south: 43.2, north: 62.2 }, geography: europe },
  { scenario: overlord, view: { west: -11.5, east: 22, south: 35, north: 58.8 }, geography: europe },
  { scenario: grandCampaign, view: { west: -9, east: 47.3, south: 29.8, north: 62.2 }, geography: europe },
  { scenario: world1936, view: world.mapEdges, geography: world },
  { scenario: world1939, view: world.mapEdges, geography: world },
  { scenario: world1941, view: world.mapEdges, geography: world },
];
