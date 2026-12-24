import { describe, expect, it } from 'vitest';
import { applyAction, IllegalActionError } from './actions';
import { createBattle, unitById } from './battle';
import { canAct, damage, forecast, targetsOf } from './combat';
import { fromOffset, toOffset } from './hex';
import { nextRandom } from './random';
import type { BattleScenario, BattleState, Ruleset, Unit } from './types';

// Made-up rules with round numbers and no luck: a hit does 4 x attack / defense.
const rules: Ruleset = {
  terrain: {
    open: { moveCost: { any: 1 }, cover: {}, assault: {} },
    fort: { moveCost: { any: 1 }, cover: { any: 1 }, assault: {} },
    bog: { moveCost: { any: 1 }, cover: {}, assault: { any: -0.5 } },
    wall: { moveCost: {}, cover: {}, assault: {} },
  },
  unitTypes: {
    soldier: { moveClass: 'any', cost: 1, movement: 3, hp: 10, attack: 2, defense: 2, range: [1, 1] },
    brute: { moveClass: 'any', cost: 1, movement: 3, hp: 10, attack: 3, defense: 2, range: [1, 1] },
    gun: { moveClass: 'any', cost: 1, movement: 3, hp: 10, attack: 1, defense: 1, range: [2, 3] },
  },
  combat: { baseDamage: 4, luck: 0, weakest: 0.5, breakAt: 0.5, trappedLoss: 2 },
};

type Placement = readonly [side: string, type: string, col: number, row: number, hp?: number];

function battle(
  map: string[],
  placements: readonly Placement[],
  objectives: BattleScenario['objectives'] = [],
): BattleState {
  const state = createBattle(
    {
      id: 'test',
      sides: ['red', 'blue'],
      legend: { '.': 'open', '^': 'fort', '~': 'bog', '#': 'wall' },
      map,
      objectives,
      units: placements.map(([side, type, col, row]) => ({ side, type, at: [col, row] })),
    },
    rules,
  );
  return { ...state, units: state.units.map((u, i) => ({ ...u, hp: placements[i]![4] ?? u.hp })) };
}

const unit = (state: BattleState, id: string): Unit => unitById(state, id)!;
const attack = (state: BattleState, unitId: string, targetId: string, r = rules) =>
  applyAction(state, r, { type: 'attack', unitId, targetId });
const move = (state: BattleState, unitId: string, col: number, row: number) =>
  applyAction(state, rules, { type: 'move', unitId, to: fromOffset(col, row) });
const endTurn = (state: BattleState) => applyAction(state, rules, { type: 'endTurn' });
const hit = (state: BattleState, from: string, to: string) =>
  damage(state, rules, unit(state, from), unit(state, to), 0.5);

describe('damage', () => {
  it('compares attack with defense', () => {
    const state = battle(['....'], [['red', 'soldier', 0, 0], ['blue', 'soldier', 1, 0], ['blue', 'gun', 2, 0]]);
    expect(hit(state, 'red-soldier-1', 'blue-soldier-1')).toBe(4);
    expect(hit(state, 'red-soldier-1', 'blue-gun-1')).toBe(8);
  });

  it('is lowered by cover and by ground that is hard to attack into', () => {
    const at = (map: string) => {
      const state = battle([map], [['red', 'soldier', 0, 0], ['blue', 'soldier', 1, 0]]);
      return [hit(state, 'red-soldier-1', 'blue-soldier-1'), hit(state, 'blue-soldier-1', 'red-soldier-1')];
    };
    expect(at('.^')).toEqual([2, 4]);
    expect(at('.~')).toEqual([2, 4]);
  });

  it('falls with the strength of the attacker, but never below 1', () => {
    const state = (hp: number) => battle(['.^'], [['red', 'soldier', 0, 0, hp], ['blue', 'soldier', 1, 0]]);
    const open = battle(['..'], [['red', 'soldier', 0, 0, 5], ['blue', 'soldier', 1, 0]]);
    expect(hit(open, 'red-soldier-1', 'blue-soldier-1')).toBe(3);
    expect(hit(state(1), 'red-soldier-1', 'blue-soldier-1')).toBe(1);
  });
});

