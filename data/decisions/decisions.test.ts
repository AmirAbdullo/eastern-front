import { describe, expect, it } from 'vitest';
import { isBarred } from '../../src/core/campaign/focus';
import { ideologies } from '../../src/core/campaign/ideology';
import { historyOf } from '../../src/core/campaign/story';
import type { CampaignState, FocusCondition, FocusEffect, Ideology, World } from '../../src/core/campaign/types';
import { createCampaign } from '../../src/core/campaign/world';
import { conditionText, effectText } from '../../src/render/focusText';
import { campaignRules } from '../campaigns/campaignRules';
import { world1936 } from '../campaigns/worldWar';
import { focuses } from '../focuses';
import { politics } from '../ideology';
import text from '../textEnglish.json';
import { decisions, paths } from './index';

const world: World = { scenario: world1936, rules: campaignRules };
const start = createCampaign(world);
/** 1936, with another government in one country. */
const under = (side: string, rule: Ideology): CampaignState =>
  ({ ...start, politics: { ...start.politics, [side]: { ...start.politics[side]!, rule } } });

const flat = (effect: FocusEffect): FocusEffect[] => (effect.type === 'as' ? [effect, ...flat(effect.effect)] : [effect]);
const parts = (condition: FocusCondition): FocusCondition[] =>
  condition.type === 'not' ? parts(condition.of) : condition.type === 'any' ? condition.of.flatMap(parts) : [condition];

describe.each(Object.entries(decisions))('the decisions of "%s"', (name, defs) => {
  const list = Object.entries(defs);

  it('are about twenty, in the order in which they come', () => {
    expect(list.length).toBeGreaterThanOrEqual(20);
    const days = list.map(([, { from }]) => from);
    expect(days).toEqual(days.toSorted());
    for (const [id, { from, until = '9999', days: time, options }] of list) {
      expect(until > from, id).toBe(true);
      expect(time, id).toBeGreaterThanOrEqual(7);
      expect(Object.keys(options).length, id).toBeGreaterThanOrEqual(2);
    }
  });

  it('say in words what they are about, what happened, and what comes of them', () => {
    for (const [id, { options }] of list) {
      const key = `decision.${name}.${id}`;
      for (const one of [key, `${key}.text`, `${key}.fact`]) expect(text).toHaveProperty([one]);
      for (const [option, { later = [] }] of Object.entries(options)) {
        for (const one of [`${key}.${option}`, `${key}.${option}.text`, ...later.map((_, i) => `${key}.${option}.${i}`)]) expect(text).toHaveProperty([one]);
      }
    }
    const wanted = list.flatMap(([id, { options }]) => [3, ...Object.values(options).map(({ later = [] }) => 2 + later.length)].map((count) => [id, count] as const));
    const count = wanted.reduce((sum, [, more]) => sum + more, 0);
    expect(Object.keys(text).filter((key) => key.startsWith(`decision.${name}.`))).toHaveLength(count);
  });

  it('lead to something later wherever they leave history', () => {
    for (const [id, { options }] of list) {
      for (const [option, { later = [], effects = [] }] of Object.entries(options).slice(1)) {
        expect(later.length, `${id} ${option}`).toBeGreaterThan(0);
        expect(effects.length, `${id} ${option}`).toBeGreaterThan(0);
        for (const { after, effects: what } of later) {
          expect(after).toBeGreaterThan(0);
          expect(what.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('only name what there is, and have words for it', () => {
    const { sides, regions } = world1936;
    const effects = list.flatMap(([, { options }]) => Object.values(options).flatMap((option) => [...(option.effects ?? []), ...(option.later ?? []).flatMap((one) => one.effects)])).flatMap(flat);
    for (const effect of effects) {
      const named = [...('side' in effect ? [effect.side] : []), ...('on' in effect ? [effect.on] : []), ...('with' in effect ? [effect.with] : [])];
      for (const side of named) expect(sides).toContain(side);
      const places = [...('region' in effect && effect.region ? [effect.region] : []), ...('regions' in effect ? effect.regions : []), ...('cities' in effect ? effect.cities : [])];
      for (const place of places) expect(regions).toHaveProperty(place);
      if (effect.type === 'units') expect(campaignRules.battle.unitTypes).toHaveProperty(effect.unitType);
      if (effect.type === 'finish') expect(focuses[name]).toHaveProperty([effect.focus]);
      expect(effectText(effect)).not.toMatch(/undefined|NaN/);
    }
    const conditions = [
      ...list.flatMap(([, { when = [], options }]) => [...when, ...Object.values(options).flatMap((option) => [...(option.when ?? []), ...(option.later ?? []).flatMap((one) => one.when ?? [])])]),
      ...Object.values(focuses[name]!).flatMap(({ when = [], aiWhen = [] }) => [...when, ...aiWhen]),
    ];
    for (const condition of conditions) expect(conditionText(condition, name)).not.toMatch(/undefined|when\./);
    for (const condition of conditions.flatMap(parts)) {
      if (condition.type === 'chose') expect(decisions[condition.side ?? name]?.[condition.decision]?.options).toHaveProperty(condition.option);
      if (condition.type === 'holds') expect(regions).toHaveProperty(condition.region);
    }
  });

  it('leave every kind of government at least one thing that it can do', () => {
    const stuck: string[] = [];
    for (const rule of ideologies) {
      const state = under(name, rule);
      for (const [id, { when = [], options }] of list) {
        // What does not come up at all under a government needs no answer from it.
        if (isBarred(state, world, name, when)) continue;
        if (Object.values(options).every((option) => isBarred(state, world, name, option.when ?? []))) stuck.push(`${id}: ${rule}`);
      }
    }
    expect(stuck).toEqual([]);
  });

  it('leave the government of history what it did', () => {
    const state = under(name, politics.history[name]!);
    for (const [id, def] of list) {
      expect(isBarred(state, world, name, [...(def.when ?? []), ...(def.options[historyOf(def)]!.when ?? [])]), id).toBe(false);
    }
  });

  it('have at least two ways through them besides that of history', () => {
    const { history, ...others } = paths[name]!;
    expect(history!.choices).toEqual({});
    expect(Object.keys(others).length).toBeGreaterThanOrEqual(2);
    for (const { choices, weight } of Object.values(others)) {
      expect(weight).toBeGreaterThan(0);
      for (const [id, option] of Object.entries(choices)) expect(defs[id]?.options).toHaveProperty(option);
    }
  });
});
