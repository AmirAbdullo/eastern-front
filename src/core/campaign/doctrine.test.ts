import { describe, expect, it } from 'vitest';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { world1941 } from '../../../data/campaigns/worldWar';
import { doctrines } from '../../../data/doctrines';
import { decisions } from '../../../data/decisions';
import text from '../../../data/textEnglish.json';
import { planTalks } from '../../ai/diplomacy';
import { dealProblem, dealsFor, offerId, openDeals, weigh, wouldTake } from './deals';
import { commonFoes, hasPromisedFront, pledgeOf, scorchedAt } from './doctrine';
import { boost, isAlert, landingOf, trustOf } from './focus';
import { hopeOf, pocketAt } from './prisoners';
import { daysTo } from './route';
import { readSave, writeSave } from './save';
import { give, holding, idsIn, pass, placed, testRules, testWorld } from './testWorld';
import type { CampaignRules, CampaignScenario, CampaignState, Deal, Doctrine, World } from './types';
import { createCampaign } from './world';

/* Blue has a doctrine here, and red goes by the rules that everybody has. */
const burn: Doctrine = { scorched: { days: 20, rest: 0.25, speed: 0.5 } };
function make(armies: CampaignScenario['armies'], doctrine: Doctrine, rules: Partial<CampaignRules> = {}, scenario: Partial<CampaignScenario> = {}): World {
  return testWorld(armies, { doctrines: { blue: doctrine }, focuses: { blue: {} }, ...rules }, { focuses: { blue: { tree: 'blue' } }, ...scenario });
}

describe('scorched earth', () => {
  const world = make({ redField: { foot: 3 }, blueCity: { foot: 1 } }, burn);
  const start = createCampaign(world);
  const march = give(world, start, 'red', { type: 'move', unitIds: idsIn(start, 'redField'), to: 'middle' });
  const { state } = pass(world, march, 9);

  it('is what whoever takes the land finds', () => {
    expect(state.holders.middle).toBe('red');
    expect(scorchedAt(state, world, 'middle')).toEqual(burn.scorched);
    expect(scorchedAt(start, world, 'middle')).toBeNull();
    const usual = testWorld({ redField: { foot: 3 }, blueCity: { foot: 1 } });
    expect(pass(usual, march, 9).state.scorched).toEqual({});
  });

  it('slows down recovery and marches', () => {
    const tired = (at: CampaignState): CampaignState => ({ ...at, units: at.units.map((unit) => ({ ...unit, org: 10 })) });
    const orgAfter = (at: CampaignState) => pass(world, tired(at), 1).state.units.find(({ side }) => side === 'red')!.org - 10;
    const clean = { ...state, scorched: {} };
    expect(orgAfter(state)).toBeCloseTo(orgAfter(clean) * 0.25);
    expect(daysTo(state, world, 'red', 'foot', 'redField', 'middle')).toBeCloseTo(2 * daysTo(clean, world, 'red', 'foot', 'redField', 'middle'));
  });

  it('is over after some time', () => {
    const later = pass(world, state, 21).state;
    expect(later.scorched).toEqual({});
    expect(scorchedAt(later, world, 'middle')).toBeNull();
  });

  it('is only for land of one’s own, and for those who have decided on it', () => {
    // Blue loses land that it had taken from red.
    const abroad = holding(world, start, 'blue', 'redWood');
    const back = give(world, abroad, 'red', { type: 'move', unitIds: idsIn(abroad, 'redField'), to: 'redWood' });
    const after = pass(world, back, 9).state;
    expect(after.holders.redWood).toBe('red');
    expect(after.scorched).toEqual({});
    const never = make({ redField: { foot: 3 }, blueCity: { foot: 1 } }, { scorched: { ...burn.scorched!, when: [{ type: 'date', from: '1950-01-01' }] } });
    expect(pass(never, march, 9).state.scorched).toEqual({});
  });
});

