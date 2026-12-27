import { describe, expect, it } from 'vitest';
import { ruleset } from '../../data/ruleset';
import { tacticalWeights } from '../../data/tacticalAi';
import { applyAction } from '../core/actions';
import { createBattle, terrainAt, unitById } from '../core/battle';
import { hexDistance, toOffset } from '../core/hex';
import type { BattleAction, BattleScenario, BattleState, Unit } from '../core/types';
import { planNextStep } from './tactical';

type Placement = readonly [side: string, type: string, col: number, row: number, hp?: number];

/** "me" is the side to move. */
function battle(
  map: string[],
  placements: readonly Placement[],
  objectives: BattleScenario['objectives'] = [],
  seed = 1,
): BattleState {
  const state = createBattle(
    {
      id: 'test',
      sides: ['me', 'foe'],
      legend: { '.': 'plains', f: 'forest', h: 'hills', c: 'city', '~': 'river' },
      map,
      objectives,
      units: placements.map(([side, type, col, row]) => ({ side, type, at: [col, row] })),
    },
    ruleset,
    seed,
  );
  return { ...state, units: state.units.map((u, i) => ({ ...u, hp: placements[i]![4] ?? u.hp })) };
}

/** Plays the whole turn of the side to move. */
function playTurn(start: BattleState): { state: BattleState; actions: BattleAction[] } {
  let state = start;
  const actions: BattleAction[] = [];
  while (!state.victory && state.activeSide === start.activeSide) {
    for (const action of planNextStep(state, ruleset, tacticalWeights)) {
      state = applyAction(state, ruleset, action).state;
      actions.push(action);
    }
  }
  return { state, actions };
}

const unit = (state: BattleState, id: string): Unit => unitById(state, id)!;
const open = (rows: number, cols: number) => Array.from({ length: rows }, () => '.'.repeat(cols));
/** Behavior has to hold for any whim, not for one lucky seed. */
const seeds = Array.from({ length: 12 }, (_, i) => i * 101 + 1);

