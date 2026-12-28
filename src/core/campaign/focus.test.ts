import { describe, expect, it } from 'vitest';
import { boost, daysLeft, focusStatus, helpFor, nextFocus } from './focus';
import { factoriesOf, outputOf, resourcesOf } from './industry';
import { annex, declareWar, joinFaction, takeRegions } from './politics';
import { readSave, writeSave } from './save';
import { give, idsIn, pass, testWorld } from './testWorld';
import type { CampaignEvent, CampaignScenario, CampaignState, FocusDef, FocusEffect, FocusTree, World } from './types';
import { areEnemies, areFriends, createCampaign } from './world';

const focus = (effects: readonly FocusEffect[], rest: Partial<FocusDef> = {}): FocusDef =>
  ({ branch: 'political', at: [0, 0], days: 5, effects, ...rest });

const SIDES = ['red', 'blue', 'green', 'pink'];
/** Green and pink live in blue's back yard, and nobody fights them yet. */
function begin(tree: FocusTree, scenario: Partial<CampaignScenario> = {}, armies: CampaignScenario['armies'] = {}): { w: World; s: CampaignState } {
  const base = testWorld(armies, { focuses: { tree } });
  const regions = {
    ...base.scenario.regions,
    blueWood: { ...base.scenario.regions.blueWood!, home: 'green' },
    redWood: { ...base.scenario.regions.redWood!, home: 'pink' },
  };
  const w = { ...base, scenario: { ...base.scenario, regions, sides: SIDES, focuses: { red: { tree: 'tree' } }, ...scenario } };
  return { w, s: createCampaign(w) };
}
const enemies = (s: CampaignState, a: string, b: string) => areEnemies(s, a, b);

describe('focuses', () => {
  it('take their days, and then take effect', () => {
    const { w, s } = begin({ a: focus([{ type: 'factories', count: 2 }, { type: 'equipment', amounts: { arms: 50 } }]) });
    const started = give(w, s, 'red', { type: 'focus', focus: 'a' });
    expect(daysLeft(started, w, 'red')).toBe(5);
    expect(focusStatus(started, w, 'red', 'a')).toBe('current');
    const before = pass(w, started, 4).state;
    expect(factoriesOf(before, w, 'red')).toBe(30);
    const { state, events } = pass(w, before, 1);
    expect(events).toContainEqual({ type: 'focusDone', side: 'red', focus: 'a' });
    expect(factoriesOf(state, w, 'red')).toBe(32);
    expect(state.industry.red!.pool.arms).toBeGreaterThan(60);
    expect(state.focus.red).toEqual({ done: ['a'], current: null, days: 0 });
  });

  it('open one after the other, and rule each other out', () => {
    const more: FocusEffect[] = [{ type: 'factories', count: 1 }];
    const { w, s } = begin({ a: focus(more), b: focus(more, { needs: ['a'] }), c: focus(more, { excludes: ['a'] }) });
    expect(focusStatus(s, w, 'red', 'b')).toBe('locked');
    expect(() => give(w, s, 'red', { type: 'focus', focus: 'b' })).toThrow(/cannot/);
    const done = { ...s, focus: { ...s.focus, red: { done: ['a'], current: null, days: 0 } } };
    expect([focusStatus(done, w, 'red', 'b'), focusStatus(done, w, 'red', 'c')]).toEqual(['open', 'excluded']);
  });

  it('wait for the world to be ready', () => {
    const more: FocusEffect[] = [{ type: 'factories', count: 1 }];
    const { w, s } = begin({
      war: focus(more, { when: [{ type: 'atWar', on: 'green' }] }),
      later: focus(more, { when: [{ type: 'date', from: '1941-01-03' }] }),
    });
    expect([focusStatus(s, w, 'red', 'war'), focusStatus(s, w, 'red', 'later')]).toEqual(['waiting', 'waiting']);
    expect(focusStatus(pass(w, s, 3).state, w, 'red', 'later')).toBe('open');
  });

  it('are passed over when they would change nothing', () => {
    const { w, s } = begin({ a: focus([{ type: 'annex', side: 'nobody' }]), b: focus([{ type: 'factories', count: 1 }], { needs: ['a'] }) });
    expect([focusStatus(s, w, 'red', 'a'), focusStatus(s, w, 'red', 'b')]).toEqual(['pointless', 'open']);
  });

  it('change numbers for good, some only for one kind of unit', () => {
    const { w, s } = begin({
      a: focus([{ type: 'boost', stat: 'production', by: 0.2 }, { type: 'boost', stat: 'attack', by: 0.1, units: ['fast'] }]),
      b: focus([{ type: 'resources', amounts: { fuel: 7 } }]),
    }, { focuses: { red: { tree: 'tree', done: ['a', 'b'] } } });
    expect(outputOf(s, w, 'red', 'arms')).toBe(18);
    expect([boost(s, w, 'red', 'attack', 'fast'), boost(s, w, 'red', 'attack', 'foot'), boost(s, w, 'blue', 'production')]).toEqual([1.1, 1, 1]);
    expect(resourcesOf(s, w, 'red').fuel!.own).toBe(107);
  });

  it('send help to those at war', () => {
    const { w, s } = begin({ a: focus([{ type: 'send', to: ['blue', 'green'], equipment: { arms: 30 } }]) }, {
      focuses: { pink: { tree: 'tree', done: ['a'] } },
    });
    expect(helpFor(s, w, 'blue')).toEqual({ arms: 30 });
    expect(helpFor(s, w, 'green')).toEqual({});
  });

  it('are taken by the computer in order, but dates come first', () => {
    const more: FocusEffect[] = [{ type: 'factories', count: 1 }];
    const { w, s } = begin({ a: focus(more, { days: 35 }), never: focus(more, { ai: 'never' }), b: focus(more, { ai: '1941-02-15' }) });
    expect(nextFocus(s, w, 'red')).toBe('a');
    // What would still be under way on such a date has to wait.
    expect(nextFocus({ ...s, tick: 4 * 40 }, w, 'red')).toBeNull();
    expect(nextFocus({ ...s, tick: 4 * 46 }, w, 'red')).toBe('b');
  });
});

