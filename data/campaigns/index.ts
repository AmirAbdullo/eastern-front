import type { CampaignScenario } from '../../src/core/campaign/types';
import type { Edges } from '../../src/render/regionShapes';
import { mapEdges } from '../map/projection';
import { barbarossa } from './barbarossa';
import { views } from './europe';
import { grandCampaign } from './grandCampaign';
import { overlord } from './overlord';
import { rostov } from './rostov';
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
  { scenario: grandCampaign, view: views.grandCampaign },
  { scenario: barbarossa, view: views.barbarossa },
  { scenario: overlord, view: views.overlord },
];

/** The one with the lessons. It is not in the list, and it is never saved. */
export const tutorial: CampaignChoice = { scenario: rostov, view: views.rostov };
