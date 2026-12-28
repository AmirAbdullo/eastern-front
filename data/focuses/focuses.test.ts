import { describe, expect, it } from 'vitest';
import { campaignRules } from '../campaigns/campaignRules';
import text from '../textEnglish.json';
import { world1936 } from '../campaigns/worldWar';
import { focusStatus, isBarred, nextFocus } from '../../src/core/campaign/focus';
import { ideologies } from '../../src/core/campaign/ideology';
import type { CampaignState, FocusCondition, FocusEffect, Ideology, World } from '../../src/core/campaign/types';
import { createCampaign } from '../../src/core/campaign/world';
import { decisions } from '../decisions';
import { politics } from '../ideology';
import { doneBy, focuses, history } from './index';

const { industry, battle } = campaignRules;
const world: World = { scenario: world1936, rules: campaignRules };
const start = createCampaign(world);
/** 1936, with another government in one country. */
const under = (side: string, rule: Ideology): CampaignState =>
  ({ ...start, politics: { ...start.politics, [side]: { ...start.politics[side]!, rule } } });
/** A country with that tree. */
const ownerOf = (name: string): string => (name === 'minor' ? 'romania' : name);
/** What a new government wants nothing to do with, when it was a plan of the old one. */
const PLANS: ReadonlySet<FocusEffect['type']> = new Set(['war', 'annex', 'take', 'invite', 'join', 'enterWars']);

describe.each(Object.entries(focuses))('the focus tree "%s"', (name, tree) => {
  const defs = Object.entries(tree);

  it('has names, and a place of its own for each', () => {
    for (const [id, { lane }] of defs) {
      expect(text).toHaveProperty([`focus.${id}`]);
      if (lane) expect(text).toHaveProperty([`focusLane.${lane}`]);
    }
    expect(new Set(defs.map(([, { at }]) => at.join())).size).toBe(defs.length);
    if (name !== 'minor') expect(defs.length).toBeGreaterThanOrEqual(15);
  });

  it('leads from the top down, and only to what is there', () => {
    for (const [id, { at, needs = [], excludes = [] }] of defs) {
      for (const need of needs) expect(tree[need]?.at[1], `${id} needs ${need}`).toBeLessThan(at[1]);
      for (const other of excludes) expect(tree[other]?.excludes, `${id} and ${other}`).toContain(id);
    }
  });

  it('has effects the rules know', () => {
    for (const [id, { effects, days }] of defs) {
      expect(effects.length, id).toBeGreaterThan(0);
      expect(days % 7, id).toBe(0);
      for (const effect of effects) {
        if (effect.type === 'equipment') for (const kind in effect.amounts) expect(industry.equipment).toHaveProperty(kind);
        if (effect.type === 'send') for (const kind in effect.equipment) expect(industry.equipment).toHaveProperty(kind);
        if (effect.type === 'resources') for (const kind in effect.amounts) expect(industry.resources).toContain(kind);
        if (effect.type === 'units') expect(battle.unitTypes).toHaveProperty(effect.unitType);
        if (effect.type === 'boost') {
          expect(text).toHaveProperty([`boost.${effect.stat}`]);
          for (const type of effect.units ?? []) expect(battle.unitTypes).toHaveProperty(type);
        }
        const sides = effect.type === 'war' ? [effect.on] : effect.type === 'annex' || effect.type === 'invite' || effect.type === 'guarantee' ? [effect.side]
          : effect.type === 'enterWars' ? [effect.with] : effect.type === 'send' ? effect.to : [];
        for (const side of sides) expect(text).toHaveProperty([`side.${side}`]);
        if (effect.type === 'join' || effect.type === 'invite') expect(text).toHaveProperty([`faction.${effect.faction}`]);
        // What counts for good only counts for the country whose focus it is.
        if (effect.type === 'as') expect(effect.effect.type, id).not.toBe('drift');
        // Opinion moves by small steps.
        if (effect.type === 'sway') expect(Math.abs(effect.by), id).toBeLessThanOrEqual(10);
        if (effect.type === 'drift') expect(Math.abs(effect.by), id).toBeLessThanOrEqual(politics.mostDrift);
      }
    }
  });

  it('keeps wars, land and alliances for the governments that would want them', () => {
    const side = ownerOf(name);
    const free = defs.filter(([, { effects, when = [] }]) =>
      effects.some(({ type }) => PLANS.has(type)) && !ideologies.some((rule) => isBarred(under(side, rule), world, side, when)));
    expect(free.map(([id]) => id)).toEqual([]);
  });

  it('is not closed to the government of history where history went', () => {
    if (name === 'minor') return;
    const past = under(name, politics.history[name] ?? 'neutral');
    for (const id of history(name, '1947-01-01', '1937-07-07')) expect(isBarred(past, world, name, tree[id]!.when ?? []), id).toBe(false);
  });

  it('leaves something to do for every kind of government', () => {
    const side = ownerOf(name);
    for (const rule of ideologies) {
      const open = defs.filter(([, { when = [] }]) => !isBarred(under(side, rule), world, side, when));
      expect(open.length, rule).toBeGreaterThanOrEqual(name === 'minor' ? 9 : 12);
    }
  });
});

