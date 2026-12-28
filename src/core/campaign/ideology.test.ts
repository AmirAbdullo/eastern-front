import { describe, expect, it } from 'vitest';
import {
  appointProblem, causesOf, coupReasons, exhaustionOf, ideologies, influenceProblem, leverageOf, overthrowProblem, reformProblem, rivalOf,
  swayed, trendOf, wayOf, workShare,
} from './ideology';
import { applyOrder } from './orders';
import { focusStatus } from './focus';
import { joinProblem, warProblem } from './politics';
import { readSave, writeSave } from './save';
import { give, holding, pass, testRules, testWorld } from './testWorld';
import type { CampaignRules, CampaignScenario, CampaignState, Ideology, Politics, PoliticsRules, Support, World } from './types';
import { areEnemies, createCampaign, hasWon, menFor, pairOf, ruleOf, sharesVictory } from './world';

/* Red is a great power next to blue. Green lives in blueWood, and the capital of blue is far behind. */

const lean = (democratic: number, fascist: number, communist: number, neutral: number): Support => ({ democratic, fascist, communist, neutral });
const total = (support: Support): number => ideologies.reduce((sum, id) => sum + support[id], 0);

interface Setting {
  readonly scenario?: Partial<CampaignScenario>;
  readonly politics?: Partial<PoliticsRules>;
  readonly rules?: Partial<CampaignRules>;
  readonly armies?: CampaignScenario['armies'];
}

function begin({ scenario = {}, politics = {}, rules = {}, armies = {} }: Setting = {}): { w: World; s: CampaignState } {
  const base = testWorld(armies, { ...rules, politics: { ...testRules.politics, ...politics } });
  const regions = { ...base.scenario.regions, blueWood: { ...base.scenario.regions.blueWood!, home: 'green' } };
  const w: World = { ...base, scenario: {
    ...base.scenario, regions, sides: ['red', 'blue', 'green'], majors: ['red', 'blue'], wars: [],
    capitals: { red: 'redCity', blue: 'blueCity', green: 'blueWood' }, surrender: { exiles: [], limits: {} },
    ideologies: { red: 'fascist', blue: 'democratic', green: 'neutral' },
    support: { red: lean(20, 60, 5, 15), blue: lean(70, 5, 10, 15), green: lean(20, 20, 10, 50) },
    blocs: { fists: 'fascist', votes: 'democratic', fields: 'communist' },
    ...scenario,
  } };
  return { w, s: createCampaign(w) };
}

const having = (state: CampaignState, side: string, change: Partial<Politics>): CampaignState =>
  ({ ...state, politics: { ...state.politics, [side]: { ...state.politics[side]!, ...change } } });
/** Everything but the pull of the roots, which is always there. */
const why = (state: CampaignState, world: World, side: string) => causesOf(state, world, side).filter(({ id }) => id !== 'roots');
const types = (events: readonly { readonly type: string }[]): string[] => events.map(({ type }) => type);

