import { describe, expect, it } from 'vitest';
import {
  buildSite, factoriesOf, missingOf, outputOf, resourcesOf, splitFactories, supplyOf, trimLines, wearOf,
} from './industry';
import { give, pass, testRules, testWorld } from './testWorld';
import type { CampaignRules, CampaignScenario, CampaignState, IndustryRules, World } from './types';
import { armyIn, createCampaign } from './world';

function begin(
  armies: CampaignScenario['armies'],
  industry: Partial<IndustryRules> = {},
  scenario: Partial<CampaignScenario> = {},
  rules: Partial<CampaignRules> = {},
): { w: World; s: CampaignState } {
  const w = testWorld(armies, { ...rules, industry: { ...testRules.industry, ...industry } }, scenario);
  return { w, s: createCampaign(w) };
}

const withPool = (s: CampaignState, side: string, pool: Record<string, number>): CampaignState =>
  ({ ...s, industry: { ...s.industry, [side]: { ...s.industry[side]!, pool } } });

describe('factories', () => {
  it('start on the usual lines, with some equipment in store', () => {
    const { w, s } = begin({});
    expect(factoriesOf(s, w, 'red')).toBe(30);
    expect(s.industry.red!.lines).toEqual({
      arms: { factories: 15, efficiency: 1 }, engines: { factories: 15, efficiency: 1 }, building: { factories: 0, efficiency: 1 },
    });
    expect(s.industry.red!.pool).toEqual({ arms: 15, engines: 8 });
  });

  it('fill the store every day', () => {
    const { w, s } = begin({});
    const { pool } = pass(w, s, 10).state.industry.red!;
    expect(pool.arms).toBeCloseTo(15 + 5);
    expect(pool.engines).toBeCloseTo(8 + 2.5);
  });

  it('do half as much for a side they do not belong to', () => {
    const { w, s } = begin({});
    expect(factoriesOf({ ...s, owners: { ...s.owners, middle: 'red' } }, w, 'red')).toBe(33);
    expect(factoriesOf({ ...s, owners: { ...s.owners, blueCity: 'red' } }, w, 'blue')).toBe(6);
  });

  it('leave the biggest line first when their region is lost', () => {
    const { w, s } = begin({});
    expect(factoriesOf(s, w, 'blue')).toBe(66);
    const { lines } = trimLines({ ...s, owners: { ...s.owners, middle: 'red' } }, w, 'blue');
    expect([lines.arms!.factories, lines.engines!.factories]).toEqual([30, 30]);
  });

  it('are shared out in whole numbers', () => {
    expect(splitFactories(10, { a: 1, b: 1, c: 1 })).toEqual({ a: 4, b: 3, c: 3 });
    expect(splitFactories(0, { a: 1 })).toEqual({ a: 0 });
  });
});

describe('production lines', () => {
  it('have to learn when factories join them', () => {
    const { w, s } = begin({});
    const changed = give(w, s, 'red', { type: 'lines', factories: { arms: 30, engines: 0 } });
    expect(changed.industry.red!.lines.arms).toEqual({ factories: 30, efficiency: 0.75 });
    expect(outputOf(changed, w, 'red', 'arms')).toBe(22.5);
    expect(pass(w, changed, 5).state.industry.red!.lines.arms!.efficiency).toBe(1);
  });

  it('cannot have more factories than there are', () => {
    const { w, s } = begin({});
    expect(() => give(w, s, 'red', { type: 'lines', factories: { arms: 16 } })).toThrow(/enough/);
    expect(() => give(w, s, 'red', { type: 'lines', factories: { arms: -1 } })).toThrow(/line/);
    expect(() => give(w, s, 'red', { type: 'lines', factories: { cheese: 1 } })).toThrow(/line/);
  });

  it('slow down without resources, but never stop', () => {
    const { w, s } = begin({}, {}, { imports: { red: { fuel: 0 } } });
    const poor = { ...w, scenario: { ...w.scenario, regions: { ...w.scenario.regions, redCity: { ...w.scenario.regions.redCity!, resources: { iron: 100, fuel: 6 } } } } };
    expect(resourcesOf(s, poor, 'red').fuel).toEqual({ own: 6, need: 15, got: 6 });
    expect(supplyOf(s, poor, 'red', 'engines')).toEqual({ share: 0.4, short: 'fuel' });
    expect(supplyOf(s, poor, 'red', 'arms')).toEqual({ share: 1, short: null });
    const none = { ...poor, scenario: { ...poor.scenario, regions: { ...poor.scenario.regions, redCity: { ...poor.scenario.regions.redCity!, resources: { iron: 100 } } } } };
    expect(supplyOf({ ...s }, none, 'red', 'engines').share).toBe(0.25);
  });

  it('get what friends have left over', () => {
    const { w, s } = begin({}, {}, { sides: ['red', 'blue', 'pink'], factions: { red: 'one', pink: 'one' }, imports: { red: { fuel: 5 } } });
    const regions = { ...w.scenario.regions, redCity: { ...w.scenario.regions.redCity!, resources: { iron: 100 } } };
    const poor = { ...w, scenario: { ...w.scenario, regions, imports: { pink: { fuel: 10 } } } };
    expect(resourcesOf(s, poor, 'red').fuel).toEqual({ own: 0, need: 15, got: 10 });
  });
});