describe('a country with several ways', () => {
  const { germany, ussr } = focuses;
  const ways = Object.groupBy(Object.entries(germany!), ([, { lane }]) => lane!);

  const soviet = Object.groupBy(Object.entries(ussr!), ([, { lane }]) => lane!);

  it('has about sixty focuses in Germany and in the Soviet Union', () => {
    for (const tree of [germany!, ussr!]) expect(Object.keys(tree).length).toBeGreaterThanOrEqual(60);
    for (const way of ['ger.history', 'ger.western', 'ger.eastern']) expect(ways[way]!.length).toBeGreaterThanOrEqual(12);
    for (const way of ['sov.history', 'sov.early', 'sov.western']) expect(soviet[way]!.length).toBeGreaterThanOrEqual(10);
  });

  it('opens the Soviet ways with what was decided, and keeps both out of history', () => {
    const past = history('ussr', '1947-01-01', '1941-06-22');
    for (const way of ['sov.early', 'sov.western']) {
      for (const [id, { when = [] }] of soviet[way]!) {
        expect(when.some((one) => one.type === 'any' && one.of.every(({ type }) => type === 'chose')), id).toBe(true);
        expect(past, id).not.toContain(id);
      }
    }
    // The spine of the real war: the works move, and the army attacks in winter.
    expect(past).toEqual(expect.arrayContaining(['sov.council', 'sov.eastward', 'sov.easternSteel', 'sov.moscowWinter', 'sov.volgaWinter', 'sov.thirdWinter']));
  });

  it('opens each way with the decision about it', () => {
    for (const [way, option] of [['ger.western', 'west'], ['ger.eastern', 'east']] as const) {
      const bound = ways[way]!.filter(([, { when = [], aiWhen = [] }]) => [...when, ...aiWhen].some((one) => one.type === 'chose' && one.decision === 'strategy' && one.option === option));
      expect(bound.length).toBe(ways[way]!.length);
    }
  });

  it('asks only for decisions and options that there are', () => {
    const asked = (condition: FocusCondition): Extract<FocusCondition, { type: 'chose' }>[] =>
      condition.type === 'chose' ? [condition] : condition.type === 'not' ? asked(condition.of) : condition.type === 'any' ? condition.of.flatMap(asked) : [];
    for (const [name, tree] of Object.entries(focuses)) {
      for (const [id, { when = [], aiWhen = [] }] of Object.entries(tree)) {
        for (const { side = name, decision, option } of [...when, ...aiWhen].flatMap(asked)) {
          expect(decisions[side]?.[decision]?.options, `${id}: ${decision}`).toHaveProperty(option);
        }
      }
    }
  });
});

describe('a change of government', () => {
  it('changes in every country that can be played what is open to it', () => {
    for (const side of Object.keys(world1936.focuses!)) {
      const tree = focuses[world1936.focuses![side]!.tree]!;
      const barred = (rule: Ideology) => Object.keys(tree).filter((id) => isBarred(under(side, rule), world, side, tree[id]!.when ?? []));
      const sets = ideologies.map((rule) => barred(rule).join());
      expect(new Set(sets).size, side).toBe(ideologies.length);
      // It also opens something that was closed under the government of history.
      const real = politics.history[side] ?? 'neutral';
      for (const other of ideologies) if (other !== real) expect(barred(real).some((id) => !barred(other).includes(id)), `${side}: ${other}`).toBe(true);
    }
  });

  it('can begin at home in every country', () => {
    for (const [name, tree] of Object.entries(focuses)) {
      const own = politics.history[ownerOf(name)] ?? 'neutral';
      const pushes = Object.values(tree).filter(({ effects }) => effects.some((effect) => (effect.type === 'sway' || effect.type === 'drift') && effect.by > 0 && effect.ideology !== own));
      if (['germany', 'ussr', 'minor'].includes(name)) expect(pushes.length, name).toBeGreaterThanOrEqual(4);
      expect(pushes.length, name).toBeGreaterThan(0);
    }
  });
});