describe('support', () => {
  it('always adds up to all of the people, and nobody disappears', () => {
    let support = lean(40, 30, 20, 10);
    for (const [id, by] of [['fascist', 30], ['communist', 200], ['democratic', -90], ['neutral', 12.5]] as const) {
      support = swayed(support, id, by);
      expect(total(support)).toBeCloseTo(100, 9);
      expect(Math.min(...ideologies.map((one) => support[one]))).toBeGreaterThan(0.9);
    }
  });

  it('is taken from the others in proportion to what they have', () => {
    expect(swayed(lean(50, 20, 20, 10), 'democratic', 10)).toEqual(lean(60, 16, 16, 8));
  });

  it('stays where it is as long as nothing pulls at it', () => {
    const { w, s } = begin();
    expect(why(s, w, 'green')).toEqual([]);
    expect(pass(w, s, 60).state.politics.green!.support.neutral).toBeCloseTo(50, 9);
  });

  it('moves by what the list of causes says, and by nothing else', () => {
    const { w, s } = begin({ politics: { incumbent: 1.5 } });
    const trend = trendOf(s, w, 'red');
    expect(why(s, w, 'red')).toEqual([{ id: 'government', ideology: 'fascist', by: 1.5 }]);
    expect(trend.fascist).toBeCloseTo(1.5);
    expect(pass(w, s, 30).state.politics.red!.support.fascist).toBeCloseTo(61.5, 5);
  });

  it('comes to rest where the pull of the roots is as strong as the push', () => {
    const { w, s } = begin({ politics: { roots: 0.5, incumbent: 5 } });
    const { fascist } = pass(w, s, 600).state.politics.red!.support;
    expect(fascist).toBeGreaterThan(69);
    expect(fascist).toBeLessThan(71);
  });

  it('has the same rules on both sides of a save, and an old save gets governments', () => {
    const { w, s } = begin();
    const text = writeSave({ player: 'red', campaign: s });
    expect(readSave(text, [w]).campaign).toEqual(s);
    const { politics: _, influence: __, attackers: ___, ...old } = s;
    expect(readSave(writeSave({ player: 'red', campaign: old as CampaignState }), [w]).campaign).toEqual(s);
    const broken = having(s, 'red', { support: lean(90, 60, 5, 15) });
    expect(() => readSave(writeSave({ player: 'red', campaign: broken }), [w])).toThrow('politics');
  });

  it('knows who began the wars of an old save', () => {
    const read = (scenario: Partial<CampaignScenario>, change: Partial<CampaignState>, isOld = true) => {
      const { w, s } = begin({ scenario });
      const { attackers, ...rest } = { ...s, tick: 40, ...change };
      return readSave(writeSave({ player: 'red', campaign: (isOld ? rest : { ...rest, attackers }) as CampaignState }), [w]).campaign.attackers;
    };
    const wars = ['blue|green', 'blue|red'];
    // A war of the start was begun by the first of the two, whoever that is, but not when it broke out again later.
    expect(read({ wars: [['blue', 'red']] }, {})).toEqual({ 'blue|red': 'blue' });
    expect(read({ wars: [['blue', 'red']] }, { begun: { 'blue|red': 4 } })).toEqual({ 'blue|red': 'red' });
    // For later ones it goes by the governments, and nobody is blamed between two of a kind.
    expect(read({}, { wars })).toEqual({ 'blue|green': 'green', 'blue|red': 'red' });
    expect(read({ ideologies: { red: 'fascist', blue: 'neutral', green: 'neutral' } }, { wars })).toEqual({ 'blue|red': 'red' });
    // Blue would be the likelier one, but green stands with the invader.
    const ideologies = { red: 'fascist', blue: 'communist', green: 'neutral' } as const;
    expect(read({ ideologies }, { wars })).toEqual({ 'blue|green': 'blue', 'blue|red': 'red' });
    expect(read({ ideologies }, { wars, factions: { red: 'fists', green: 'fists' } })).toEqual({ 'blue|green': 'green', 'blue|red': 'red' });
    // That also tells who it was between two of a kind.
    const alike = { red: 'fascist', blue: 'neutral', green: 'neutral' } as const;
    expect(read({ ideologies: alike }, { wars, factions: { red: 'fists', green: 'fists' } })).toEqual({ 'blue|green': 'green', 'blue|red': 'red' });
    // But a war of the start stays what it was, whoever has come in since.
    expect(read({ wars: [['blue', 'red']] }, { wars, factions: { red: 'fists', green: 'fists' } })).toEqual({ 'blue|green': 'green', 'blue|red': 'blue' });
    // What a newer save says stays as it is.
    expect(read({}, { wars, attackers: { 'blue|red': 'blue' } }, false)).toEqual({ 'blue|red': 'blue' });
  });

  it('does not exist in a campaign that is only about the war', () => {
    const w = testWorld({});
    const s = createCampaign(w);
    expect(s.politics).toEqual({});
    expect(pass(w, s, 5).state.politics).toEqual({});
    expect(workShare(s, w, 'red')).toBe(1);
    for (const order of [{ type: 'appoint', adviser: 'press' }, { type: 'reform', to: 'neutral' }, { type: 'influence', on: 'blue' }] as const) {
      expect(() => applyOrder(s, w, 'red', order)).toThrow();
    }
  });
});

