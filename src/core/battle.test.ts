import { describe, expect, it } from 'vitest';
import { applyAction, IllegalActionError } from './actions';
import { createBattle, terrainAt, unitAt, unitById } from './battle';
import { fromOffset, hexKey } from './hex';
import { pathTo, reachableHexes } from './movement';
import type { BattleScenario, BattleState, Ruleset } from './types';

// Made-up rules, so these tests prove the engine and not the game's balance.
const rules: Ruleset = {
  terrain: {
    open: { moveCost: { walk: 1, roll: 1 }, cover: {}, assault: {} },
    rough: { moveCost: { walk: 2, roll: 3 }, cover: {}, assault: {} },
    swamp: { moveCost: { walk: 3 }, cover: {}, assault: {} },
  },
  unitTypes: {
    walker: { moveClass: 'walk', cost: 1, movement: 3, hp: 10, attack: 1, defense: 1, range: [1, 1] },
    roller: { moveClass: 'roll', cost: 1, movement: 4, hp: 10, attack: 1, defense: 1, range: [1, 1] },
  },
  combat: { baseDamage: 3, luck: 0, weakest: 0.5, breakAt: 0.5, trappedLoss: 2, groundFire: 1, control: { flank: [0, 0], digIn: 0, dugMost: 0, routed: 0.5, fresh: 0, reserve: 2, calls: 9 } },
};

function battle(map: string[], units: BattleScenario['units'], sides = ['red', 'blue']): BattleState {
  const legend = { '.': 'open', '#': 'rough', '~': 'swamp' };
  return createBattle({ id: 'test', sides, legend, map, units, objectives: [] }, rules);
}

const walker = (side: string, col: number, row: number) => ({ side, type: 'walker', at: [col, row] as const });
const roller = (side: string, col: number, row: number) => ({ side, type: 'roller', at: [col, row] as const });

function reachOf(state: BattleState, id: string) {
  return reachableHexes(state, rules, unitById(state, id)!);
}

describe('createBattle', () => {
  it('reads the map and places units ready to move', () => {
    const state = battle(['.#', '~.'], [walker('red', 1, 0), walker('red', 0, 0), roller('blue', 1, 1)]);
    expect(terrainAt(state, fromOffset(1, 0))).toBe('rough');
    expect(terrainAt(state, fromOffset(0, 1))).toBe('swamp');
    expect(terrainAt(state, fromOffset(2, 0))).toBeUndefined();
    expect(state.units.map((u) => u.id)).toEqual(['red-walker-1', 'red-walker-2', 'blue-roller-1']);
    expect(state.units.map((u) => u.movesLeft)).toEqual([3, 3, 4]);
    expect(state).toMatchObject({ turn: 1, activeSide: 'red' });
  });

  it.each([
    ['uneven rows', ['..', '.'], [], /row 1 has 1/],
    ['an unknown character', ['.?'], [], /unknown terrain "\?"/],
    ['an unknown side', ['..'], [walker('green', 0, 0)], /unknown side/],
    ['an unknown unit', ['..'], [{ side: 'red', type: 'ship', at: [0, 0] as const }], /unknown unit type/],
    ['a unit off the map', ['..'], [walker('red', 2, 0)], /off the map/],
    ['two units on one hex', ['..'], [walker('red', 0, 0), walker('blue', 0, 0)], /two units/],
    ['a unit where it cannot stand', ['~.'], [roller('red', 0, 0)], /cannot stand/],
  ])('rejects %s', (_, map, units, message) => {
    expect(() => battle(map, units)).toThrow(message);
  });
});

