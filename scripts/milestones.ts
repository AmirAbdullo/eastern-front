import { factoriesOf } from '../src/core/campaign/industry';
import type { CampaignEvent, CampaignState } from '../src/core/campaign/types';
import { dayOf } from '../src/core/campaign/world';
import { campaignRules } from '../data/campaigns/campaignRules';
import { strategicWeights } from '../data/strategicAi';
import { playTick } from '../src/ai/strategic';
import { createCampaign } from '../src/core/campaign/world';
import { worldOf } from './campaigns';
import type { Trial } from './tune';

const war = (side: string, on: string) => (event: CampaignEvent) => event.type === 'war' && event.side === side && event.on === on;
/** It gives up, or somebody takes the last of its land. */
const falls = (side: string) => (event: CampaignEvent, owners: CampaignState['owners']) =>
  (event.type === 'capitulated' && event.side === side) || (event.type === 'annexed' && event.other === side) ||
  (event.type === 'captured' && event.from === side && !Object.values(owners).includes(side));
const taken = (region: string, ...by: string[]) => (event: CampaignEvent) =>
  event.type === 'captured' && event.region === region && (by.length === 0 || by.includes(event.side));

/** What happened when, to compare with the campaigns the computer plays. */
export const milestones: readonly (readonly [name: string, real: string, test: (event: CampaignEvent, owners: CampaignState['owners']) => boolean])[] = [
  ['Ethiopia falls', '1936-05', falls('ethiopia')],
  ['Japan attacks China', '1937-07', war('japan', 'china')],
  ['Austria joins Germany', '1938-03', falls('austria')],
  ['Czechoslovakia falls', '1939-03', falls('czechoslovakia')],
  ['Germany attacks Poland', '1939-09', war('germany', 'poland')],
  ['Poland falls', '1939-10', falls('poland')],
  ['Norway falls', '1940-06', falls('norway')],
  ['France falls', '1940-06', falls('france')],
  ['Yugoslavia falls', '1941-04', falls('yugoslavia')],
  ['Greece falls', '1941-04', falls('greece')],
  ['Germany attacks USSR', '1941-06', war('germany', 'ussr')],
  ['Kiev taken', '1941-09', taken('kiev')],
  ['Japan attacks USA', '1941-12', war('japan', 'usa')],
  ['Singapore taken', '1942-02', taken('singapore')],
  ['Moscow taken', 'never', taken('moscow', 'germany')],
  ['London taken', 'never', taken('london')],
  ['Italy falls', '1943-09', falls('italy')],
  ['Paris freed', '1944-08', taken('paris', 'uk', 'usa', 'france', 'ussr')],
  ['Germany falls', '1945-05', falls('germany')],
  ['Japan falls', '1945-08', falls('japan')],
  ['China falls', 'never', falls('china')],
  ['USSR falls', 'never', falls('ussr')],
];

export interface Course {
  readonly dates: readonly (string | null)[];
  readonly winner: string;
  readonly end: string;
  /** Who holds the cities that decide the war, in the end. */
  readonly holders: Readonly<Record<string, string>>;
  readonly factories: Readonly<Record<string, number>>;
}

/** Plays one campaign and notes the first date of every milestone. */
export function course(id: string, seed: number, { rules, combat, weights, scenario }: Trial = {}): Course {
  const base = worldOf(id);
  const world = {
    scenario: { ...base.scenario, ...scenario },
    rules: { ...campaignRules, ...rules, combat: { ...campaignRules.combat, ...combat } },
  };
  const dates: (string | null)[] = milestones.map(() => null);
  let state = createCampaign(world, seed * 7919 + 1);
  while (!state.winner) {
    const result = playTick(state, world, { ...strategicWeights, ...weights });
    state = result.state;
    for (const event of result.events) {
      milestones.forEach(([, , test], i) => {
        if (dates[i] === null && test(event, state.owners)) dates[i] = dayOf(world, state.tick).slice(0, 7);
      });
    }
  }
  return {
    dates, winner: state.winner, end: dayOf(world, state.tick).slice(0, 7),
    holders: Object.fromEntries(['berlin', 'rome', 'tokyo', 'london', 'moscow'].map((city) => [city, state.owners[city]!])),
    factories: Object.fromEntries((world.scenario.majors ?? []).map((side) => [side, factoriesOf(state, world, side)])),
  };
}
