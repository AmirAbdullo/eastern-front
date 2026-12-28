import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { planDecisions } from '../../ai/diplomacy';
import { boost, driftOf, focusStatus, isMet, nextFocus, trustOf } from './focus';
import { readSave, writeSave } from './save';
import { choiceOf, drawPaths } from './story';
import { give, pass, testRules, testWorld } from './testWorld';
import type { CampaignScenario, DecisionDef, World } from './types';
import { createCampaign, hasWon } from './world';

const deal: DecisionDef = {
  from: '1941-01-05', days: 10,
  options: {
    refuse: {},
    accept: {
      effects: [{ type: 'factories', count: 2 }, { type: 'boost', stat: 'attack', by: 0.1 }, { type: 'trust', side: 'blue', by: 30 }],
      later: [
        { after: 20, effects: [{ type: 'as', side: 'blue', effect: { type: 'boost', stat: 'defense', by: 0.2 } }] },
        { after: 30, when: [{ type: 'atPeace' }], effects: [{ type: 'factories', count: 50 }] },
      ],
    },
    dream: { when: [{ type: 'holds', region: 'blueCity' }], effects: [{ type: 'factories', count: 99 }] },
  },
};
const make = (decisions: Record<string, DecisionDef> = { deal }, scenario: Partial<CampaignScenario> = {}): World => testWorld({ redCity: { foot: 1 }, blueCity: { foot: 1 } }, {
  ...testRules, decisions: { red: decisions },
  focuses: { red: {
    talk: { branch: 'political', at: [0, 0], days: 7, when: [{ type: 'chose', decision: 'deal', option: 'accept' }], effects: [{ type: 'factories', count: 1 }] },
    next: { branch: 'political', at: [0, 1], days: 7, needs: ['talk'], effects: [{ type: 'factories', count: 1 }] },
  } },
  paths: { red: { history: { weight: 1, choices: {} }, other: { weight: 3, choices: { deal: 'accept' } } } },
}, { focuses: { red: { tree: 'red' } }, ...scenario });
const world = make();
const start = createCampaign(world);
const due = pass(world, start, 5);

describe('a decision', () => {
  it('comes up by itself on its day, and only once', () => {
    expect(pass(world, start, 3).state.story.red!.open).toEqual([]);
    expect(due.events.filter(({ type }) => type === 'decision')).toEqual([{ type: 'decision', side: 'red', decision: 'deal' }]);
    expect(due.state.story.red!.open).toHaveLength(1);
    expect(start.story.blue).toBeUndefined();
  });

  it('waits for what has to be so before', () => {
    const peace = make({ deal: { ...deal, when: [{ type: 'atPeace' }] } });
    expect(pass(peace, createCampaign(peace), 8).state.story.red!.open).toEqual([]);
    const late = make({ deal: { ...deal, until: '1941-01-05' } });
    expect(pass(late, createCampaign(late), 8).state.story.red!.open).toEqual([]);
  });

  it('goes as in history when nobody decides', () => {
    const { state, events } = pass(world, due.state, 11);
    expect(state.story.red).toMatchObject({ taken: { deal: 'refuse' }, open: [] });
    expect(events).toContainEqual({ type: 'decided', side: 'red', decision: 'deal', option: 'refuse' });
  });

  it('does some things at once', () => {
    const state = give(world, due.state, 'red', { type: 'decide', decision: 'deal', option: 'accept' });
    expect(state.factories.redCity).toBe(due.state.factories.redCity! + 2);
    expect(boost(state, world, 'red', 'attack')).toBeCloseTo(1.1);
    expect(trustOf(state, 'blue', 'red')).toBe(30);
  });

  it('does others later, if the world is still like that', () => {
    const state = give(world, due.state, 'red', { type: 'decide', decision: 'deal', option: 'accept' });
    const before = pass(world, state, 18);
    expect(boost(before.state, world, 'blue', 'defense')).toBe(1);
    const after = pass(world, before.state, 20);
    expect(boost(after.state, world, 'blue', 'defense')).toBeCloseTo(1.2);
    expect(after.events.filter(({ type }) => type === 'consequence')).toEqual([{ type: 'consequence', side: 'red', decision: 'deal', option: 'accept', index: 0 }]);
    expect(after.state.story.red).toMatchObject({ pending: [], came: [{ index: 0 }] });
    expect(after.state.factories.redCity).toBe(state.factories.redCity);
  });

  it('cannot be made twice, out of turn, or for something impossible', () => {
    const decide = (option: string) => () => give(world, due.state, 'red', { type: 'decide', decision: 'deal', option });
    expect(decide('dream')).toThrow('not possible');
    expect(decide('nonsense')).toThrow('not open');
    expect(() => give(world, start, 'red', { type: 'decide', decision: 'deal', option: 'accept' })).toThrow('not open');
    const made = give(world, due.state, 'red', { type: 'decide', decision: 'deal', option: 'refuse' });
    expect(() => give(world, made, 'red', { type: 'decide', decision: 'deal', option: 'accept' })).toThrow('not open');
  });
});