describe('who can attack whom', () => {
  const state = battle(['......'], [
    ['red', 'gun', 0, 0], ['blue', 'soldier', 1, 0], ['blue', 'soldier', 2, 0],
    ['blue', 'soldier', 3, 0], ['blue', 'soldier', 4, 0], ['red', 'soldier', 5, 0],
  ]);

  it('follows the range of the unit, including its nearest distance', () => {
    expect(targetsOf(state, rules, unit(state, 'red-gun-1')).map((u) => u.id)).toEqual([
      'blue-soldier-2', 'blue-soldier-3',
    ]);
    expect(targetsOf(state, rules, unit(state, 'red-soldier-1')).map((u) => u.id)).toEqual(['blue-soldier-4']);
  });

  it.each([
    ['a target too close', 'red-gun-1', 'blue-soldier-1'],
    ['a target too far', 'red-gun-1', 'blue-soldier-4'],
    ['a friend', 'red-gun-1', 'red-soldier-1'],
    ['nobody', 'red-gun-1', 'blue-soldier-9'],
    ['with a unit of the waiting side', 'blue-soldier-4', 'red-soldier-1'],
  ])('refuses to attack %s', (_, from, to) => {
    expect(() => attack(state, from, to)).toThrow(IllegalActionError);
  });

  it('allows one attack a turn, after moving, and no move afterwards', () => {
    const start = battle(['.....'], [['red', 'soldier', 0, 0], ['blue', 'soldier', 2, 0]]);
    const near = move(start, 'red-soldier-1', 1, 0).state;
    const after = attack(near, 'red-soldier-1', 'blue-soldier-1').state;
    expect(unit(after, 'red-soldier-1')).toMatchObject({ attacked: true, movesLeft: 0 });
    expect(canAct(after, rules, unit(after, 'red-soldier-1'))).toBe(false);
    expect(() => attack(after, 'red-soldier-1', 'blue-soldier-1')).toThrow(IllegalActionError);
    expect(() => move(after, 'red-soldier-1', 0, 0)).toThrow(IllegalActionError);
    const fresh = endTurn(endTurn(after).state).state;
    expect(unit(fresh, 'red-soldier-1')).toMatchObject({ attacked: false, movesLeft: 3 });
  });
});

describe('the course of an attack', () => {
  it('lets a target that holds hit back with the strength it has left', () => {
    const { state, events } = attack(
      battle(['...'], [['red', 'soldier', 0, 0], ['blue', 'soldier', 1, 0]]), 'red-soldier-1', 'blue-soldier-1');
    expect(unit(state, 'blue-soldier-1').hp).toBe(6);
    expect(unit(state, 'red-soldier-1').hp).toBe(7); // 4 x 0.8 strength, rounded
    expect(events.map((e) => e.type)).toEqual(['hit', 'hit']);
  });

  it('does not let a target hit back out of its range', () => {
    const guns = battle(['....'], [['red', 'gun', 0, 0], ['blue', 'soldier', 2, 0]]);
    expect(attack(guns, 'red-gun-1', 'blue-soldier-1').events).toHaveLength(1);
    // Reached by infantry, a gun is helpless.
    const reached = battle(['#..#'], [['red', 'soldier', 1, 0], ['blue', 'gun', 2, 0]]);
    expect(unit(attack(reached, 'red-soldier-1', 'blue-gun-1').state, 'red-soldier-1').hp).toBe(10);
  });

  it('drives off a target that loses half its HP, which then does not hit back', () => {
    const { state, events } = attack(
      battle(['....'], [['red', 'brute', 0, 0], ['blue', 'soldier', 1, 0]]), 'red-brute-1', 'blue-soldier-1');
    expect(unit(state, 'blue-soldier-1')).toMatchObject({ hp: 4, hex: fromOffset(2, 0) });
    expect(unit(state, 'red-brute-1').hp).toBe(10);
    expect(events.map((e) => e.type)).toEqual(['hit', 'retreated']);
  });

  it('falls back to where there are fewer enemies, then to better cover', () => {
    const map = ['.....', '.....', '.....'];
    const placed: Placement[] = [['red', 'brute', 1, 1], ['blue', 'soldier', 2, 1]];
    const to = (rows: string[], extra: Placement[] = []) => {
      const { state } = attack(battle(rows, [...placed, ...extra]), 'red-brute-1', 'blue-soldier-1');
      const { col, row } = toOffset(unit(state, 'blue-soldier-1').hex);
      return [col, row];
    };
    expect(to(['...^.', '.....', '.....'])).toEqual([3, 0]);
    expect(to(['...^.', '.....', '.....'], [['red', 'soldier', 4, 0]])).toEqual([3, 2]);
    expect(to(map)).toEqual([3, 1]);
  });

  it('costs a trapped target extra HP, and it stays and hits back', () => {
    const { state, events } = attack(
      battle(['..#'], [['red', 'brute', 0, 0], ['blue', 'soldier', 1, 0]]), 'red-brute-1', 'blue-soldier-1');
    expect(unit(state, 'blue-soldier-1')).toMatchObject({ hp: 2, hex: fromOffset(1, 0) });
    expect(events.map((e) => e.type)).toEqual(['hit', 'trapped', 'hit']);
  });

  it('removes destroyed units, on either end of the attack', () => {
    const base: Placement[] = [['red', 'soldier', 3, 0], ['blue', 'soldier', 4, 0]];
    const kill = attack(
      battle(['.....'], [['red', 'soldier', 0, 0], ['blue', 'soldier', 1, 0, 4], ...base]),
      'red-soldier-1', 'blue-soldier-1');
    expect(unitById(kill.state, 'blue-soldier-1')).toBeUndefined();
    expect(kill.events.map((e) => e.type)).toEqual(['hit', 'destroyed']);
    const backfire = attack(
      battle(['.....'], [['red', 'soldier', 0, 0, 1], ['blue', 'soldier', 1, 0], ...base]),
      'red-soldier-1', 'blue-soldier-1');
    expect(unitById(backfire.state, 'red-soldier-1')).toBeUndefined();
    expect(backfire.state.victory).toBeNull();
  });
});

