import { describe, expect, it } from 'vitest';
import { ruleset } from '../../data/ruleset';
import { applyAction } from './actions';
import { armyHp, breakingPoint, createBattle } from './battle';
import type { BattleAction, BattleScenario, BattleState } from './types';

const scenario: BattleScenario = {
  id: 'test',
  sides: ['red', 'blue'],
  legend: { '.': 'plains' },
  map: ['......', '......', '......'],
  objectives: [],
  units: [
    { side: 'red', type: 'tank', at: [1, 1] },
    { side: 'red', type: 'infantry', at: [0, 0], hp: 6, number: 14, id: 'veterans' },
    { side: 'blue', type: 'infantry', at: [2, 1] },
    { side: 'blue', type: 'infantry', at: [5, 2] },
  ],
  limits: { lastTurn: 2, holder: 'blue', giveWay: 0.25 },
};
const run = (state: BattleState, ...actions: BattleAction[]) =>
  actions.reduce((now, action) => applyAction(now, ruleset, action).state, state);
const end: BattleAction = { type: 'endTurn' };

describe('battles with limits', () => {
  it('take units as they are', () => {
    const state = createBattle(scenario, ruleset);
    expect(state.units[1]).toMatchObject({ id: 'veterans', number: 14, hp: 6 });
    expect(armyHp(state.units, 'red')).toBe(16);
    expect([breakingPoint(state, 'red'), breakingPoint(state, 'blue')]).toEqual([12, 15]);
  });

  it('refuse impossible HP, double ids and limits without a holder', () => {
    const [first, ...rest] = scenario.units;
    const make = (change: Partial<BattleScenario>) => () => createBattle({ ...scenario, ...change }, ruleset);
    expect(make({ units: [{ ...first!, hp: 11 }, ...rest] })).toThrow(/HP/);
    expect(make({ units: [{ ...first!, id: 'veterans' }, ...rest] })).toThrow(/same id/);
    expect(make({ limits: { ...scenario.limits!, holder: 'green' } })).toThrow(/holder/);
  });

  it('end when an army has lost too much', () => {
    const start = createBattle(scenario, ruleset);
    const weak = { ...start, units: start.units.map((u) => (u.id === 'blue-infantry-2' ? { ...u, hp: 7 } : u)) };
    const attack: BattleAction = { type: 'attack', unitId: 'red-tank-1', targetId: 'blue-infantry-1' };
    const after = run(weak, attack);
    expect(armyHp(after.units, 'blue')).toBeLessThanOrEqual(15);
    expect(after.victory).toEqual({ side: 'red', by: 'rout' });
    // Without limits the same attack ends nothing.
    expect(run({ ...weak, limits: null }, attack).victory).toBeNull();
  });

  it('end in favor of the holder when time is up', () => {
    const start = createBattle(scenario, ruleset);
    expect(run(start, end, end, end).victory).toBeNull();
    expect(run(start, end, end, end, end).victory).toEqual({ side: 'blue', by: 'time' });
    expect(run({ ...start, limits: null }, end, end, end, end).victory).toBeNull();
  });
});