describe('movement', () => {
  it('stops at the movement allowance on open ground', () => {
    const reach = reachOf(battle(['......'], [walker('red', 0, 0)]), 'red-walker-1');
    expect([...reach.values()].map((h) => h.cost)).toEqual([0, 1, 2, 3]);
  });

  it('charges terrain by movement class', () => {
    const state = battle(['.#..', '....'], [walker('red', 0, 0), roller('blue', 0, 1)]);
    const rough = hexKey(fromOffset(1, 0));
    expect(reachOf(state, 'red-walker-1').get(rough)?.cost).toBe(2);
    // The roller starts next to the rough hex too, but pays its own price for it.
    expect(reachOf(state, 'blue-roller-1').get(rough)?.cost).toBe(3);
  });

  it('never enters terrain closed to its class', () => {
    const state = battle(['.~.'], [roller('red', 0, 0)]);
    expect(reachOf(state, 'red-roller-1').size).toBe(1);
  });

  it('takes the cheaper way around, not the shorter way through', () => {
    // Straight through the rough costs 3 + 1 for a roller; around by row 1 costs 3.
    const state = battle(['.#..', '....'], [roller('red', 0, 0)]);
    const reach = reachOf(state, 'red-roller-1');
    const target = fromOffset(2, 0);
    expect(reach.get(hexKey(target))?.cost).toBe(3);
    expect(pathTo(reach, target)).toEqual([
      fromOffset(0, 0), fromOffset(0, 1), fromOffset(1, 1), fromOffset(2, 0),
    ]);
  });

  it('is blocked by enemies', () => {
    const state = battle(['....'], [walker('red', 0, 0), walker('blue', 1, 0)]);
    expect(reachOf(state, 'red-walker-1').size).toBe(1);
  });

  it('passes through friends but does not stop on them', () => {
    const state = battle(['....'], [walker('red', 0, 0), walker('red', 1, 0)]);
    const reach = reachOf(state, 'red-walker-1');
    expect(reach.get(hexKey(fromOffset(1, 0)))?.canStop).toBe(false);
    expect(reach.get(hexKey(fromOffset(2, 0)))).toMatchObject({ cost: 2, canStop: true });
  });

  it('gives no path to a hex out of reach', () => {
    const reach = reachOf(battle(['......'], [walker('red', 0, 0)]), 'red-walker-1');
    expect(pathTo(reach, fromOffset(5, 0))).toEqual([]);
  });
});

describe('applyAction', () => {
  const start = battle(['......', '......'], [walker('red', 0, 0), walker('red', 0, 1), walker('blue', 5, 0)]);
  const move = (state: BattleState, unitId: string, col: number, row: number) =>
    applyAction(state, rules, { type: 'move', unitId, to: fromOffset(col, row) }).state;
  const endTurn = (state: BattleState) => applyAction(state, rules, { type: 'endTurn' }).state;

  it('moves a unit and spends its movement, in as many steps as it can pay for', () => {
    const once = move(start, 'red-walker-1', 2, 0);
    expect(unitAt(once, fromOffset(2, 0))).toMatchObject({ id: 'red-walker-1', movesLeft: 1 });
    const twice = move(once, 'red-walker-1', 3, 0);
    expect(unitById(twice, 'red-walker-1')?.movesLeft).toBe(0);
    expect(() => move(twice, 'red-walker-1', 4, 0)).toThrow(IllegalActionError);
  });

  it('leaves the old state alone', () => {
    const before = JSON.stringify(start);
    endTurn(move(start, 'red-walker-1', 2, 0));
    expect(JSON.stringify(start)).toBe(before);
  });

  it.each([
    ['a unit that does not exist', 'red-walker-9', 1, 0],
    ['a unit of the side that is waiting', 'blue-walker-1', 4, 0],
    ['a hex out of reach', 'red-walker-1', 5, 1],
    ['a hex off the map', 'red-walker-1', -1, 0],
    ['a hex held by a friend', 'red-walker-1', 0, 1],
    ['the hex it is already on', 'red-walker-1', 0, 0],
  ])('refuses to move %s', (_, unitId, col, row) => {
    expect(() => move(start, unitId, col, row)).toThrow(IllegalActionError);
  });

  it('hands the turn over, refreshes that side, and counts a turn after everyone moved', () => {
    const moved = move(start, 'red-walker-1', 2, 0);
    const blue = endTurn(moved);
    expect(blue).toMatchObject({ turn: 1, activeSide: 'blue' });
    expect(unitById(blue, 'red-walker-1')?.movesLeft).toBe(1);
    const red = endTurn(blue);
    expect(red).toMatchObject({ turn: 2, activeSide: 'red' });
    expect(unitById(red, 'red-walker-1')?.movesLeft).toBe(3);
  });

  it('plays the same after a trip through JSON', () => {
    const play = (state: BattleState) => endTurn(move(state, 'red-walker-2', 2, 1));
    expect(play(JSON.parse(JSON.stringify(start)))).toEqual(play(start));
  });

  it.each([
    ['takes more than two sides in order', ['red', 'blue', 'green'], ['1 red', '1 blue', '1 green', '2 red']],
    ['skips a side with no units left', ['red', 'green'], ['1 red', '1 green', '2 red', '2 green']],
  ])('%s', (_, present, expected) => {
    const units = present.map((side, col) => walker(side, col, 0));
    let state = battle(['...'], units, ['red', 'blue', 'green']);
    const order = [];
    for (let i = 0; i < 4; i++) {
      order.push(`${state.turn} ${state.activeSide}`);
      state = endTurn(state);
    }
    expect(order).toEqual(expected);
  });
});