describe('a decision of another government', () => {
  const plan: DecisionDef = {
    from: '1941-01-03', days: 5,
    options: {
      attack: { when: [{ type: 'rule', ideology: 'fascist' }], effects: [{ type: 'factories', count: 9 }] },
      wait: { effects: [
        { type: 'sway', ideology: 'democratic', by: 5 }, { type: 'drift', ideology: 'democratic', by: 1 },
        { type: 'as', side: 'blue', effect: { type: 'drift', ideology: 'communist', by: 2 } },
      ] },
    },
  };
  const ruledBy = (ideology: 'fascist' | 'neutral') => make({ plan }, { ideologies: { red: ideology, blue: 'democratic' } });

  it('goes to the first thing that it can do when nobody decides', () => {
    for (const [ideology, option] of [['fascist', 'attack'], ['neutral', 'wait']] as const) {
      const own = ruledBy(ideology);
      const state = pass(own, createCampaign(own), 3).state;
      expect(planDecisions(state, own, 'red')).toEqual([{ type: 'decide', decision: 'plan', option }]);
      expect(pass(own, state, 6).state.story.red!.taken).toEqual({ plan: option });
    }
    const other = ruledBy('neutral');
    expect(() => give(other, pass(other, createCampaign(other), 3).state, 'red', { type: 'decide', decision: 'plan', option: 'attack' })).toThrow('not possible');
  });

  it('moves opinion at once and for good, at home and abroad', () => {
    const own = ruledBy('neutral');
    const open = pass(own, createCampaign(own), 3).state;
    const state = give(own, open, 'red', { type: 'decide', decision: 'plan', option: 'wait' });
    expect(state.politics.red!.support.democratic).toBeCloseTo(open.politics.red!.support.democratic + 5);
    expect([driftOf(state, own, 'red'), driftOf(state, own, 'blue')]).toEqual([{ democratic: 1 }, { communist: 2 }]);
  });
});

