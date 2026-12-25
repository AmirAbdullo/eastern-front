import { describe, expect, it } from 'vitest';
import { advance } from './advance';
import { applyOrder, canFight } from './orders';
import { give, idsIn, pass, stateWorld, testWorld } from './testWorld';
import type { CampaignState, HexBattle, World } from './types';
import { armyIn, createCampaign } from './world';

const w = testWorld({ redField: { foot: 3, fast: 3, wing: 2 }, middle: { foot: 2, gun: 1 }, blueCity: { foot: 1 } });
const start = createCampaign(w);
const attack = give(w, start, 'red', { type: 'move', unitIds: idsIn(start, 'redField'), to: 'middle' });
const fighting = pass(w, attack, 1).state;
const opened = give(w, fighting, 'red', { type: 'fight', province: 'middle' });

/** The battle as if it had been played, with this much HP left for some units and the rest as they were. */
function finish(state: CampaignState, winner: string, left: Record<string, number> = {}, world: World = w): CampaignState {
  const hexBattle = state.hexBattle!;
  const units = hexBattle.state.units
    .map((unit) => ({ ...unit, hp: left[unit.id] ?? unit.hp })).filter(({ hp }) => hp > 0);
  const over: HexBattle = { ...hexBattle, state: { ...hexBattle.state, units, victory: { side: winner, by: 'rout' } } };
  return give(world, { ...state, hexBattle: over }, 'red', { type: 'settle' });
}

describe('taking a battle to the hex map', () => {
  it('needs a battle, and units of the side in it', () => {
    expect(canFight(attack, w, 'red', 'middle')).toBe(false);
    expect(canFight(fighting, w, 'red', 'middle')).toBe(true);
    expect(canFight(fighting, w, 'blue', 'middle')).toBe(true);
    expect(canFight(fighting, w, 'green', 'middle')).toBe(false);
    expect(() => applyOrder(attack, w, 'red', { type: 'fight', province: 'middle' })).toThrow(/No battle/);
  });

  it('brings the strongest units that fit, and stops the clock', () => {
    const { attackerIds, defenderIds, state } = opened.hexBattle!;
    expect(attackerIds).toHaveLength(5);
    expect(attackerIds.filter((id) => id.includes('fast'))).toHaveLength(3);
    expect(defenderIds).toHaveLength(3);
    expect(state.units.every(({ hp }) => Number.isInteger(hp) && hp >= 1 && hp <= 10)).toBe(true);
    expect(state.wings).toHaveLength(1);
    expect(advance(opened, w).state).toBe(opened);
    expect(() => give(w, opened, 'red', { type: 'halt', unitIds: ['red-foot-1'] })).toThrow(/being fought/);
  });

  it('plays by the rules of battles', () => {
    const next = applyOrder(opened, w, 'red', { type: 'battle', action: { type: 'endTurn' } });
    expect(next.state.hexBattle!.state.activeSide).toBe('blue');
    expect(next.events[0]!.type).toBe('hexBattle');
    expect(() => applyOrder(opened, w, 'red', { type: 'settle' })).toThrow(/finished/);
  });

  it('carries over a victory: losses, retreat, and the way is free', () => {
    const settled = finish(opened, 'red', { 'blue-foot-1': 0, 'red-fast-1': 5 });
    expect(settled.hexBattle).toBeNull();
    expect(settled.battles).toEqual({});
    expect(settled.units.some(({ id }) => id === 'blue-foot-1')).toBe(false);
    expect(armyIn(settled, 'middle')).toEqual([]);
    const before = fighting.units.find(({ id }) => id === 'red-fast-1')!;
    expect(settled.units.find(({ id }) => id === 'red-fast-1')!.hp).toBeCloseTo((before.hp * 5) / 10, 0);
    expect(pass(w, settled, 9).state.owners.middle).toBe('red');
  });

  it('carries over a defeat: the attack is off, for those who did not fit on the map too', () => {
    const settled = finish(opened, 'blue');
    expect(armyIn(settled, 'middle')).toHaveLength(3);
    for (const unit of armyIn(settled, 'redField').filter(({ type }) => type !== 'wing')) {
      expect(unit).toMatchObject({ path: [], org: 5 });
    }
    expect(pass(w, settled, 5).state.battles).toEqual({});
  });

  it('leaves those alone who were still on their way to help the defender', () => {
    const states = stateWorld({ 'redCity-1': { foot: 3 }, 'town-1': { foot: 2 }, 'town-2': { foot: 2 } });
    const s = createCampaign(states);
    const [attackers, helpers] = [idsIn(s, 'redCity-1'), idsIn(s, 'town-2')];
    const attacked = give(states, s, 'red', { type: 'move', unitIds: attackers, to: 'town-1' });
    const coming = give(states, attacked, 'blue', { type: 'move', unitIds: helpers, to: 'town-1' });
    const battle = give(states, pass(states, coming, 0.25).state, 'red', { type: 'fight', province: 'town-1' });
    const before = battle.units.filter(({ id }) => helpers.includes(id));
    expect(before.map(({ path }) => path)).toEqual([['town-1'], ['town-1']]);
    for (const winner of ['red', 'blue']) {
      const settled = finish(battle, winner, {}, states);
      expect(settled.units.filter(({ id }) => helpers.includes(id)), `${winner} wins`).toEqual(before);
      if (winner === 'red') continue;
      for (const id of attackers) expect(settled.units.find((unit) => unit.id === id)).toMatchObject({ org: 5, path: [] });
    }
  });

  it('is about one province: the winner moves in there, and the rest of the region fights on', () => {
    const states = stateWorld({ 'redCity-1': { foot: 3, fast: 2 }, 'town-1': { foot: 2 }, 'town-2': { foot: 1 } });
    const s = createCampaign(states);
    const marching = give(states, s, 'red', { type: 'move', unitIds: idsIn(s, 'redCity-1'), to: 'town-1' });
    const battle = give(states, pass(states, marching, 0.25).state, 'red', { type: 'fight', province: 'town-1' });
    expect(battle.hexBattle!.defenderIds).toEqual(idsIn(s, 'town-1'));
    const settled = finish(battle, 'red', {}, states);
    const beaten = settled.units.filter(({ id }) => idsIn(s, 'town-1').includes(id));
    expect(beaten.map(({ province }) => settled.holders[province])).toEqual(['blue', 'blue']);
    const { state } = pass(states, settled, 8);
    expect(idsIn(state, 'town-1')).toEqual(idsIn(s, 'redCity-1'));
    expect([state.holders['town-1'], state.holders['town-2'], state.owners.town]).toEqual(['red', 'blue', 'blue']);
  });
});