describe('tactical AI', () => {
  it('attacks the weakened enemy, not the fresh one next to it', () => {
    for (const seed of seeds) {
      const state = battle(open(3, 6), [
        ['me', 'infantry', 2, 1], ['foe', 'infantry', 3, 1], ['foe', 'infantry', 2, 0, 3], ['foe', 'tank', 5, 2],
      ], [], seed);
      const { actions } = playTurn(state);
      expect(actions.find((a) => a.type === 'attack')).toMatchObject({ targetId: 'foe-infantry-2' });
    }
  });

  it('lets the guns fire before the infantry goes in', () => {
    for (const seed of seeds) {
      const state = battle(open(3, 8), [
        ['me', 'infantry', 2, 1], ['me', 'artillery', 1, 1], ['foe', 'infantry', 3, 1],
      ], [], seed);
      const attacks = playTurn(state).actions.filter((a) => a.type === 'attack');
      expect(attacks[0]).toMatchObject({ unitId: 'me-artillery-1' });
    }
  });

  it('stays in the city it has to hold when tanks come near', () => {
    for (const seed of seeds) {
      const state = battle(['.........', '..c......', '.........'], [
        ['me', 'infantry', 2, 1], ['me', 'infantry', 0, 0], ['foe', 'tank', 7, 1], ['foe', 'tank', 7, 2],
        ['foe', 'infantry', 8, 1],
      ], [{ at: [2, 1], owner: 'me' }, { at: [8, 1], owner: 'foe' }], seed);
      const after = playTurn(state).state;
      const { col, row } = toOffset(unit(after, 'me-infantry-1').hex);
      expect([col, row]).toEqual([2, 1]);
    }
  });

  it('does not end its turn in the open in front of a stronger enemy', () => {
    for (const seed of seeds) {
      const state = battle(['..............', '...f..........', '..............'], [
        ['me', 'infantry', 1, 1], ['foe', 'tank', 10, 1], ['foe', 'tank', 10, 2], ['foe', 'tank', 10, 0],
      ], [{ at: [13, 1], owner: 'foe' }], seed);
      const after = playTurn(state).state;
      const me = unit(after, 'me-infantry-1');
      const inOpen = terrainAt(after, me.hex) === 'plains';
      // Tanks move 6 and attack the next hex.
      const inReach = after.units.some((u) => u.side === 'foe' && hexDistance(u.hex, me.hex) <= 7);
      expect(inOpen && inReach).toBe(false);
    }
  });

  it('keeps infantry between its guns and the enemy', () => {
    for (const seed of seeds) {
      const state = battle(open(7, 14), [
        ['me', 'artillery', 3, 3], ['me', 'infantry', 2, 2], ['me', 'infantry', 2, 4],
        ['foe', 'tank', 11, 3], ['foe', 'infantry', 11, 2], ['foe', 'infantry', 11, 4],
      ], [{ at: [0, 3], owner: 'me' }, { at: [13, 3], owner: 'foe' }], seed);
      const after = playTurn(state).state;
      const toEnemy = (u: Unit) =>
        Math.min(...after.units.filter((o) => o.side === 'foe').map((o) => hexDistance(o.hex, u.hex)));
      const gun = toEnemy(unit(after, 'me-artillery-1'));
      const front = Math.min(...['me-infantry-1', 'me-infantry-2'].map((id) => toEnemy(unit(after, id))));
      expect(front).toBeLessThan(gun);
    }
  });

  it('never parks a gun next to an enemy when it can fire from farther away', () => {
    for (const seed of seeds) {
      const state = battle(open(5, 9), [
        ['me', 'artillery', 2, 2], ['me', 'infantry', 3, 2], ['foe', 'infantry', 6, 2],
      ], [], seed);
      const { state: after, actions } = playTurn(state);
      expect(actions).toContainEqual({
        type: 'attack', unitId: 'me-artillery-1', targetId: 'foe-infantry-1',
      });
      const foe = after.units.find((u) => u.side === 'foe');
      if (foe) expect(hexDistance(foe.hex, unit(after, 'me-artillery-1').hex)).toBeGreaterThan(1);
    }
  });

  it('takes a flag back when it would lose otherwise', () => {
    for (const seed of seeds) {
      const state = battle(open(3, 10), [
        ['me', 'infantry', 1, 1], ['foe', 'infantry', 2, 1, 2], ['foe', 'tank', 9, 1],
      ], [{ at: [1, 2], owner: 'foe' }, { at: [9, 1], owner: 'foe' }], seed);
      expect(playTurn(state).state.objectives[0]?.owner).toBe('me');
    }
  });

  it('gives the same answer for the same state, and leaves the state alone', () => {
    const state = battle(open(5, 9), [
      ['me', 'tank', 1, 1], ['me', 'infantry', 1, 3], ['foe', 'infantry', 6, 2],
    ], [{ at: [8, 2], owner: 'foe' }]);
    const copy = JSON.parse(JSON.stringify(state)) as BattleState;
    const plan = planNextStep(state, ruleset, tacticalWeights);
    expect(state).toEqual(copy);
    expect(planNextStep(copy, ruleset, tacticalWeights)).toEqual(plan);
  });
});

describe('strikes from the air', () => {
  const withWings = (state: BattleState, hp = 10): BattleState => ({
    ...state, wings: [{ id: 'me-air-1', side: 'me', type: 'air', number: 1, hp, struck: false, calls: 9 }],
  });

  it('are flown once every turn, at whatever hurts the enemy most', () => {
    const state = withWings(battle(open(7, 14), [
      ['me', 'infantry', 1, 3], ['foe', 'infantry', 12, 2], ['foe', 'artillery', 12, 4],
    ]));
    const strikes = playTurn(state).actions.filter(({ type }) => type === 'strike');
    expect(strikes).toEqual([{ type: 'strike', wingId: 'me-air-1', targetId: 'foe-artillery-1' }]);
  });

  it('stay away from the guns of a city when the wing would not come back', () => {
    const map = open(7, 14).with(3, '............c.');
    const state = withWings(battle(map, [['me', 'infantry', 1, 3], ['foe', 'infantry', 12, 3]]), 2);
    expect(playTurn(state).actions.some(({ type }) => type === 'strike')).toBe(false);
  });
});