describe('causes', () => {
  it('come from focuses and decisions, at once or for good', () => {
    const { w, s } = begin({
      rules: { focuses: { tree: { plan: { branch: 'political', at: [0, 0], days: 2, effects: [
        { type: 'sway', ideology: 'democratic', by: 5 }, { type: 'drift', ideology: 'democratic', by: 3 },
        { type: 'as', side: 'green', effect: { type: 'sway', ideology: 'communist', by: 9 } },
      ] } } } },
      scenario: { focuses: { red: { tree: 'tree' } } },
    });
    const done = pass(w, give(w, s, 'red', { type: 'focus', focus: 'plan' }), 2).state;
    expect(done.politics.red!.support.democratic).toBeCloseTo(25.1, 5);
    expect(done.politics.green!.support.communist).toBeCloseTo(19, 5);
    expect(why(done, w, 'red')).toEqual([{ id: 'focus', ideology: 'democratic', by: 3 }]);
  });

  it('come from advisers once they have found their way around', () => {
    const { w, s } = begin();
    const seated = give(w, s, 'red', { type: 'appoint', adviser: 'demagogue' });
    expect(why(seated, w, 'red')).toEqual([]);
    // The other great power is a democracy, and does not like what it hears.
    expect(seated.trust['blue|red']).toBe(-5);
    const later = pass(w, seated, 10).state;
    expect(why(later, w, 'red')).toEqual([{ id: 'adviser', about: 'demagogue', ideology: 'fascist', by: 6 }]);
    expect(workShare(later, w, 'red')).toBeCloseTo(0.9);
    expect(() => give(w, later, 'red', { type: 'appoint', adviser: 'demagogue', out: true })).toThrow('stay');
    expect(give(w, pass(w, later, 20).state, 'red', { type: 'appoint', adviser: 'demagogue', out: true }).politics.red!.advisers).toEqual([]);
  });

  it('leave room for so many advisers, and for each of them once', () => {
    const { w, s } = begin();
    const one = give(w, s, 'red', { type: 'appoint', adviser: 'press' });
    expect(appointProblem(one, w, 'red', 'press')).toBe('taken');
    const two = give(w, one, 'red', { type: 'appoint', adviser: 'envoy' });
    expect(appointProblem(two, w, 'red', 'mediator')).toBe('seat');
    expect(appointProblem(two, w, 'red', 'constructor')).toBe('unknown');
    // A small country has one seat.
    expect(appointProblem(give(w, s, 'green', { type: 'appoint', adviser: 'press' }), w, 'green', 'envoy')).toBe('seat');
  });

  it('wear a government out in a long or a bad war, and one that was attacked much less', () => {
    const { w, s } = begin({
      scenario: { wars: [['red', 'blue']] },
      politics: { exhaustion: { months: 10, time: 0.6, attacked: 0.5, land: 1, capital: 0.5, most: 2, cost: 4, broken: 1 } },
    });
    expect(exhaustionOf(s, w, 'red')).toBe(0);
    const later = { ...s, tick: 4 * 30 * 5 };
    expect(exhaustionOf(later, w, 'red')).toBeCloseTo(0.5);
    const by = (side: string) => causesOf(later, w, side).find(({ id }) => id === 'exhaustion')!;
    expect(by('red')).toEqual({ id: 'exhaustion', ideology: 'fascist', by: -2 });
    expect(by('blue').by).toBeCloseTo(-1);
    // Time alone only does so much, and blue does not blame its government for land that an enemy has taken.
    expect(exhaustionOf({ ...s, tick: 4 * 30 * 50 }, w, 'red')).toBeCloseTo(0.6);
    expect(exhaustionOf(holding(w, s, 'blue', 'redCity'), w, 'red')).toBeGreaterThan(1);
    expect(exhaustionOf(holding(w, s, 'red', 'blueCity'), w, 'blue')).toBe(0);
    expect(exhaustionOf({ ...later, wars: [] }, w, 'red')).toBe(0);
    // A new government starts afresh.
    expect(exhaustionOf(having(later, 'red', { since: later.tick }), w, 'red')).toBe(0);
    const lost = holding(w, s, 'blue', 'redField', 'redWood');
    expect(exhaustionOf(having(lost, 'red', { since: 0, lostThen: 1 }), w, 'red')).toBe(0);
  });

  it('come from great powers next door, but not across the map or from an enemy', () => {
    const { w, s } = begin({ politics: { neighbor: { push: 6, most: 4 } }, armies: { redCity: { foot: 2 } } });
    // Red stands next to the middle, which is blue's, and next to nobody else.
    expect(why(s, w, 'green').map(({ about }) => about)).toEqual([]);
    const strong = { ...s, units: s.units.map((unit) => ({ ...unit, side: 'blue' })) };
    expect(why(strong, w, 'green')).toEqual([{ id: 'neighbor', about: 'blue', ideology: 'democratic', by: 4 }]);
    expect(causesOf({ ...strong, wars: [pairOf('blue', 'green')] }, w, 'green').filter(({ id }) => id === 'neighbor')).toEqual([]);
  });
});

