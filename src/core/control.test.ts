import { describe, expect, it } from 'vitest';
import { applyAction, holdProblem, IllegalActionError } from './actions';
import { createBattle, unitById } from './battle';
import { damage, flankOf, forecast, strikeTargets } from './combat';
import { fromOffset, toOffset } from './hex';
import { entryHexes, hasWayOut } from './movement';
import type { BattleAction, BattleScenario, BattleState, Ruleset, Unit } from './types';

// Round numbers and no luck: a hit between two soldiers does 4.
const rules: Ruleset = {
  terrain: {
    open: { moveCost: { any: 1 }, cover: {}, assault: {} },
    water: { moveCost: { any: 1 }, cover: { any: -0.25 }, assault: {} },
    wall: { moveCost: {}, cover: {}, assault: {} },
  },
  unitTypes: {
    soldier: { moveClass: 'any', cost: 1, movement: 3, hp: 10, attack: 2, defense: 2, range: [1, 1] },
    brute: { moveClass: 'any', cost: 1, movement: 3, hp: 10, attack: 4, defense: 2, range: [1, 1] },
    gun: { moveClass: 'any', cost: 1, movement: 3, hp: 10, attack: 2, defense: 2, range: [2, 3] },
    wing: { moveClass: 'air', cost: 1, movement: 0, hp: 10, attack: 2, defense: 0, range: [0, 0], air: true },
  },
  combat: {
    baseDamage: 4, luck: 0, weakest: 1, breakAt: 0.5, trappedLoss: 2, groundFire: 1,
    control: { flank: [0.25, 0.5], digIn: 0.25, dugMost: 2, routed: 0.5, fresh: 0.5, reserve: 1, calls: 2 },
  },
};

type Placement = readonly [side: string, type: string, col: number, row: number];

function battle(placements: readonly Placement[], more: Partial<BattleScenario> = {}): BattleState {
  return createBattle({
    id: 'test', sides: ['red', 'blue'], legend: { '.': 'open', '~': 'water', '#': 'wall' }, objectives: [],
    map: Array.from({ length: 7 }, () => '.........'), home: { red: 'left', blue: 'right' },
    units: placements.map(([side, type, col, row]) => ({ side, type, at: [col, row] })), ...more,
  }, rules);
}

const unit = (state: BattleState, id: string): Unit => unitById(state, id)!;
const act = (state: BattleState, action: BattleAction) => applyAction(state, rules, action);
const end = (state: BattleState) => act(state, { type: 'endTurn' }).state;
const hit = (state: BattleState, from: string, to: string) => damage(state, rules, unit(state, from), unit(state, to), 0.5);

describe('flanks', () => {
  // Around (4, 3), an odd row: west is (3, 3), east (5, 3), north-west (4, 2) and north-east (5, 2).
  const around = (...others: Placement[]) => battle([['red', 'soldier', 3, 3], ['blue', 'soldier', 4, 3], ...others]);
  const flank = (state: BattleState, by = 'red-soldier-1') => flankOf(state, rules, unit(state, by), unit(state, 'blue-soldier-1'));

  it('counts how far friends reach around the target', () => {
    expect(flank(around())).toBe('none');
    expect(flank(around(['red', 'soldier', 4, 2]))).toBe('none');
    expect(flank(around(['red', 'soldier', 5, 2]))).toBe('side');
    expect(flank(around(['red', 'soldier', 5, 3]))).toBe('rear');
  });

  it('makes every hit bigger, and the forecast says so', () => {
    expect(hit(around(), 'red-soldier-1', 'blue-soldier-1')).toBe(4);
    expect(hit(around(['red', 'soldier', 5, 2]), 'red-soldier-1', 'blue-soldier-1')).toBe(5);
    const state = around(['red', 'soldier', 5, 3]);
    expect(hit(state, 'red-soldier-1', 'blue-soldier-1')).toBe(6);
    expect(forecast(state, rules, unit(state, 'red-soldier-1'), unit(state, 'blue-soldier-1')).flank).toBe('rear');
  });

  it('needs friends who can fight there: neither guns nor the enemy\'s own', () => {
    expect(flank(around(['red', 'gun', 5, 3]))).toBe('none');
    expect(flank(around(['blue', 'soldier', 5, 3]))).toBe('none');
  });

  it('helps guns from afar when two friends pin the target', () => {
    const state = around(['red', 'soldier', 5, 3], ['red', 'gun', 2, 3]);
    expect(flank(state, 'red-gun-1')).toBe('rear');
    expect(flank(around(['red', 'gun', 2, 3]), 'red-gun-1')).toBe('none');
  });
});