describe('deep reserves', () => {
  const armies = { redField: { foot: 8 }, middle: { foot: 8 }, blueCity: { foot: 1 } };
  const world = make(armies, { reserve: { waiting: 2, rest: 0.5 } });
  const start = createCampaign(world);
  const attack = give(world, start, 'red', { type: 'move', unitIds: idsIn(start, 'redField'), to: 'middle' });
  const fighting = pass(world, attack, 1).state;

  it('bring more units to the hex map, on that side only', () => {
    const { attackerIds, defenderIds } = give(world, fighting, 'red', { type: 'fight', province: 'middle' }).hexBattle!;
    expect([attackerIds.length, defenderIds.length]).toEqual([4, 6]);
  });

  it('rest while others hold the line', () => {
    const worn = (w: World) => pass(w, { ...fighting, units: fighting.units.map((unit) => ({ ...unit, org: 40 })) }, 0.25).state.units;
    const rested = (w: World, side: string) => worn(w).filter((unit) => unit.side === side && unit.province !== 'blueCity' && unit.org > 40).length;
    expect(rested(world, 'blue')).toBe(5);
    expect(rested(world, 'red')).toBe(0);
    expect(rested(testWorld(armies), 'blue')).toBe(0);
  });
});

describe('views of its own', () => {
  const views: Doctrine['views'] = [{ about: 'pocket', id: 'order270', weight: 0.5 }, { about: 'exchange', id: 'order270', weight: -9 }];
  const armies = { blueWood: { foot: 2 }, blueCity: { foot: 1 }, redField: { foot: 1 }, redWood: { foot: 1 } };
  const world = make(armies, { views });

  it('count for pockets and for exchanges', () => {
    const cutOff = placed(placed(holding(world, createCampaign(world), 'red', 'middle', 'blueField'), 'redField', 'middle'), 'redWood', 'blueField');
    const { state } = pass(world, cutOff, 0.25);
    const pocket = pocketAt(state, 'blue', 'blueWood')!;
    expect(hopeOf(state, world, pocket)).toContainEqual({ id: 'order270', weight: 0.5 });
    expect(hopeOf(state, testWorld(armies), pocket).some(({ id }) => id === 'order270')).toBe(false);
    const both = { ...state, prisoners: { 'red|blue': 20, 'blue|red': 20 } };
    const deal: Deal = { type: 'exchange', give: 20, get: 20 };
    expect(wouldTake(both, world, 'blue', { from: 'red', deal })).toBe(false);
    expect(wouldTake(both, testWorld(armies), 'blue', { from: 'red', deal })).toBe(true);
  });
});

describe('an army on the alert', () => {
  it('is not caught off guard', () => {
    const effects = (surprise: number) => ({ red: { strike: { branch: 'political' as const, at: [0, 0] as const, days: 1, effects: [{ type: 'war' as const, on: 'blue', surprise }] } } });
    const decision = { ready: { from: '1941-01-01', days: 9, options: { no: {}, yes: { effects: [{ type: 'alert' as const }] } } } };
    const world = testWorld({ redCity: { foot: 1 }, blueCity: { foot: 1 } }, { focuses: { ...effects(30), blue: {} }, decisions: { blue: decision } }, {
      wars: [], focuses: { red: { tree: 'red' }, blue: { tree: 'blue' } },
    });
    const begin = pass(world, createCampaign(world), 1).state;
    const attacked = (state: CampaignState) => pass(world, give(world, state, 'red', { type: 'focus', focus: 'strike' }), 3).state;
    const awake = give(world, begin, 'blue', { type: 'decide', decision: 'ready', option: 'yes' });
    expect([isAlert(begin, world, 'blue'), isAlert(awake, world, 'blue')]).toEqual([false, true]);
    expect(attacked(begin).caught).toHaveProperty('blue');
    expect(attacked(awake).caught).toEqual({});
    expect(attacked(awake).wars).toEqual(['blue|red']);
  });
});

