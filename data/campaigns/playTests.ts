import { expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { advance } from '../../src/core/campaign/advance';
import { factoriesOf } from '../../src/core/campaign/industry';
import { applyOrder } from '../../src/core/campaign/orders';
import { readSave, writeSave } from '../../src/core/campaign/save';
import type { CampaignState, Order } from '../../src/core/campaign/types';
import { areEnemies, armyIn, createCampaign, heirOf, trainingProblem } from '../../src/core/campaign/world';
import { nextRandom } from '../../src/core/random';

/** Tests that every campaign has to pass in play. Each has a file for them, so that they run side by side. */
export function testRandomPlay(id: string): void {
  const world = worldOf(id);
  const { scenario } = world;

  /** Every tick somebody gets a random order, most of them far-fetched. */
  function playRandomly(seed: number, ticks: number): CampaignState {
    let state = createCampaign(world, seed);
    let dice = seed;
    const pick = <T>(items: readonly T[]): T => {
      const roll = nextRandom(dice);
      dice = roll.seed;
      return items[Math.floor(roll.value * items.length)]!;
    };
    const regions = Object.keys(scenario.regions);
    const provinces = Object.keys(scenario.provinces);
    const types = Object.keys(world.rules.battle.unitTypes);
    for (let i = 0; i < ticks && !state.winner; i++) {
      const { side, province } = pick(state.units);
      const mine = armyIn(state, province).filter((unit) => unit.side === side && pick([0, 1, 1]));
      const unitIds = mine.map(({ id }) => id);
      const next = pick(Object.keys(scenario.provinces[province]!.neighbors));
      const city = pick(regions);
      const unitType = pick(types);
      const orders: Order[] = [
        { type: 'move', unitIds, to: pick([next, next, pick(provinces)]) },
        ...(pick([1, 2, 3, 4]) === 1 ? [{ type: 'halt', unitIds } as const] : []),
        ...(trainingProblem(state, world, side, city, unitType) ? [] : [{ type: 'train', region: city, unitType } as const]),
      ];
      for (const order of orders) {
        try {
          state = applyOrder(state, world, side, order).state;
        } catch (error) {
          // No way there, or nobody picked: refused, and nothing has changed.
          if ((error as Error).name !== 'IllegalActionError') throw error;
        }
      }
      state = advance(state, world).state;
      check(state);
    }
    return state;
  }

  function check(state: CampaignState): void {
    const fail = (problem: string) => {
      throw new Error(`${problem} on tick ${state.tick}`);
    };
    for (const unit of state.units) {
      if (areEnemies(state, state.holders[unit.province]!, unit.side)) fail(`${unit.id} stands on enemy ground`);
      const { hp, org, dug, covered } = unit;
      if (!(hp > 0 && hp <= 10 && org >= 0 && org <= 100 && dug >= 0 && covered >= 0)) fail(`${unit.id} is broken`);
    }
    for (const region in state.owners) if (heirOf(state, world, region)) fail(`${region} belongs to somebody who has lost all of it`);
    if (new Set(state.units.map((unit) => unit.id)).size !== state.units.length) fail('Two units share an id');
    for (const side of scenario.sides) {
      const { pool, lines } = state.industry[side]!;
      if (Object.values(pool).some((amount) => !(amount >= 0))) fail('Equipment below zero');
      const used = Object.values(lines).reduce((sum, { factories }) => sum + factories, 0);
      if (used > factoriesOf(state, world, side)) fail(`${side} uses factories it does not have`);
    }
  }

  it('never breaks the rules, and can always be saved', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const campaign = playRandomly(seed, 600);
      const save = { player: scenario.sides[0]!, campaign };
      expect(readSave(writeSave(save), [world])).toEqual(save);
    }
  }, 20_000);

  it('plays out the same from the same seed', () => {
    expect(playRandomly(3, 300)).toEqual(playRandomly(3, 300));
  });
}

/** Speed 5 needs a tick to take a few milliseconds. This leaves room for a slow machine, and more for the shared one that publishes the game. */
export const SLOWEST = import.meta.env.VITE_SLOW_MACHINE ? 500 : 150;

/** The computer against itself in one of the shorter campaigns. */
export function testComputer(id: string): void {
  it('reaches an end against itself, and not at once', () => {
    const played = [1, 2, 3].map((seed) => playCampaign(worldOf(id), seed * 7919 + 1));
    expect(played.filter(({ state }) => state.winner).length).toBeGreaterThanOrEqual(2);
    for (const { state, slowest } of played) {
      expect(state.tick).toBeGreaterThan(200);
      expect(slowest).toBeLessThan(SLOWEST);
    }
  }, 30_000);
}
