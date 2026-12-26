import type { CampaignState } from '../../src/core/campaign/types';
import { writeSave } from '../../src/core/campaign/save';
import { dayOf } from '../../src/core/campaign/world';
import { playCampaign, worldOf } from '../campaigns';

/** What a save needs to be moved to another day. */
export function clockOf(id: string): { startDate: string; hoursPerTick: number } {
  const { scenario: { startDate }, rules: { hoursPerTick } } = worldOf(id);
  return { startDate, hoursPerTick };
}

/** The invasion of the USSR on the map of the Eastern Front, and on that of the whole world. */
const campaigns = { east: 'grandCampaign', world: 'world1941' } as const;

/** Half a year of war, played by the computer on all sides, as a save for the USSR. It always comes out the same. */
export function lateWar(where: keyof typeof campaigns): string {
  const world = worldOf(campaigns[where]);
  let last: CampaignState | null = null;
  playCampaign(world, 4, { days: 175, watch: (state) => { if (!state.winner) last = state; } });
  const campaign = last as CampaignState | null;
  if (!campaign) throw new Error('The war was over at once');
  console.log(`${dayOf(world, campaign.tick)}: ${campaign.units.length} units, ${Object.keys(campaign.battles).length} battles, ${campaign.groups.length} armies`);
  return writeSave({ player: 'ussr', campaign });
}
