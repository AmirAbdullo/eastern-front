import { describe, expect, it } from 'vitest';
import { loadMap } from '../../data/map';
import texts from '../../data/textEnglish.json';
import { applyOrder } from '../core/campaign/orders';
import {
  appointProblem, armProblem, ideologies, influenceProblem, leverageOf, overthrowProblem, reformProblem, resistProblem,
} from '../core/campaign/ideology';
import type { CampaignState, Ideology, Politics } from '../core/campaign/types';
import { createCampaign, ticksPerDay } from '../core/campaign/world';
import { worldOf } from '../screens/worlds';
import { plain } from './named';
import { adviserFacts, causeText, changeOf, crisisText, exact, holdOf, leverageParts, monthText, reasonsFor, signed, tiredOf, whole } from './politicsText';

await loadMap();
const world = worldOf('world1936');
const start = createCampaign(world, 1);
const { politics: rules } = world.rules;

const like = (side: string, more: Partial<Politics>, state = start): CampaignState =>
  ({ ...state, politics: { ...state.politics, [side]: { ...state.politics[side]!, ...more } } });
const support = (democratic: number, fascist: number, communist: number, neutral: number): Record<Ideology, number> =>
  ({ democratic, fascist, communist, neutral });

describe('numbers', () => {
  it('have a sign, and are steady when nobody would see them move', () => {
    expect([signed(1.25), signed(-0.5), signed(0)]).toEqual(['+1.3', '−0.5', '0.0']);
    expect([monthText(0.04), monthText(-0.04)]).toEqual(['steady', 'steady']);
    expect(monthText(-0.6)).toBe('−0.6 a month');
  });

  it('never show a majority that is not there yet', () => {
    expect([whole(49.96), whole(50)]).toEqual([49, 50]);
    expect(exact(49.6)).toBe('49.6');
  });
});

describe('how a government sits', () => {
  it('goes from firm to civil war', () => {
    const day = ticksPerDay(world);
    const at = (more: Partial<Politics>) => holdOf(like('germany', more), world, 'germany');
    expect(at({ support: support(20, 60, 5, 15) })).toBe('firm');
    expect(at({ support: support(30, 44, 6, 20) })).toBe('held');
    expect(at({ support: support(46, 40, 4, 10) })).toBe('shaky');
    expect(holdOf({ ...start, fallen: ['germany'] }, world, 'germany')).toBe('fallen');
    expect(at({ support: support(20, 60, 5, 15), unrest: start.tick + day })).toBe('unrest');
    expect(at({ crisis: { to: 'democratic', way: 'coup', until: start.tick + day } })).toBe('crisis');
    expect(at({ war: { to: 'democratic', since: start.tick, until: start.tick + day, help: {} } })).toBe('war');
  });

  it('has reasons, the strongest first and none that is nothing', () => {
    const side = 'austria';
    const { state } = applyOrder(start, world, 'germany', { type: 'influence', on: side });
    const reasons = reasonsFor(state, world, side);
    expect(reasons.map(({ by }) => Math.abs(by))).toEqual(reasons.map(({ by }) => Math.abs(by)).toSorted((a, b) => b - a));
    expect(reasons.every(({ by }) => Math.abs(by) >= 0.05)).toBe(true);
    expect(reasons.map((cause) => plain(causeText(cause)))).toContain('Campaign from abroad: Germany');
  });

  it('is not tired of a war that has not begun', () => {
    expect(tiredOf(start, world, 'germany')).toBe(0);
  });
});

describe('the sentence about a crisis', () => {
  const day = ticksPerDay(world);
  const crisis = { to: 'democratic', way: 'civilWar', until: start.tick + 30 * day } as const;
  /** A government that still has enough people behind it to fight. */
  const strong = like('poland', { support: support(53, 2, 3, 42), crisis });

  it('tells the player of a coup, because civil war only comes when they ask for it', () => {
    expect(crisisText(strong, world, 'poland', 'poland')).toBe('On 31 Jan 1936, in 30 days, a democratic one takes over by coup.');
  });

  it('says that another government will fight, if it can', () => {
    expect(crisisText(strong, world, 'poland', 'germany')).toMatch(/still has 42\.0% .* civil war/);
    const weak = like('poland', { support: support(63, 2, 3, 32), crisis });
    expect(crisisText(weak, world, 'poland', 'germany')).not.toMatch(/civil war/);
  });

  it('goes by how things are now, and not by the first day', () => {
    // Peace and a majority for a democracy: the people vote.
    const weak = like('poland', { support: support(63, 2, 3, 32), crisis });
    expect(crisisText(weak, world, 'poland', 'poland')).toMatch(/by referendum/);
  });
});

/** All that can stand in the way, as the keys of a list that the compiler checks. */
const every = <T extends string>(problems: Readonly<Record<T, true>>): T[] => Object.keys(problems) as T[];
type Problem<F extends (...args: never[]) => string | null> = NonNullable<ReturnType<F>>;

