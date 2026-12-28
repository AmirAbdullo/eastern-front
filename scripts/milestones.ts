import { factoriesOf } from '../src/core/campaign/industry';
import type { CampaignEvent, CampaignState } from '../src/core/campaign/types';
import { campaignRules } from '../data/campaigns/campaignRules';
import { strategicWeights } from '../data/strategicAi';
import { playTick } from '../src/ai/strategic';
import { createCampaign, dayOf, ticksPerDay } from '../src/core/campaign/world';
import { worldOf } from './campaigns';
import type { Trial } from './tune';

const war = (side: string, on: string) => (event: CampaignEvent) => event.type === 'war' && event.side === side && event.on === on;
/** It gives up, or the last of its land is gone, whether by force or by treaty. */
const falls = (side: string) => (event: CampaignEvent, holders: CampaignState['holders']) =>
  (event.type === 'capitulated' && event.side === side) || (event.type === 'annexed' && event.other === side) ||
  !Object.values(holders).includes(side);
/** A city falls, whoever holds the rest of its state. */
const taken = (city: string, ...by: string[]) => (event: CampaignEvent) =>
  event.type === 'captured' && event.province === city && (by.length === 0 || by.includes(event.side));

/** What happened when, to compare with the campaigns the computer plays. */
export const milestones: readonly (readonly [name: string, real: string, test: (event: CampaignEvent, holders: CampaignState['holders']) => boolean, side?: string])[] = [
  ['Ethiopia falls', '1936-05', falls('ethiopia'), 'ethiopia'],
  ['Japan attacks China', '1937-07', war('japan', 'china')],
  ['Austria joins Germany', '1938-03', falls('austria'), 'austria'],
  ['Czechoslovakia falls', '1939-03', falls('czechoslovakia'), 'czechoslovakia'],
  ['Germany attacks Poland', '1939-09', war('germany', 'poland')],
  ['Poland falls', '1939-10', falls('poland'), 'poland'],
  ['Norway falls', '1940-06', falls('norway'), 'norway'],
  ['France falls', '1940-06', falls('france'), 'france'],
  ['Yugoslavia falls', '1941-04', falls('yugoslavia'), 'yugoslavia'],
  ['Greece falls', '1941-04', falls('greece'), 'greece'],
  ['Germany attacks USSR', '1941-06', war('germany', 'ussr')],
  ['USSR attacks Germany', 'never', war('ussr', 'germany')],
  ['UK at war with Germany', '1939-09', (event) => event.type === 'war' && [event.side, event.on].includes('uk') && [event.side, event.on].includes('germany')],
  ['USA at war with Germany', '1941-12', (event) => event.type === 'war' && [event.side, event.on].includes('usa') && [event.side, event.on].includes('germany')],
  ['Kiev taken', '1941-09', taken('kiev')],
  ['Japan attacks USA', '1941-12', war('japan', 'usa')],
  ['Singapore taken', '1942-02', taken('singapore')],
  ['Moscow taken', 'never', taken('moscow', 'germany')],
  ['London taken', 'never', taken('london')],
  ['Italy falls', '1943-09', falls('italy'), 'italy'],
  ['Paris freed', '1944-08', taken('paris', 'uk', 'usa', 'france', 'ussr')],
  ['Germany falls', '1945-05', falls('germany'), 'germany'],
  ['Japan falls', '1945-08', falls('japan'), 'japan'],
  ['China falls', 'never', falls('china'), 'china'],
  ['USSR falls', 'never', falls('ussr'), 'ussr'],
];

export interface Course {
  /** The way each country took through its decisions, if it was not that of history. */
  readonly paths: Readonly<Record<string, string>>;
  readonly dates: readonly (string | null)[];
  /** Nobody, when it was stopped before that. */
  readonly winner: string | null;
  readonly end: string;
  /** Who holds the cities that decide the war, in the end. */
  readonly holders: Readonly<Record<string, string>>;
  readonly factories: Readonly<Record<string, number>>;
}

/** Plays one campaign, for so many days at most, and notes the first date of every milestone. */
export function course(id: string, seed: number, { rules, combat, weights, scenario, paths, free }: Trial = {}, days = Infinity): Course {
  const base = worldOf(id);
  const world = {
    scenario: { ...base.scenario, ...scenario },
    rules: { ...campaignRules, ...rules, politics: { ...campaignRules.politics, ...rules?.politics }, combat: { ...campaignRules.combat, ...combat } },
  };
  const dates: (string | null)[] = milestones.map(() => null);
  let state = createCampaign(world, seed * 7919 + 1, free);
  if (paths) state = { ...state, paths };
  // Countries that are gone before the start did not fall in this game.
  const missing = new Set(milestones.flatMap(([, , , side], i) => (side && !Object.values(state.holders).includes(side) ? [i] : [])));
  while (!state.winner && state.tick < days * ticksPerDay(world)) {
    const result = playTick(state, world, { ...strategicWeights, ...weights });
    state = result.state;
    for (const event of result.events) {
      milestones.forEach(([, , test], i) => {
        if (dates[i] === null && !missing.has(i) && test(event, state.holders)) dates[i] = dayOf(world, state.tick).slice(0, 7);
      });
    }
  }
  return {
    paths: state.paths, dates, winner: state.winner && (state.factions[state.winner] ?? state.winner), end: dayOf(world, state.tick).slice(0, 7),
    holders: Object.fromEntries(['berlin', 'rome', 'tokyo', 'london', 'moscow'].map((city) => [city, state.holders[city]!])),
    factories: Object.fromEntries((world.scenario.majors ?? []).map((side) => [side, factoriesOf(state, world, side)])),
  };
}