describe('digging in', () => {
  const start = battle([['red', 'soldier', 1, 3], ['blue', 'soldier', 7, 3]]);

  it('gets deeper with every quiet turn, up to the most', () => {
    let state = end(start);
    expect(unit(state, 'red-soldier-1').dug).toBe(1);
    expect(unit(state, 'blue-soldier-1').dug).toBe(0);
    for (let i = 0; i < 6; i++) state = end(state);
    expect(unit(state, 'red-soldier-1').dug).toBe(2);
    expect(unit(state, 'blue-soldier-1').dug).toBe(2);
  });

  it('is left behind by whoever moves', () => {
    const state = end(end(start));
    const moved = act(state, { type: 'move', unitId: 'red-soldier-1', to: fromOffset(2, 3) }).state;
    expect(unit(moved, 'red-soldier-1').dug).toBe(0);
    expect(unit(end(moved), 'red-soldier-1').dug).toBe(0);
  });

  it('does not happen in water', () => {
    const wet = battle([['red', 'soldier', 1, 3], ['blue', 'soldier', 7, 3]], { map: Array.from({ length: 7 }, () => '~~~~~~~~~') });
    expect(unit(end(wet), 'red-soldier-1').dug).toBe(0);
  });

  it('protects, but only half as well from behind', () => {
    const units: Placement[] = [['red', 'brute', 3, 3], ['blue', 'soldier', 4, 3]];
    const dug = (state: BattleState): BattleState => ({ ...state, units: state.units.map((one) => (one.side === 'blue' ? { ...one, dug: 2 } : one)) });
    expect(hit(battle(units), 'red-brute-1', 'blue-soldier-1')).toBe(8);
    expect(hit(dug(battle(units)), 'red-brute-1', 'blue-soldier-1')).toBe(5); // 8 / 1.5
    expect(hit(dug(battle([...units, ['red', 'soldier', 5, 3]])), 'red-brute-1', 'blue-soldier-1')).toBe(10); // 8 x 1.5 / 1.25
  });

  it('comes along from the campaign', () => {
    const state = battle([], { units: [{ side: 'red', type: 'soldier', at: [1, 1], dug: 9 }, { side: 'blue', type: 'soldier', at: [7, 1], dug: 1 }] });
    expect(state.units.map(({ dug }) => dug)).toEqual([2, 1]);
  });
});

describe('the reserve', () => {
  const three: Placement[] = [['red', 'soldier', 1, 2], ['red', 'soldier', 1, 3], ['red', 'soldier', 1, 4], ['blue', 'soldier', 7, 3]];
  const limits = { lastTurn: 9, holder: 'blue', giveWay: 0.5 };
  const start = battle(three, { limits });
  const held = act(start, { type: 'holdBack', unitId: 'red-soldier-1' });

  it('takes a unit off the map before the fight, and out of what breaks the army', () => {
    expect(held.events).toEqual([{ type: 'heldBack', unitId: 'red-soldier-1', hex: fromOffset(1, 2) }]);
    expect(held.state.units).toHaveLength(3);
    expect(held.state.reserve).toEqual([{ id: 'red-soldier-1', side: 'red', type: 'soldier', number: 1, hp: 10 }]);
    expect(held.state.limits!.startHp).toEqual({ red: 20, blue: 10 });
  });

  it('only takes as many as may wait, in the first turn, and never the last ones', () => {
    expect(holdProblem(held.state, rules, unit(held.state, 'red-soldier-2'))).toBe('full');
    expect(holdProblem(end(end(start)), rules, unit(start, 'red-soldier-1'))).toBe('late');
    const moved = act(start, { type: 'move', unitId: 'red-soldier-1', to: fromOffset(2, 2) }).state;
    expect(holdProblem(moved, rules, unit(moved, 'red-soldier-1'))).toBe('acted');
    const two = battle(three.slice(1));
    expect(holdProblem(two, rules, unit(two, 'red-soldier-1'))).toBe('few');
    expect(() => act(held.state, { type: 'holdBack', unitId: 'red-soldier-2' })).toThrow(IllegalActionError);
  });

  it('comes in at its own edge, once a turn, from the second turn on', () => {
    expect(() => act(held.state, { type: 'commit', unitId: 'red-soldier-1', to: fromOffset(0, 0) })).toThrow(IllegalActionError);
    const later = end(end(held.state));
    expect(() => act(later, { type: 'commit', unitId: 'red-soldier-1', to: fromOffset(4, 0) })).toThrow(IllegalActionError);
    const { state, events } = act(later, { type: 'commit', unitId: 'red-soldier-1', to: fromOffset(1, 0) });
    expect(events[0]).toEqual({ type: 'committed', unitId: 'red-soldier-1', hex: fromOffset(1, 0) });
    expect(unit(state, 'red-soldier-1')).toMatchObject({ fresh: true, movesLeft: 3, attacked: false, dug: 0 });
    expect(state.reserve).toEqual([]);
    expect(state.committed).toBe(true);
    expect(state.limits!.startHp.red).toBe(30);
    expect(end(end(state)).committed).toBe(false);
  });

  it('hits harder the first time', () => {
    const state = battle([['red', 'soldier', 3, 3], ['blue', 'brute', 4, 3]]);
    const fresh = { ...state, units: state.units.map((one) => (one.side === 'red' ? { ...one, fresh: true } : one)) };
    expect(hit(fresh, 'red-soldier-1', 'blue-brute-1')).toBe(6);
    const after = act(fresh, { type: 'attack', unitId: 'red-soldier-1', targetId: 'blue-brute-1' }).state;
    expect(unit(after, 'red-soldier-1').fresh).toBe(false);
  });

  it('never appears beside an enemy or on somebody', () => {
    const state = battle([['red', 'soldier', 0, 0], ['blue', 'soldier', 1, 4]]);
    const places = entryHexes(state, rules, 'soldier', 'red').map((hex) => toOffset(hex));
    expect(places).not.toContainEqual({ col: 0, row: 0 });
    expect(places).not.toContainEqual({ col: 0, row: 4 });
    expect(places).toContainEqual({ col: 1, row: 1 });
    expect(places.every(({ col }) => col < 2)).toBe(true);
  });

  it('needs an edge to come from', () => {
    expect(() => battle(three, { home: undefined, reserve: [{ side: 'red', type: 'soldier' }] })).toThrow(/edge/);
  });
});