/* Blue and grey, who lives in redWood, both fight red. Grey has ships, and a coast on the other side of the sea. */
function allies(asks: Doctrine['asks'] = ['aid', 'front']): World {
  const base = make({ redField: { foot: 1 }, middle: { foot: 2 }, blueCity: { foot: 2 }, redWood: { foot: 4 } }, { asks }, {}, {
    sides: ['red', 'blue', 'grey'], majors: ['red', 'blue', 'grey'], wars: [['red', 'blue'], ['red', 'grey']],
    capitals: { red: 'redCity', blue: 'blueCity', grey: 'redWood' }, surrender: { exiles: [], limits: {} }, landings: ['grey'], landing: 0.5,
  });
  const { regions, provinces } = base.scenario;
  return { ...base, scenario: {
    ...base.scenario,
    regions: { ...regions, redWood: { ...regions.redWood!, home: 'grey', factories: 20 } },
    provinces: { ...provinces, redWood: { ...provinces.redWood!, neighbors: { redField: 100 }, sea: ['redField'] }, redField: { ...provinces.redField!, sea: ['redWood'] },
      middle: { ...provinces.middle!, neighbors: { redField: 100, blueField: 100, blueWood: 100 } } },
  } };
}
const world = allies();
const start = createCampaign(world);
const ask = (what: 'aid' | 'front'): Deal => ({ type: 'request', what });
const agreed = (state: CampaignState, what: 'aid' | 'front', yes = true): CampaignState =>
  give(world, give(world, state, 'blue', { type: 'offer', to: 'grey', deal: ask(what) }), 'grey', { type: 'answer', offer: offerId('blue', 'grey', ask(what)), yes });