describe('a majority', () => {
  const split = (rule: Ideology, support: Support, politics: Partial<PoliticsRules> = {}) =>
    begin({ scenario: { ideologies: { red: rule, blue: 'democratic', green: 'neutral' }, support: { red: support } }, politics, armies: { blueCity: { foot: 4 } } });

  it('votes in a democracy, and changes the government after some days', () => {
    const { w, s } = split('democratic', lean(38, 5, 52, 5));
    expect(wayOf(s, w, 'red', 'communist')).toBe('referendum');
    const { state, events } = pass(w, s, 1);
    expect(events).toContainEqual({ type: 'crisis', side: 'red', to: 'communist', way: 'referendum' });
    expect(ruleOf(state, 'red')).toBe('democratic');
    const after = pass(w, state, 10);
    expect(after.events).toContainEqual({ type: 'regime', side: 'red', from: 'democratic', to: 'communist', way: 'referendum' });
    expect(after.state.politics.red!.support.communist).toBeCloseTo(62);
    expect(after.state.politics.red!.crisis).toBeNull();
  });

  it('thinks better of it when support falls again in time', () => {
    const { w, s } = split('democratic', lean(44, 1, 51, 4));
    const open = pass(w, s, 1).state;
    const calm = having(open, 'red', { support: lean(60, 5, 30, 5) });
    expect(types(pass(w, calm, 1).events)).toEqual(['crisisOver']);
  });

  it('means a coup against a government that nobody voted for, and disorder after it', () => {
    const { w, s } = split('fascist', lean(5, 20, 5, 70));
    const { state, events } = pass(w, s, 11);
    expect(events).toContainEqual({ type: 'regime', side: 'red', from: 'fascist', to: 'neutral', way: 'coup' });
    expect(workShare(state, w, 'red')).toBeCloseTo(0.8);
    expect(warProblem(state, w, 'red', 'blue')).toBe('disorder');
    expect(joinProblem(state, w, 'red', 'votes')).toBe('disorder');
    expect(warProblem(pass(w, state, 20).state, w, 'red', 'blue')).toBeNull();
  });

  it('means civil war when both camps are strong', () => {
    const { w, s } = split('fascist', lean(4, 40, 52, 4));
    expect(wayOf(s, w, 'red', 'communist')).toBe('civilWar');
    const held = give(w, pass(w, s, 1).state, 'red', { type: 'resist' });
    expect(held.politics.red!.war).toMatchObject({ to: 'communist', help: {} });
    expect(workShare(held, w, 'red')).toBe(0.5);
    const { state, events } = pass(w, held, 40);
    // 52 for the rebels, 40 for the government, and 5 for the army that stands with it
    expect(events).toContainEqual({ type: 'civilWar', side: 'red', to: 'communist', won: true });
    expect(ruleOf(state, 'red')).toBe('communist');
  });

  it('can be held down by a government with enough arms from its friends', () => {
    const { w, s } = split('fascist', lean(4, 40, 52, 4));
    const held = give(w, pass(w, s, 1).state, 'red', { type: 'resist' });
    const helped = give(w, held, 'blue', { type: 'arm', on: 'red', rebels: false });
    expect(helped.politics.red!.war!.help).toEqual({ blue: -1 });
    expect(() => give(w, helped, 'blue', { type: 'arm', on: 'red', rebels: false })).toThrow('arms');
    const { state, events } = pass(w, helped, 40);
    expect(events).toContainEqual({ type: 'civilWar', side: 'red', to: 'communist', won: false });
    expect(ruleOf(state, 'red')).toBe('fascist');
    expect(state.politics.red!.support.fascist).toBeGreaterThan(45);
  });

  it('cannot be held off by an elected government, or by one that nobody stands behind', () => {
    const voted = split('democratic', lean(40, 5, 52, 3));
    expect(() => give(voted.w, pass(voted.w, voted.s, 1).state, 'red', { type: 'resist' })).toThrow('hold on');
    const alone = split('fascist', lean(15, 10, 70, 5));
    expect(() => give(alone.w, pass(alone.w, alone.s, 1).state, 'red', { type: 'resist' })).toThrow('hold on');
  });

  it('need not be waited for by a government that wants to change itself', () => {
    const { w, s } = split('fascist', lean(46, 20, 5, 29));
    expect(reformProblem(s, w, 'red', 'neutral')).toBe('support');
    expect(reformProblem(s, w, 'red', 'fascist')).toBe('same');
    const { state, events } = applyOrder(s, w, 'red', { type: 'reform', to: 'democratic' });
    expect(events[0]).toEqual({ type: 'regime', side: 'red', from: 'fascist', to: 'democratic', way: 'coup' });
    expect(ruleOf(state, 'red')).toBe('democratic');
    // Only a majority wins a vote.
    expect(wayOf(having(s, 'red', { support: lean(51, 20, 5, 24) }), w, 'red', 'democratic')).toBe('referendum');
  });

  it('breaks out on its day where history says so', () => {
    const { w, s } = begin({ scenario: { upheavals: [{ side: 'green', on: '1941-01-03', to: 'fascist', until: '1941-02-02', mood: 10, below: 60 }] } });
    const { state, events } = pass(w, s, 3);
    expect(events).toContainEqual({ type: 'civilWar', side: 'green', to: 'fascist' });
    expect(types(pass(w, state, 29).events)).not.toContain('regime');
    expect(types(pass(w, state, 31).events)).toContain('civilWar');
    expect(state.politics.green!.support.fascist).toBeCloseTo(30);
    // Enough people behind the government, and nothing happens.
    expect(types(pass(w, having(s, 'green', { support: lean(10, 10, 10, 70) }), 3).events)).toEqual([]);
  });
});