it('every reason why something cannot be done has its words', () => {
  const wanted = [
    ...every<Problem<typeof resistProblem>>({ calm: true, law: true, capital: true, weak: true }).map((id) => `politics.crisis.${id}`),
    ...every<Problem<typeof reformProblem>>({ same: true, occupied: true, busy: true, support: true }).map((id) => `politics.reform.${id}`),
    ...every<Problem<typeof appointProblem>>({ seat: true, taken: true, unknown: true }).map((id) => `politics.appoint.${id}`),
    ...every<Problem<typeof influenceProblem>>({ country: true, war: true, same: true, running: true, civilWar: true, most: true, busy: true })
      .map((id) => `politics.campaign.${id === 'running' ? 'running.why' : id}`),
    ...every<Problem<typeof overthrowProblem>>({ country: true, campaign: true, busy: true, disorder: true, pause: true, support: true, odds: true, arms: true })
      .map((id) => `politics.coup.${id}`),
    ...every<Problem<typeof armProblem>>({ country: true, most: true, pause: true, arms: true }).map((id) => `politics.arms.${id}`),
  ];
  expect(wanted.filter((key) => !(key in texts))).toEqual([]);
});

describe('advisers', () => {
  it('all have a name, a word about them and at least one number', () => {
    for (const [id, def] of Object.entries(rules.advisers)) {
      expect(texts).toHaveProperty([`adviser.${id}`]);
      expect(texts).toHaveProperty([`adviserAbout.${id}`]);
      expect(adviserFacts(def).length, id).toBeGreaterThan(0);
    }
  });

  it('say what they cost as well', () => {
    expect(adviserFacts({ drift: { democratic: 0.8 }, production: -0.06, trust: -5 })).toEqual(['Democratic ideas +0.8 a month', 'Output −6%', 'Trust −5']);
  });
});

describe('influence abroad', () => {
  it('is what its parts come to, for whomever it is on', () => {
    const { state } = applyOrder(start, world, 'germany', { type: 'appoint', adviser: 'envoy' });
    const settled = { ...state, tick: state.tick + (rules.settleDays + 1) * ticksPerDay(world) };
    const guarded = like('austria', { advisers: [{ id: 'press', since: start.tick }] }, settled);
    for (const [from, on] of [[start, 'uk'], [start, 'austria'], [settled, 'hungary'], [guarded, 'austria'], [guarded, 'brazil']] as const) {
      const parts = leverageParts(from, world, 'germany', on);
      expect(parts.reduce((all, { by }) => all * by, 1), on).toBeCloseTo(leverageOf(from, world, 'germany', on), 1);
    }
    expect(leverageParts(guarded, world, 'germany', 'austria').map(({ id }) => id)).toContain('shield');
    expect(leverageParts(settled, world, 'germany', 'austria').map(({ id }) => id)).toContain('envoy');
    expect(leverageParts(start, world, 'germany', 'uk').map(({ id }) => id)).toContain('great');
  });
});

describe('another government', () => {
  it('says what it leads to, and changes nothing itself', () => {
    const ready = applyOrder(applyOrder(like('germany', { support: support(47, 30, 10, 13) }), world, 'germany', { type: 'influence', on: 'austria' }).state,
      world, 'germany', { type: 'appoint', adviser: 'speaker.fascist' }).state;
    const copy = structuredClone(ready);
    const { isWar, lines, follows } = changeOf(ready, world, 'germany', 'democratic');
    expect(ready).toEqual(copy);
    expect(isWar).toBe(false);
    expect(lines).toHaveLength(1);
    expect(follows.join('\n')).toMatch(/90 days of disorder/);
    expect(follows).toContain('Your campaigns abroad end');
    expect(follows).toContain('Advisers with other ideas go: Fascist speaker');
  });

  it('warns of a civil war, and says who would win', () => {
    const { isWar, lines } = changeOf(like('germany', { support: support(47, 43, 3, 7) }), world, 'germany', 'democratic');
    expect(isWar).toBe(true);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^As things are/);
  });
});

it('everything that the rules can answer has its words', () => {
  const wanted = [
    ...['focus', 'adviser', 'government', 'exhaustion', 'neighbor', 'campaign', 'roots'].map((id) => `cause.${id}`),
    ...['support', 'leverage', 'trust', 'worn', 'guards', 'yes', 'no'].map((id) => `coup.${id}`),
    ...['rebels', 'government', 'army', 'abroad', 'yes', 'no'].map((id) => `camp.${id}`),
    ...['size', 'far', 'trust', 'envoy', 'shield', 'great'].map((id) => `politics.leverage.${id}`),
    ...['fallen', 'firm', 'held', 'shaky', 'crisis', 'unrest', 'war'].map((id) => `politics.hold.${id}`),
    'politics.coup.campaignUntil',
    ...['referendum', 'coup', 'civilWar'].flatMap((id) => [`way.${id}`, `reform.way.${id}`]),
    ...['own', 'campaigns', 'trouble', 'great', 'near', 'others'].map((id) => `politics.group.${id}`),
    ...ideologies.map((id) => `ideology.${id}`),
    'reform.peace.lines', 'reform.peace.before', 'country.disorder', 'country.join.enemy', 'focusStatus.barred', 'focusAbout.barred',
  ];
  expect(wanted.filter((key) => !(key in texts))).toEqual([]);
});
