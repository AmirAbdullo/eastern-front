import { describe, expect, it } from 'vitest';
import { campaignRules } from '../campaigns/campaignRules';
import text from '../textEnglish.json';
import type { FocusCondition } from '../../src/core/campaign/types';
import { decisions } from '../decisions';
import { doneBy, focuses, history } from './index';

const { industry, battle } = campaignRules;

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
      }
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