describe('focuses of one kind of government', () => {
  const more: FocusEffect[] = [{ type: 'factories', count: 1 }];
  const red = { type: 'rule', ideology: 'fascist' } as const;
  const tree: FocusTree = {
    plan: focus(more, { when: [red], ai: '1941-01-20' }),
    after: focus(more, { needs: ['plan'], days: 35 }),
    shared: focus(more, { when: [{ type: 'any', of: [red, { type: 'rule', ideology: 'neutral' }] }] }),
    asked: focus(more, { when: [{ type: 'rule', side: 'blue', ideology: 'communist' }] }),
    mood: focus(more, { when: [{ type: 'support', ideology: 'democratic', atLeast: 30 }] }),
  };
  const status = ({ w, s }: { w: World; s: CampaignState }) => Object.keys(tree).map((id) => focusStatus(s, w, 'red', id));
  const under = (rule: 'fascist' | 'neutral' | 'democratic') => begin(tree, { ideologies: { red: rule, blue: 'democratic' } });

  it('are barred for the others, and what comes after them is not', () => {
    expect(status(under('fascist'))).toEqual(['open', 'locked', 'open', 'waiting', 'waiting']);
    expect(status(under('neutral'))).toEqual(['barred', 'open', 'open', 'waiting', 'waiting']);
    expect(status(under('democratic'))).toEqual(['barred', 'open', 'barred', 'waiting', 'open']);
  });

  it('go by history in a campaign that is only about the war', () => {
    expect(status(begin(tree))).toEqual(['open', 'locked', 'open', 'waiting', 'waiting']);
  });

  it('do not keep the computer waiting for their day when they are barred', () => {
    const [own, other] = [under('fascist'), under('democratic')];
    // The long one would still be under way when the plan is due.
    expect(nextFocus(own.s, own.w, 'red')).toBe('shared');
    expect(nextFocus(other.s, other.w, 'red')).toBe('after');
  });

  it('move opinion only where there are governments', () => {
    const effects: FocusEffect[] = [{ type: 'sway', ideology: 'neutral', by: 4 }];
    const calm = { calm: focus(effects) };
    const [with_, without] = [begin(calm, { ideologies: { red: 'fascist' } }), begin(calm)];
    expect([focusStatus(with_.s, with_.w, 'red', 'calm'), focusStatus(without.s, without.w, 'red', 'calm')]).toEqual(['open', 'pointless']);
    const { state } = pass(with_.w, give(with_.w, with_.s, 'red', { type: 'focus', focus: 'calm' }), 5);
    expect(state.politics.red!.support.neutral).toBeCloseTo(with_.s.politics.red!.support.neutral + 4);
  });
});

