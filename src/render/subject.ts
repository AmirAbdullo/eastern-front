import { canFight } from '../core/campaign/orders';
import { joinProblem, warProblem } from '../core/campaign/politics';
import type { CampaignView } from './campaignPanel';
import { countryAt } from './campaignText';

/*
 * What the panel of the campaign is about. The dossier and the buttons under it both ask here, or a button could be about
 * another place than the words above it: with the keyboard, the cursor goes on while a province stays picked.
 */

/** What decides that. */
export type Look = Pick<CampaignView, 'world' | 'state' | 'player' | 'selected' | 'chosen' | 'group' | 'focus' | 'far'>;

/** The province that the panel describes: the one under the cursor, or else the picked one. None while it is about an army or picked units. */
export const describedProvince = ({ selected, focus, chosen, group }: Look): string | null =>
  (group !== null || chosen.length > 0 ? null : focus ?? selected);

/** On whom the player could declare war right now, and which faction they could join. */
export function talksOf(look: Look): { declare: string | null; join: string | null } {
  const { world, state, player, selected, far } = look;
  const province = describedProvince(look);
  const none = { declare: null, join: null };
  // As long as nothing is picked, the mouse only passes over the map, and buttons would come and go under it.
  if (province === null || selected === null || player === null || !world.scenario.ideologies || state.winner) return none;
  const country = countryAt(state, world, province, far);
  if (country === player) return none;
  const faction = state.factions[country];
  return {
    declare: warProblem(state, world, player, country) === null ? country : null,
    join: faction && joinProblem(state, world, player, faction) === null ? faction : null,
  };
}

/** The battle that the player could fight by hand: the one that picked units attack in, or else the one that the panel describes. */
export function battleToFight(look: Look): string | null {
  const { world, state, player, selected, chosen } = look;
  const attacked = chosen.map(({ path }) => path[0]).find((id) => id !== undefined && state.battles[id]);
  const province = attacked ?? (chosen.length > 0 ? selected : describedProvince(look));
  return player !== null && province !== null && canFight(state, world, player, province) ? province : null;
}