describe('equipment', () => {
  it('goes into repairs, and units stay hurt without it', () => {
    const { w, s } = begin({ redCity: { foot: 1 } });
    const hurt = { ...s, units: s.units.map((unit) => ({ ...unit, hp: 5 })) };
    expect(missingOf(hurt, w, 'red')).toEqual({ arms: 1.5 });
    const after = pass(w, hurt, 2).state;
    expect(armyIn(after, 'redCity')[0]!.hp).toBeCloseTo(6);
    expect(after.industry.red!.pool.arms).toBeCloseTo(15 + 1 - 0.3);
    const idle = give(w, withPool(hurt, 'red', { arms: 0, engines: 0 }), 'red', { type: 'lines', factories: { arms: 0 } });
    expect(armyIn(pass(w, idle, 2).state, 'redCity')[0]!.hp).toBe(5);
  });

  it('wears out, and units melt away when nothing replaces it', () => {
    const { w, s } = begin({ redCity: { foot: 10 } }, { wear: 0.5 }, {}, { restHp: 0 });
    expect(wearOf(s, w, 'red')).toEqual({ arms: 15 });
    expect(pass(w, s, 10).state.industry.red!.pool.arms).toBeCloseTo(15);
    const idle = give(w, withPool(s, 'red', { arms: 0, engines: 0 }), 'red', { type: 'lines', factories: { arms: 0 } });
    expect(armyIn(pass(w, idle, 6).state, 'redCity')[0]!.hp).toBeCloseTo(9);
    // It stops at a shadow of an army.
    expect(armyIn(pass(w, idle, 60).state, 'redCity')[0]!.hp).toBeGreaterThan(3.8);
  });

  it('comes as aid from a date on, and is told once', () => {
    const { w, s } = begin({}, {}, { aid: [{ side: 'blue', from: '1941-01-05', equipment: { arms: 30 } }] });
    const { state, events } = pass(w, s, 10);
    expect(events).toEqual([{ type: 'aid', side: 'blue' }]);
    expect(state.industry.blue!.pool.arms).toBeCloseTo(33 + 11 + 7);
  });
});

describe('building', () => {
  it('makes new factories where there is room, away from the enemy', () => {
    const { w, s } = begin({}, { buildCost: 5 });
    const busy = give(w, s, 'red', { type: 'lines', factories: { arms: 0, building: 15 } });
    const { state, events } = pass(w, busy, 15);
    expect(events).toContainEqual({ type: 'built', side: 'red', region: 'redCity' });
    expect(state.factories.redCity).toBe(31);
    expect(factoriesOf(state, w, 'red')).toBe(31);
    expect(buildSite(s, w, 'blue')).toBe('blueCity');
    expect(buildSite({ ...s, owners: { ...s.owners, redCity: 'blue' } }, w, 'red')).toBeNull();
  });
});

describe('the staff', () => {
  it('can be told what to look after', () => {
    const { w, s } = begin({});
    expect(s.industry.red!.staff).toEqual({ lines: true, training: true, focuses: false });
    expect(give(w, s, 'red', { type: 'staff', training: false }).industry.red!.staff).toEqual({ lines: true, training: false, focuses: false });
  });
});