describe('a request to somebody who fights the same enemy', () => {
  it('is only for those with a common enemy, and with a doctrine that asks', () => {
    expect(commonFoes(start, world, 'blue', 'grey')).toEqual(['red']);
    expect(dealProblem(start, world, 'blue', 'grey', ask('aid'))).toBeNull();
    expect(dealProblem(start, world, 'grey', 'blue', ask('aid'))).toBe('request');
    expect(dealProblem({ ...start, wars: ['blue|red'] }, world, 'blue', 'grey', ask('aid'))).toBe('request');
    expect(dealProblem(start, allies(['aid']), 'blue', 'grey', ask('front'))).toBe('request');
    // Whoever has no way across the sea cannot land anywhere.
    const noShips = { ...world, scenario: { ...world.scenario, landings: [] } };
    expect(dealProblem(start, noShips, 'blue', 'grey', ask('front'))).toBe('request');
  });

  it('brings supplies out of the stores of the other, for some time', () => {
    const state = agreed(start, 'aid');
    expect(pledgeOf(state, 'grey', 'blue', 'aid')).toBeDefined();
    const rich = { ...state, industry: { ...state.industry, grey: { ...state.industry.grey!, pool: { arms: 50, engines: 0 } } } };
    const { state: after, events } = pass(world, rich, 91);
    const without = pass(world, { ...rich, pledges: [] }, 91).state;
    // Three a month, for three months
    expect(without.industry.grey!.pool.arms! - after.industry.grey!.pool.arms!).toBeCloseTo(9, 0);
    expect(after.pledges).toEqual([]);
    expect(events).toContainEqual({ type: 'promise', side: 'grey', to: 'blue', what: 'aid', kept: true });
    expect(trustOf(after, 'blue', 'grey')).toBe(testRules.requests.kept);
  });

  it('for a second front makes a landing easier, and builds trust once there is one', () => {
    const state = agreed(start, 'front');
    expect(hasPromisedFront(state, 'grey', 'red')).toBe(true);
    // Not where somebody holds the coast whom the other is at peace with.
    expect(hasPromisedFront(state, 'grey', 'blue')).toBe(false);
    expect(landingOf(state, world, 'grey', 'red')).toBeCloseTo(boost(state, world, 'grey', 'landing') * 1.5);
    const empty = { ...state, units: state.units.filter(({ province }) => province !== 'redField') };
    const sailing = give(world, empty, 'grey', { type: 'move', unitIds: idsIn(empty, 'redWood'), to: 'redField' });
    const { state: after, events } = pass(world, sailing, 10);
    expect(events).toContainEqual({ type: 'promise', side: 'grey', to: 'blue', what: 'front', kept: true });
    expect(trustOf(after, 'blue', 'grey')).toBe(testRules.requests.kept);
    expect(hasPromisedFront(after, 'grey', 'red')).toBe(false);
  });

  it('costs trust when it is broken, and a little when it is refused', () => {
    const { state, events } = pass(world, agreed(start, 'front'), 91);
    expect(events).toContainEqual({ type: 'promise', side: 'grey', to: 'blue', what: 'front', kept: false });
    expect(trustOf(state, 'blue', 'grey')).toBe(-testRules.requests.broken);
    expect(trustOf(agreed(start, 'front', false), 'blue', 'grey')).toBe(-testRules.requests.refused);
  });

  it('cannot be made again at once', () => {
    const kinds = (state: CampaignState) => openDeals(state, world, 'blue', 'grey').filter(({ type }) => type === 'request');
    expect(kinds(start)).toEqual([ask('aid'), ask('front')]);
    const refused = agreed(start, 'aid', false);
    expect(kinds(refused)).toEqual([ask('front')]);
    expect(kinds({ ...refused, tick: refused.tick + testRules.requests.again * 4 })).toEqual([ask('aid'), ask('front')]);
  });

  it('looks at the heart of a country, not at a desert beyond the sea', () => {
    const world: World = { rules: campaignRules, scenario: world1941 };
    const start = createCampaign(world);
    const reasons = (state: CampaignState, side: string) => weigh(state, world, side, { from: 'ussr', deal: { type: 'request', what: 'aid' } });
    const pressed = (state: CampaignState, side: string) => reasons(state, side).some(({ id, weight }) => id === 'frontAtHome' && weight < 0);
    expect(start.wars).toContain('germany|ussr');
    expect(pressed(start, 'uk')).toBe(false);
    // A landing at Southampton is another matter.
    expect(pressed({ ...start, holders: { ...start.holders, southampton: 'germany' } }, 'uk')).toBe(true);
  });

  it('is weighed with reasons, and the computer makes it when there is hope', () => {
    const offer = { from: 'blue', deal: ask('aid') };
    const reasons = weigh(start, world, 'grey', offer).map(({ id }) => id);
    expect(reasons).toEqual(expect.arrayContaining(['sameEnemy', 'theyHold', 'emptyStores']));
    const far = { ...start, industry: { ...start.industry, grey: { ...start.industry.grey!, pool: { arms: 99, engines: 99 } } } };
    // The sea keeps the enemy away. Without it, nobody gives weapons to others.
    const { redWood, ...others } = world.scenario.provinces;
    const bridge: World = { ...world, scenario: { ...world.scenario, provinces: { ...others, redWood: { ...redWood!, sea: [] } } } };
    expect(weigh(far, world, 'grey', offer).some(({ id }) => id === 'frontAtHome')).toBe(false);
    expect(weigh(far, bridge, 'grey', offer).find(({ id }) => id === 'frontAtHome')?.weight).toBeLessThan(0);
    expect(wouldTake(far, bridge, 'grey', offer)).toBe(false);
    expect(wouldTake(far, world, 'grey', offer)).toBe(true);
    expect(planTalks(far, world, 'blue')).toContainEqual({ type: 'offer', to: 'grey', deal: ask('aid') });
    for (const { own, theirs } of dealsFor(far, world, 'blue', 'grey').filter(({ deal }) => deal.type === 'request')) expect(own.length * theirs.length).toBeGreaterThan(0);
  });

  it('survives saving', () => {
    const state = { ...agreed(start, 'aid'), scorched: { middle: 40 } };
    expect(readSave(writeSave({ player: 'blue', campaign: state }), [world]).campaign).toMatchObject({ pledges: state.pledges, scorched: { middle: 40 } });
  });
});

describe('the doctrines of the game', () => {
  it('belong to a tree with decisions, and have words for all they say', () => {
    for (const [name, { views = [], pleas = [], asks = [] }] of Object.entries(doctrines)) {
      expect(campaignRules.focuses).toHaveProperty(name);
      for (const { id, about, when = [] } of [...views, ...pleas]) {
        const topics = about === 'pocket' ? ['pocket'] : ['deal', 'offer'];
        for (const topic of topics) expect(text).toHaveProperty([`reason.${topic}.${id}`]);
        for (const one of when) if (one.type === 'chose') expect(decisions[name]![one.decision]!.options).toHaveProperty(one.option);
      }
      for (const what of asks) for (const key of [`deal.request-${what}`, `talks.asked.${what}`]) expect(text).toHaveProperty([key]);
    }
  });

  it('give the Soviet Union another posture than Germany', () => {
    expect(doctrines.germany).toBeUndefined();
    expect(doctrines.ussr!.reserve!.waiting).toBeGreaterThan(campaignRules.battlefield.reserve);
    expect(doctrines.ussr!.views!.some(({ about, weight }) => about === 'exchange' && weight < 0)).toBe(true);
    expect(doctrines.ussr!.asks).toEqual(['aid', 'front']);
  });
});