describe('a new government', () => {
  it('leaves a faction of the opposite kind, and everybody takes back what is theirs', () => {
    const { w, s } = begin({
      scenario: { factions: { red: 'fists', green: 'fists' }, ideologies: { red: 'fascist', blue: 'democratic', green: 'fascist' }, support: { green: lean(70, 10, 10, 10) } },
      armies: { redWood: { foot: 2 }, blueWood: { foot: 1 } },
    });
    const guests: CampaignState = {
      ...s, units: s.units.map((unit) => (unit.side === 'red' ? { ...unit, province: 'blueWood' } : { ...unit, province: 'redWood' })),
      holders: { ...s.holders, blueWood: 'red', redWood: 'green' },
    };
    const { state, events } = pass(w, guests, 11);
    expect(events).toContainEqual({ type: 'left', side: 'green', faction: 'fists' });
    expect(state.factions).toEqual({ red: 'fists' });
    expect([state.holders.blueWood, state.holders.redWood]).toEqual(['green', 'red']);
    for (const unit of state.units) expect(state.holders[unit.province]).toBe(unit.side);
  });

  it('fights on if it is a great power, unless the country cannot go on', () => {
    const scenario = { wars: [['red', 'blue']] as const, factions: { red: 'fists', blue: 'votes' }, support: { red: lean(70, 10, 10, 10) } };
    const calm = begin({ scenario });
    const after = pass(calm.w, calm.s, 11).state;
    expect([ruleOf(after, 'red'), after.factions.red, areEnemies(after, 'red', 'blue')]).toEqual(['democratic', undefined, true]);
    const { w, s } = begin({ scenario, politics: { exhaustion: { ...testRules.politics.exhaustion, land: 100, most: 2 } } });
    const { state, events } = pass(w, holding(w, s, 'blue', 'redField', 'redWood'), 11);
    expect(events).toContainEqual({ type: 'peace', side: 'red', with: 'blue', terms: 'lines' });
    expect([areEnemies(state, 'red', 'blue'), state.owners.redField]).toEqual([false, 'blue']);
    // And it does not stand next to the winners the day after.
    expect(joinProblem(having(state, 'red', { unrest: 0 }), w, 'red', 'votes')).toBe('enemy');
    const later = { ...state, truces: {}, factions: { ...state.factions, red: 'votes' }, winner: 'blue' };
    expect([sharesVictory(later, w, 'red'), sharesVictory(later, w, 'blue')]).toEqual([false, true]);
  });

  it('takes a small country out of the war of its old friends', () => {
    const { w, s } = begin({ armies: { blueWood: { foot: 1 } }, scenario: {
      wars: [['red', 'blue'], ['green', 'blue']], factions: { red: 'fists', green: 'fists', blue: 'votes' },
      ideologies: { red: 'fascist', blue: 'democratic', green: 'fascist' }, support: { green: lean(70, 10, 10, 10) },
    } });
    const { state, events } = pass(w, holding(w, s, 'red', 'middle'), 11);
    expect(events).toContainEqual({ type: 'peace', side: 'green', with: 'blue', terms: 'before' });
    expect([areEnemies(state, 'green', 'blue'), areEnemies(state, 'red', 'blue')]).toEqual([false, true]);
  });

  it('gives up the plans, the promises and the factories of the old one', () => {
    const { w, s } = begin({
      rules: {
        focuses: { tree: {
          attack: { branch: 'political', at: [0, 0], days: 60, effects: [{ type: 'war', on: 'blue' }] },
          fists: { branch: 'political', at: [1, 0], days: 60, when: [{ type: 'rule', ideology: 'fascist' }], effects: [{ type: 'trust', side: 'blue', by: 1 }] },
          next: { branch: 'political', at: [1, 1], days: 60, needs: ['fists'], effects: [{ type: 'trust', side: 'blue', by: 1 }] },
        } },
        decisions: { tree: { plan: { from: '1941-01-01', days: 1, options: { go: { later: [{ after: 20, effects: [{ type: 'war', on: 'green' }] }, { after: 20, effects: [{ type: 'trust', side: 'green', by: 7 }] }] }, stay: {} } } } },
      },
      scenario: { focuses: { red: { tree: 'tree' } }, support: { red: lean(60, 20, 10, 10) } },
    });
    expect([focusStatus(s, w, 'red', 'fists'), focusStatus(s, w, 'red', 'next')]).toEqual(['open', 'locked']);
    const busy = { ...give(w, s, 'red', { type: 'focus', focus: 'attack' }), guarantees: ['red|green', 'blue|red'] };
    const { state } = pass(w, busy, 40);
    expect(ruleOf(state, 'red')).toBe('democratic');
    expect([state.focus.red!.current, state.wars, state.trust['green|red']]).toEqual([null, [], 7]);
    expect(state.guarantees).toEqual(['blue|red']);
    expect([focusStatus(state, w, 'red', 'fists'), focusStatus(state, w, 'red', 'next')]).toEqual(['barred', 'open']);
  });

  it('decides whom the country may join, whom it may attack, and how many men it calls up', () => {
    const { w, s } = begin({ scenario: { factions: { blue: 'votes' }, wars: [['blue', 'green']], men: { red: 10 } } });
    const voted = having(s, 'red', { rule: 'democratic' });
    expect([joinProblem(s, w, 'red', 'votes'), joinProblem(voted, w, 'red', 'votes')]).toEqual(['ideology', null]);
    expect([warProblem(s, w, 'red', 'blue'), warProblem(voted, w, 'red', 'blue')]).toEqual([null, 'democracy']);
    expect([menFor(s, w, 'red'), menFor(voted, w, 'red')]).toEqual([10, 5]);
  });

  it('counts as won over for a faction of its kind', () => {
    const { w, s } = begin({ scenario: { factions: { blue: 'votes' }, victory: { votes: ['redCity'] } } });
    expect(hasWon(s, w, 'blue')).toBe(false);
    expect(hasWon(having(s, 'red', { rule: 'democratic' }), w, 'blue')).toBe(true);
    expect(hasWon({ ...having(s, 'red', { rule: 'democratic' }), wars: [pairOf('red', 'blue')] }, w, 'blue')).toBe(false);
  });

  it('sends the advisers of the old ideas away, and ends their campaigns', () => {
    const { w, s } = begin({ scenario: { support: { red: lean(60, 20, 10, 10) } } });
    const busy = give(w, s, 'red', { type: 'appoint', adviser: 'demagogue' }, { type: 'appoint', adviser: 'press' }, { type: 'influence', on: 'green' });
    const { state } = pass(w, busy, 11);
    expect(state.politics.red!.advisers.map(({ id }) => id)).toEqual(['press']);
    expect(state.influence).toEqual([]);
  });
});