describe('the tree of the small countries', () => {
  const HOME = { democratic: 'any.coalition', neutral: 'any.decrees', fascist: 'any.oneParty', communist: 'any.stateLand' } as const;
  const usual = ['any.unity', 'any.industry', 'any.army', 'any.arms', 'any.guns', 'any.reserves', 'any.expansion', 'any.defense'];

  const having = (rule: Ideology, rival: number): CampaignState => {
    const other = rule === 'neutral' ? 'democratic' : 'neutral';
    const support = { democratic: 5, fascist: 5, communist: 5, neutral: 5, [other]: rival, [rule]: 90 - rival };
    const state = under('romania', rule);
    return {
      ...state, focus: { ...state.focus, romania: { done: usual, current: null, days: 0 } },
      politics: { ...state.politics, romania: { ...state.politics.romania!, support } },
    };
  };

  it('has one way for each kind of government to secure its place, and only that one is open to it', () => {
    for (const rule of ideologies) {
      const state = having(rule, 20);
      for (const other of ideologies) expect(focusStatus(state, world, 'romania', HOME[other]), `${rule} ${other}`).toBe(other === rule ? 'open' : 'barred');
    }
  });

  it('has the computer take it when others have a following, but not in a country that is split', () => {
    for (const rule of ideologies) {
      expect(nextFocus(having(rule, 20), world, 'romania'), rule).toBeNull();
      expect(nextFocus(having(rule, 30), world, 'romania'), rule).toBe(HOME[rule]);
      // Too late for that.
      expect(nextFocus(having(rule, 40), world, 'romania'), rule).toBeNull();
    }
  });

  it('gives them the same history as ever', () => {
    expect(history('minor', '1936-01-01')).toEqual([]);
    expect(history('minor', '1939-09-01')).toEqual(usual);
    expect(history('minor', '1947-01-01', '1939-09-01')).toEqual(usual);
  });
});

describe('what is done by a date', () => {
  it('leaves out what belongs to another way', () => {
    const all = history('germany', '1947-01-01', '1939-09-01');
    expect(all.filter((id) => ['ger.western', 'ger.eastern'].includes(focuses.germany![id]!.lane!))).toEqual([]);
    expect(history('ussr', '1947-01-01', '1941-06-22')).not.toContain('sov.london');
    expect(doneBy('germany', '1941-06-22', 'ger.guns')).not.toContain('ger.navalStaff');
    expect(doneBy('germany', '1941-06-22', 'ger.guns')).not.toContain('ger.guns');
    expect(doneBy('germany', '1941-06-22', 'ger.guns')).not.toContain('ger.jets');
    expect(doneBy('germany', '1941-06-22', 'ger.guns')).toContain('ger.east');
  });

  it('follows the dates in the tree', () => {
    expect(history('germany', '1936-01-01')).toEqual([]);
    const peace = history('germany', '1939-09-01');
    expect(peace).toEqual(expect.arrayContaining(['ger.austria', 'ger.sudeten', 'ger.moscow']));
    expect(peace).not.toContain('ger.west');
    expect(history('germany', '1941-06-22', '1939-09-01')).toEqual(expect.arrayContaining(['ger.west', 'ger.balkans', 'ger.east']));
  });

  it('leaves out the roads not taken, and what has to wait for a war', () => {
    expect(history('germany', '1947-01-01', '1939-09-01')).not.toContain('ger.ships');
    expect(history('germany', '1947-01-01')).not.toContain('ger.fullEconomy');
    expect(history('germany', '1947-01-01', '1939-09-01')).toContain('ger.fullEconomy');
  });
});