describe('wars', () => {
  const none = (): CampaignEvent[] => [];

  it('bring in the friends of the one attacked, and those who promised to help', () => {
    const { w, s } = begin({}, { wars: [], factions: { green: 'club' }, guarantees: [['green', 'blue']] });
    const events = none();
    const war = declareWar(s, w, 'red', 'blue', events);
    expect([enemies(war, 'red', 'blue'), enemies(war, 'red', 'green'), enemies(war, 'red', 'pink')]).toEqual([true, true, false]);
    expect(areFriends(war, 'blue', 'green')).toBe(true);
    expect(events).toContainEqual({ type: 'war', side: 'red', on: 'green' });
  });

  it('bring in the friends of the attacker only if they follow it', () => {
    const factions = { red: 'club', pink: 'club' };
    const alone = begin({}, { wars: [], factions });
    expect(enemies(declareWar(alone.s, alone.w, 'red', 'blue', none()), 'pink', 'blue')).toBe(false);
    const both = begin({}, { wars: [], factions, followers: { pink: 'red' } });
    expect(enemies(declareWar(both.s, both.w, 'red', 'blue', none()), 'pink', 'blue')).toBe(true);
  });

  it('are shared by whoever joins a faction, unless it is only on paper', () => {
    const { w, s } = begin({}, { factions: { red: 'club' } });
    expect(enemies(joinFaction(s, w, 'pink', 'club', none()), 'pink', 'blue')).toBe(true);
    const onPaper = joinFaction(s, w, 'pink', 'club', none(), true);
    expect([areFriends(onPaper, 'pink', 'red'), enemies(onPaper, 'pink', 'blue')]).toEqual([true, false]);
    // Not with somebody it is fighting
    expect(joinFaction(s, w, 'blue', 'club', none())).toBe(s);
  });
});

describe('land without a fight', () => {
  it('comes with the army and the stores of a country that is taken over', () => {
    const { w, s } = begin({}, {}, { redWood: { foot: 2 } });
    const after = annex(s, w, 'red', 'pink', []);
    expect([after.owners.redWood, after.holders.redWood, after.homes.redWood]).toEqual(['red', 'red', 'red']);
    expect(after.units.map(({ side }) => side)).toEqual(['red', 'red']);
    expect(after.industry.red!.pool.arms).toBeGreaterThanOrEqual(s.industry.red!.pool.arms!);
  });

  it('sends home who stood there, and ends a country that has none left', () => {
    const { w, s } = begin({}, { wars: [['green', 'red']] }, { blueField: { foot: 1 }, blueWood: { foot: 1 } });
    const part = takeRegions(s, w, 'red', ['blueField'], []);
    expect(idsIn(part, 'middle').length + idsIn(part, 'blueCity').length).toBe(1);
    const gone = takeRegions(s, w, 'red', ['blueWood'], []);
    expect([gone.units.length, gone.wars]).toEqual([1, []]);
  });

  it('takes its factories off the lines of whoever had it, so that it can be saved', () => {
    const { w, s } = begin({ a: focus([{ type: 'take', regions: ['middle'], from: ['blue'] }]) });
    const { state } = pass(w, give(w, s, 'red', { type: 'focus', focus: 'a' }), 5);
    expect([state.owners.middle, factoriesOf(state, w, 'blue')]).toEqual(['red', 60]);
    expect(Object.values(state.industry.blue!.lines).reduce((sum, { factories }) => sum + factories, 0)).toBe(60);
    const save = { player: 'red', campaign: state };
    expect(readSave(writeSave(save), [w])).toEqual(save);
  });
});