describe('abroad', () => {
  const armies = { redCity: { foot: 6 }, blueWood: { foot: 2 } };
  it('ideas travel as far as there is leverage', () => {
    const { w, s } = begin({ armies });
    // Six of eight units, and no border in common
    expect(leverageOf(s, w, 'red', 'green')).toBeCloseTo(0.375);
    expect(leverageOf({ ...s, trust: { 'green|red': 50 } }, w, 'red', 'green')).toBeCloseTo(0.375 * 1.25);
    const state = give(w, s, 'red', { type: 'influence', on: 'green' });
    expect(why(state, w, 'green')).toEqual([{ id: 'campaign', about: 'red', ideology: 'fascist', by: 1.5 }]);
    expect(workShare(state, w, 'red')).toBeCloseTo(0.95);
    expect(give(w, state, 'red', { type: 'influence', on: 'green', stop: true }).influence).toEqual([]);
  });

  it('a campaign needs a government of another kind that nobody is fighting, and the means for it', () => {
    const { w, s } = begin({ armies });
    expect(influenceProblem(s, w, 'red', 'red')).toBe('country');
    expect(influenceProblem({ ...s, wars: ['green|red'] }, w, 'red', 'green')).toBe('war');
    expect(influenceProblem(having(s, 'green', { rule: 'fascist' }), w, 'red', 'green')).toBe('same');
    const running = give(w, s, 'green', { type: 'influence', on: 'red' });
    expect(influenceProblem(running, w, 'green', 'red')).toBe('running');
    expect(influenceProblem(running, w, 'green', 'blue')).toBe('most');
    expect(pass(w, { ...running, wars: ['green|red'] }, 1).state.influence).toEqual([]);
  });

  it('a coup takes a long campaign, enough support, and good odds, and it always comes as the odds say', () => {
    const { w, s } = begin({ armies, scenario: { support: { green: lean(5, 46, 5, 44) } } });
    expect(overthrowProblem(s, w, 'red', 'green')).toBe('campaign');
    const ready = pass(w, give(w, s, 'red', { type: 'influence', on: 'green' }), 20).state;
    expect(coupReasons(ready, w, 'red', 'green').map(({ id }) => id)).toEqual(['support', 'leverage']);
    expect(overthrowProblem(ready, w, 'red', 'green')).toBeNull();
    const { state, events } = applyOrder(ready, w, 'red', { type: 'overthrow', on: 'green' });
    expect(events).toEqual([{ type: 'regime', side: 'green', from: 'neutral', to: 'fascist', way: 'coup', by: 'red' }]);
    expect(ruleOf(state, 'green')).toBe('fascist');
    expect([state.trust['blue|red'], state.trust['green|red']]).toEqual([-10, 25]);
    // The next one has to wait, there and everywhere else.
    expect(overthrowProblem({ ...ready, asked: state.asked }, w, 'red', 'green')).toBe('pause');
    // Blue stands behind green.
    const guarded = { ...ready, guarantees: ['blue|green'] };
    expect(coupReasons(guarded, w, 'red', 'green')).toContainEqual({ id: 'guards', weight: -10 });
    expect(overthrowProblem(guarded, w, 'red', 'green')).toBe('odds');
    expect(overthrowProblem(having(ready, 'green', { support: lean(30, 30, 5, 35) }), w, 'red', 'green')).toBe('support');
  });

  it('countries of the same kind come closer month by month, up to a point', () => {
    const { w, s } = begin({ scenario: { ideologies: { red: 'fascist', blue: 'communist', green: 'fascist' }, support: {} } });
    const { trust } = pass(w, s, 100).state;
    expect([trust['green|red'], trust['blue|red'], trust['blue|green']]).toEqual([3, -3, undefined]);
    expect(rivalOf(begin().s.politics.red!)).toBe('democratic');
  });
});
