import { describe, expect, it } from 'vitest';
import { campaignRules } from '../campaigns/campaignRules';
import text from '../textEnglish.json';
import { focuses } from './index';

const { industry, battle } = campaignRules;

describe.each(Object.entries(focuses))('the focus tree "%s"', (name, tree) => {
  const defs = Object.entries(tree);

  it('has names, and a place of its own for each', () => {
    for (const [id] of defs) expect(text).toHaveProperty([`focus.${id}`]);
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