describe('calls for the air force', () => {
  it('run out', () => {
    let state = battle([['red', 'soldier', 1, 3], ['blue', 'soldier', 7, 3]], { wings: [{ side: 'red', type: 'wing' }] });
    for (let i = 0; i < 2; i++) state = end(end(act(state, { type: 'strike', wingId: 'red-wing-1', targetId: 'blue-soldier-1' }).state));
    expect(state.wings[0]).toMatchObject({ calls: 0, struck: false });
    expect(strikeTargets(state, state.wings[0]!)).toEqual([]);
  });

  it('are as many as the scenario says', () => {
    const state = battle([['red', 'soldier', 1, 3], ['blue', 'soldier', 7, 3]], { wings: [{ side: 'red', type: 'wing', calls: 1 }] });
    expect(state.wings[0]!.calls).toBe(1);
  });
});

describe('the way out', () => {
  // Blue wants to get to the right. Red stands on both sides behind it.
  const ring: Placement[] = [['red', 'brute', 3, 3], ['blue', 'soldier', 4, 3], ['red', 'soldier', 6, 2], ['red', 'soldier', 6, 4]];

  it('is open while there is a gap, and closed when the enemy watches all of it', () => {
    expect(hasWayOut(battle(ring.slice(0, 2)), rules, { side: 'blue', type: 'soldier', hex: fromOffset(4, 3) })).toBe(true);
    const state = battle([...ring, ['red', 'soldier', 6, 0], ['red', 'soldier', 6, 6]]);
    expect(hasWayOut(state, rules, unit(state, 'blue-soldier-1'))).toBe(false);
  });

  it('is opened by a friend who holds a hex on it', () => {
    const state = battle([...ring, ['red', 'soldier', 6, 0], ['red', 'soldier', 6, 6], ['blue', 'soldier', 5, 3], ['blue', 'soldier', 6, 3], ['blue', 'soldier', 7, 3]]);
    expect(hasWayOut(state, rules, unit(state, 'blue-soldier-1'))).toBe(true);
  });

  it('never matters where nobody has an edge', () => {
    const state = battle([...ring, ['red', 'soldier', 6, 0], ['red', 'soldier', 6, 6]], { home: undefined });
    expect(hasWayOut(state, rules, unit(state, 'blue-soldier-1'))).toBe(true);
  });

  it('makes a unit that breaks lose half of what is left as prisoners', () => {
    const state = battle([['red', 'brute', 3, 3], ['blue', 'soldier', 4, 3], ['red', 'soldier', 6, 0], ['red', 'soldier', 6, 2], ['red', 'soldier', 6, 4], ['red', 'soldier', 6, 6], ['blue', 'soldier', 8, 0]]);
    const before = forecast(state, rules, unit(state, 'red-brute-1'), unit(state, 'blue-soldier-1'));
    expect(before).toMatchObject({ routs: 'yes', retreats: 'no', dealt: [9, 9] });
    const { state: after, events } = act(state, { type: 'attack', unitId: 'red-brute-1', targetId: 'blue-soldier-1' });
    expect(events).toContainEqual({ type: 'routed', unitId: 'blue-soldier-1', hex: fromOffset(4, 3), damage: 1 });
    expect(after.captured).toEqual({ 'blue-soldier-1': 1 });
    expect(unit(after, 'blue-soldier-1').hp).toBe(1);
  });

  it('costs the beaten side prisoners at the end', () => {
    const state = battle(
      [['red', 'soldier', 4, 3], ['red', 'soldier', 0, 0], ['blue', 'soldier', 2, 0], ['blue', 'soldier', 2, 2], ['blue', 'soldier', 2, 4], ['blue', 'soldier', 2, 6]],
      { limits: { lastTurn: 1, holder: 'blue', giveWay: 1 } },
    );
    const { state: over, events } = applyAction(end(state), rules, { type: 'endTurn' });
    expect(over.victory).toEqual({ side: 'blue', by: 'time' });
    expect(over.captured).toEqual({ 'red-soldier-1': 5 });
    expect(unit(over, 'red-soldier-2').hp).toBe(10);
    expect(events.at(-1)!.type).toBe('won');
  });
});