describe('what depends on a decision', () => {
  const decided = (option: string) => give(world, due.state, 'red', { type: 'decide', decision: 'deal', option });

  it('opens a focus, or takes it out of the way', () => {
    expect(focusStatus(due.state, world, 'red', 'talk')).toBe('waiting');
    expect(focusStatus(due.state, world, 'red', 'next')).toBe('locked');
    expect(focusStatus(decided('accept'), world, 'red', 'talk')).toBe('open');
    expect(focusStatus(decided('refuse'), world, 'red', 'talk')).toBe('ruledOut');
    expect(nextFocus(decided('refuse'), world, 'red')).toBe('next');
  });

  it('can be asked about by others', () => {
    const chose = { type: 'chose', side: 'red', decision: 'deal', option: 'accept' } as const;
    expect(isMet(decided('accept'), world, 'blue', chose)).toBe(true);
    expect(isMet(decided('refuse'), world, 'blue', { type: 'not', of: chose })).toBe(true);
    expect(isMet(decided('accept'), world, 'blue', { type: 'trust', side: 'red', atLeast: 30 })).toBe(true);
    expect(isMet(decided('accept'), world, 'blue', { type: 'any', of: [{ type: 'atPeace' }, chose] })).toBe(true);
  });

  it('changes what a faction has to hold', () => {
    const aims = make({ deal: { ...deal, options: { refuse: {}, accept: { effects: [{ type: 'aim', cities: ['redCity'] }] } } } }, {
      victory: { axis: ['blueCity'], allies: ['redCity'] }, factions: { red: 'axis', blue: 'allies' },
    });
    const { state } = pass(aims, createCampaign(aims), 5);
    expect(hasWon(state, aims, 'red')).toBe(false);
    expect(hasWon(give(aims, state, 'red', { type: 'decide', decision: 'deal', option: 'accept' }), aims, 'red')).toBe(true);
  });
});

describe('the past', () => {
  it('counts as decided like in history, with what is still to come of it', () => {
    const later = make({ deal: { ...deal, from: '1940-12-20', options: { refuse: { effects: [{ type: 'trust', side: 'blue', by: -10 }], later: deal.options.accept!.later! }, accept: {} } } });
    const state = createCampaign(later);
    expect(state.story.red).toMatchObject({ taken: { deal: 'refuse' }, open: [], pending: [{ index: 0, on: '1941-01-09' }, { index: 1 }] });
    expect(state.trust).toEqual({ 'blue|red': -10 });
    expect(boost(pass(later, state, 10).state, later, 'blue', 'defense')).toBeCloseTo(1.2);
  });
});

describe('the computer', () => {
  it('decides as in history, unless it is free and on another path', () => {
    expect(planDecisions(due.state, world, 'red')).toEqual([{ type: 'decide', decision: 'deal', option: 'refuse' }]);
    expect(start.paths).toEqual({});
    expect(choiceOf({ ...due.state, paths: { red: 'other' } }, world, 'red', 'deal')).toBe('accept');
  });

  it('draws the same path from the same seed, and all of them now and then', () => {
    const drawn = Array.from({ length: 200 }, (_, seed) => drawPaths(world, seed).red);
    expect(drawn).toEqual(Array.from({ length: 200 }, (_, seed) => createCampaign(world, seed, true).paths.red));
    const other = drawn.filter((path) => path === 'other').length;
    expect(other).toBeGreaterThan(120);
    expect(other).toBeLessThan(180);
  });

  it('takes no path that history has already left', () => {
    const later = make({ deal: { ...deal, from: '1940-12-20' } });
    expect(new Set(Array.from({ length: 50 }, (_, seed) => drawPaths(later, seed).red))).toEqual(new Set(['history']));
  });
});

describe('a save', () => {
  const real: World = { scenario: barbarossa, rules: campaignRules };
  const { state } = pass(real, createCampaign(real, 5, true), 1);

  it('keeps the story, and gets one if it is from before there were any', () => {
    expect(readSave(writeSave({ player: 'germany', campaign: state }), [real]).campaign).toEqual(state);
    const { story: _story, paths: _paths, lasting: _lasting, trust: _trust, aims: _aims, ...old } = state;
    const back = readSave(writeSave({ player: 'germany', campaign: old as typeof state }), [real]).campaign;
    expect(back.story).toEqual(createCampaign(real).story);
  });

  it('with a decision that does not exist is refused', () => {
    const broken = { ...state, story: { germany: { taken: { nonsense: 'yes' }, open: [], pending: [], came: [] } } };
    expect(() => readSave(writeSave({ player: 'germany', campaign: broken }), [real])).toThrow('decisions');
    expect(() => readSave(writeSave({ player: 'germany', campaign: { ...state, lasting: { germany: ['germany.strategy.west.0.9'] } } }), [real])).toThrow('effects');
  });
});