describe('luck', () => {
  const lucky: Ruleset = { ...rules, combat: { ...rules.combat, luck: 0.5 } };
  const start = battle(['....'], [['red', 'soldier', 0, 0], ['blue', 'soldier', 1, 0]]);
  const play = (seed: number) => attack({ ...start, seed }, 'red-soldier-1', 'blue-soldier-1', lucky);

  it('is the same for the same seed and moves on after use', () => {
    expect(play(7)).toEqual(play(7));
    expect(play(7).state.seed).not.toBe(7);
  });

  it('stays inside the forecast, and reaches both ends of it', () => {
    const range = forecast(start, lucky, start.units[0]!, start.units[1]!);
    const dealt: number[] = [];
    const taken: number[] = [];
    for (let seed = 0; seed < 500; seed++) {
      const { units } = play(seed).state;
      dealt.push(10 - units[1]!.hp);
      taken.push(10 - units[0]!.hp);
    }
    expect([Math.min(...dealt), Math.max(...dealt)]).toEqual(range.dealt);
    expect([Math.min(...taken), Math.max(...taken)]).toEqual(range.taken);
    expect(range).toMatchObject({ destroys: 'no', retreats: 'maybe' });
  });

  it('spreads evenly between 0 and 1', () => {
    let seed = 1;
    const buckets = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) {
      const roll = nextRandom(seed);
      seed = roll.seed;
      buckets[Math.floor(roll.value * 4)]!++;
    }
    for (const count of buckets) expect(Math.abs(count - 1000)).toBeLessThan(120);
  });
});

describe('winning', () => {
  it('goes to the last side standing, and ends the battle', () => {
    const { state, events } = attack(
      battle(['...'], [['red', 'soldier', 0, 0], ['blue', 'soldier', 1, 0, 1]]), 'red-soldier-1', 'blue-soldier-1');
    expect(state.victory).toEqual({ side: 'red', by: 'destruction' });
    expect(events.at(-1)?.type).toBe('won');
    expect(() => endTurn(state)).toThrow(IllegalActionError);
    expect(targetsOf(state, rules, state.units[0]!)).toEqual([]);
  });

  it('goes to the defender when the last attacker dies attacking', () => {
    const { state } = attack(
      battle(['...'], [['red', 'soldier', 0, 0, 1], ['blue', 'soldier', 1, 0]]), 'red-soldier-1', 'blue-soldier-1');
    expect(state.victory).toEqual({ side: 'blue', by: 'destruction' });
  });

  const flags = [{ at: [0, 0] as const, owner: 'red' }, { at: [2, 0] as const }];
  const start = battle(['......'], [['red', 'soldier', 1, 0], ['blue', 'soldier', 5, 0]], flags);

  it('takes an objective by stopping on it, and keeps it after leaving', () => {
    expect(start.objectives.map((o) => o.owner)).toEqual(['red', null]);
    const taken = move(start, 'red-soldier-1', 2, 0);
    expect(taken.events.at(-1)).toMatchObject({ type: 'captured', side: 'red' });
    const left = move(taken.state, 'red-soldier-1', 1, 0).state;
    expect(left.objectives.map((o) => o.owner)).toEqual(['red', 'red']);
  });

  it('does not take an objective by passing through', () => {
    const passed = move(start, 'red-soldier-1', 3, 0).state;
    expect(passed.objectives.map((o) => o.owner)).toEqual(['red', null]);
  });

  it('needs every objective held through the turn of the other side', () => {
    const taken = move(start, 'red-soldier-1', 2, 0).state;
    const reply = endTurn(taken).state;
    expect(reply.victory).toBeNull();
    expect(endTurn(reply).state.victory).toEqual({ side: 'red', by: 'objectives' });
  });

  it('is off when the other side takes one back in time', () => {
    const away = move(move(start, 'red-soldier-1', 2, 0).state, 'red-soldier-1', 1, 0).state;
    const back = move(endTurn(away).state, 'blue-soldier-1', 2, 0).state;
    expect(endTurn(back).state.victory).toBeNull();
  });
});
