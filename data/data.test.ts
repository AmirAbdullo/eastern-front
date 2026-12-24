import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/core/actions';
import { createBattle, unitTypeDef } from '../src/core/battle';
import { damage, targetsOf } from '../src/core/combat';
import { hexKey } from '../src/core/hex';
import { reachableHexes } from '../src/core/movement';
import { nextRandom } from '../src/core/random';
import type { BattleAction, BattleState } from '../src/core/types';
import { riverCrossing } from './battles/riverCrossing';
import { sideLook, terrainLook, unitLook } from './look';
import { ruleset } from './ruleset';
import text from './textEnglish.json';

const battles = [riverCrossing];

describe('game data', () => {
  it.each(battles.map((b) => [b.id, b] as const))('battle %s loads and is named', (id, scenario) => {
    expect(() => createBattle(scenario, ruleset)).not.toThrow();
    expect(text).toHaveProperty([`battle.${id}`]);
    for (const side of scenario.sides) {
      expect(sideLook).toHaveProperty(side);
      expect(text).toHaveProperty([`side.${side}`]);
      expect(text).toHaveProperty([`nationUnit.${side}`]);
    }
  });

  it('gives every terrain and unit a name and a look', () => {
    for (const id of Object.keys(ruleset.terrain)) {
      expect(terrainLook).toHaveProperty(id);
      expect(text).toHaveProperty([`terrain.${id}`]);
    }
    for (const id of Object.keys(ruleset.unitTypes)) {
      expect(unitLook).toHaveProperty(id);
      expect(text).toHaveProperty([`unit.${id}`]);
    }
  });

  it('lets every unit enter every terrain but the sea from a full allowance', () => {
    for (const unit of Object.values(ruleset.unitTypes)) {
      if ('air' in unit) continue;
      for (const [id, terrain] of Object.entries(ruleset.terrain)) {
        if ('foot' in terrain.moveCost) expect(terrain.moveCost[unit.moveClass]).toBeLessThanOrEqual(unit.movement);
        else expect(id).toBe('sea');
      }
    }
  });
});

describe('unit balance', () => {
  /** HP a fresh unit takes off another one with average luck. */
  function hit(attacker: string, target: string, terrain = 'plains'): number {
    const state = createBattle(
      {
        id: 'duel',
        sides: ['a', 'b'],
        legend: { '.': 'plains', x: terrain },
        map: ['.x'],
        objectives: [],
        units: [{ side: 'a', type: attacker, at: [0, 0] }, { side: 'b', type: target, at: [1, 0] }],
      },
      ruleset,
    );
    return damage(state, ruleset, state.units[0]!, state.units[1]!, 0.5);
  }

  it('makes tanks win on open ground and stall in forests and cities', () => {
    expect(hit('tank', 'infantry')).toBeGreaterThan(2 * hit('infantry', 'tank'));
    expect(hit('tank', 'infantry', 'forest')).toBeLessThanOrEqual(hit('infantry', 'tank'));
    expect(hit('tank', 'infantry', 'city')).toBeLessThanOrEqual(hit('infantry', 'tank'));
  });

  it('destroys fresh artillery with one tank attack, and cripples it with infantry', () => {
    expect(hit('tank', 'artillery')).toBeGreaterThanOrEqual(10);
    expect(hit('infantry', 'artillery')).toBeGreaterThanOrEqual(5);
  });

  it('makes cover help infantry against every kind of attack', () => {
    // Wings are left out: their hits are small enough for hills to vanish in the rounding.
    for (const attacker of ['infantry', 'tank', 'artillery']) {
      for (const terrain of ['forest', 'hills', 'city']) {
        expect(hit(attacker, 'infantry', terrain)).toBeLessThan(hit(attacker, 'infantry'));
      }
      expect(hit(attacker, 'infantry', 'river')).toBeGreaterThan(hit(attacker, 'infantry'));
    }
  });
});

describe('random battles', () => {
  /** Plays random legal actions and checks after each one that the state still makes sense. */
  function playRandomly(seed: number): BattleState {
    let state: BattleState = createBattle(riverCrossing, ruleset, seed);
    let dice = seed;
    const pick = <T>(items: readonly T[]): T => {
      const roll = nextRandom(dice);
      dice = roll.seed;
      return items[Math.floor(roll.value * items.length)]!;
    };
    for (let i = 0; i < 3000 && !state.victory; i++) {
      const unit = pick(state.units.filter((u) => u.side === state.activeSide));
      const targets = targetsOf(state, ruleset, unit);
      const stops = [...reachableHexes(state, ruleset, unit).values()].filter((h) => h.canStop && h.cost > 0);
      let action: BattleAction = { type: 'endTurn' };
      if (targets.length > 0) action = { type: 'attack', unitId: unit.id, targetId: pick(targets).id };
      else if (stops.length > 0 && pick([1, 2, 3, 4, 5, 6, 7, 8]) > 1) {
        action = { type: 'move', unitId: unit.id, to: pick(stops).hex };
      }
      state = applyAction(state, ruleset, action).state;

      if (new Set(state.units.map((u) => hexKey(u.hex))).size !== state.units.length) {
        throw new Error(`Two units on one hex after ${JSON.stringify(action)}`);
      }
      for (const u of state.units) {
        const def = unitTypeDef(ruleset, u.type);
        const fine = Number.isInteger(u.hp) && u.hp > 0 && u.hp <= def.hp && u.movesLeft >= 0;
        if (!fine) throw new Error(`Broken unit ${JSON.stringify(u)}`);
      }
    }
    return state;
  }

  it('never break the rules, and end with a winner', () => {
    const finished = Array.from({ length: 25 }, (_, seed) => playRandomly(seed));
    expect(finished.every((state) => state.victory)).toBe(true);
  }, 20_000);

  it('play out the same from the same seed', () => {
    expect(playRandomly(42)).toEqual(playRandomly(42));
  });
});
