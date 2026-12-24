import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { advance } from '../../src/core/campaign/advance';
import { applyOrder } from '../../src/core/campaign/orders';
import type { CampaignState, Order, World } from '../../src/core/campaign/types';
import { aidFor, factoriesOf, lineIds, resourcesOf } from '../../src/core/campaign/industry';
import { areEnemies, armyIn, createCampaign, isWing, suppliedRegions, trainingProblem } from '../../src/core/campaign/world';
import { readSave, writeSave } from '../../src/core/campaign/save';
import { nextRandom } from '../../src/core/random';
import { buildShapes, isWater, landNeighbors } from '../../src/render/regionShapes';
import { sideLook } from '../look';
import text from '../textEnglish.json';
import { campaigns } from './index';
import { campaignRules } from './campaignRules';
import * as geography from './geography';
import { minorNations } from './nations';

const all = campaigns.map(({ scenario, view }) => {
  const world: World = { scenario, rules: campaignRules };
  return [scenario.id, { scenario, view, world }] as const;
});

describe.each(all)('the map of %s', (_, { scenario, view, world }) => {
  const shapes = buildShapes(geography, view, (id) => id in scenario.regions);

  it('has the same regions and neighbors as the drawing', () => {
    const drawn = Object.fromEntries(landNeighbors(shapes));
    const played = Object.fromEntries(
      Object.entries(scenario.regions).map(([id, { neighbors, sea = [] }]) => [
        id, Object.keys(neighbors).filter((other) => !sea.includes(other)).toSorted(),
      ]),
    );
    expect(played).toEqual(drawn);
  });

  it('has every region on dry land and in view, and names for everything', () => {
    for (const [id, { center }] of shapes.regions) {
      expect(isWater(shapes, center), id).toBe(false);
      expect(center.x > 20 && center.x < shapes.width - 20 && center.y > 20 && center.y < shapes.height - 20, id).toBe(true);
      expect(text).toHaveProperty([`region.${id}`]);
    }
    expect(text).toHaveProperty([`campaign.${scenario.id}`]);
    expect(text).toHaveProperty([`campaign.${scenario.id}.intro`]);
    for (const side of scenario.sides) {
      expect(sideLook).toHaveProperty(side);
      expect(text).toHaveProperty([`side.${side}`]);
    }
    const nations = [...Object.values(scenario.regions).map(({ nation }) => nation), ...Object.values(scenario.troops ?? {})];
    for (const nation of new Set(nations)) {
      expect(text).toHaveProperty([`nation.${nation}`]);
      expect(text).toHaveProperty([`nationUnit.${nation}`]);
    }
  });

  it('starts with a legal setup, all of it in supply, in which every region can be reached', () => {
    const state = createCampaign(world);
    const seen = new Set([Object.keys(scenario.regions)[0]!]);
    for (const id of seen) for (const next of Object.keys(scenario.regions[id]!.neighbors)) seen.add(next);
    expect(seen.size).toBe(Object.keys(scenario.regions).length);
    for (const side of scenario.sides) {
      const supplied = suppliedRegions(state, world, side);
      const cut = state.units.filter((unit) => unit.side === side && !supplied.has(unit.region));
      expect(cut.map((unit) => unit.region)).toEqual([]);
    }
  });

  it('has minor nations that are named and still train something to hold the line with', () => {
    for (const [nation, types] of Object.entries(minorNations)) {
      expect(text).toHaveProperty([`nation.${nation}`]);
      expect(types).toContain('infantry');
    }
    const minor = Object.values(scenario.regions).filter(({ nation, factories }) => factories && minorNations[nation!]);
    expect(minor.length).toBeGreaterThan(0);
    for (const { trains } of minor) expect(trains).toEqual(['infantry', 'artillery']);
  });

  it('gives every side air wings, each next to an army that holds the ground', () => {
    const state = createCampaign(world);
    for (const side of scenario.sides) {
      const wings = state.units.filter((unit) => unit.side === side && isWing(world, unit));
      expect(wings.length).toBeGreaterThan(0);
      for (const { region } of wings) {
        expect(armyIn(state, region).some((unit) => !isWing(world, unit))).toBe(true);
      }
    }
  });

  it('sends lend-lease to the USSR alone, from 1942 on', () => {
    for (const day of ['1941-06-22', '1941-12-31', '1942-01-01', '1944-08-01']) {
      for (const side of scenario.sides) {
        if (side === 'ussr' && day >= '1942') expect(aidFor(world, side, day).guns).toBeGreaterThan(0);
        else expect(aidFor(world, side, day)).toEqual({});
      }
    }
  });

  it('gives every side work for its factories, and names for what they make', () => {
    const state = createCampaign(world);
    for (const id of lineIds(world)) expect(text).toHaveProperty([`line.${id}`]);
    for (const id of campaignRules.industry.resources) expect(text).toHaveProperty([`resource.${id}`]);
    for (const side of scenario.sides) {
      const lines = Object.values(state.industry[side]!.lines);
      expect(lines.reduce((sum, { factories }) => sum + factories, 0)).toBe(factoriesOf(state, world, side));
      for (const { own, need } of Object.values(resourcesOf(state, world, side))) expect(own).toBeGreaterThan(need / 3);
    }
  });

  it('puts troops only where armies are, and holders only on enemy ground', () => {
    for (const region of Object.keys(scenario.armies)) expect(scenario.regions).toHaveProperty(region);
    for (const { home, holder } of Object.values(scenario.regions)) expect(holder).not.toBe(home);
  });
});

describe.each(all)('random play of %s', (_, { scenario, world }) => {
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
    const types = Object.keys(world.rules.battle.unitTypes);
    for (let i = 0; i < ticks && !state.winner; i++) {
      const { side, region } = pick(state.units);
      const mine = armyIn(state, region).filter((unit) => unit.side === side && pick([0, 1, 1]));
      const unitIds = mine.map(({ id }) => id);
      const next = pick(Object.keys(scenario.regions[region]!.neighbors));
      const city = pick(regions);
      const unitType = pick(types);
      const orders: Order[] = [
        { type: 'move', unitIds, to: pick([next, next, pick(regions)]) },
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
      if (areEnemies(state, state.owners[unit.region]!, unit.side)) fail(`${unit.id} stands on enemy ground`);
      const { hp, org, dug, covered } = unit;
      if (!(hp > 0 && hp <= 10 && org >= 0 && org <= 100 && dug >= 0 && covered >= 0)) fail(`${unit.id} is broken`);
    }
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
});

describe('the computer in the real campaigns', () => {
  it('takes Moscow from an opponent that only waits', () => {
    expect(playCampaign(worldOf('barbarossa'), 1, { idle: ['ussr'] }).state.winner).toBe('germany');
  }, 20_000);

  it.each(all)('reaches an end of %s against itself, and not at once', (_, { world }) => {
    const played = [1, 2, 3].map((seed) => playCampaign(world, seed * 7919 + 1));
    expect(played.filter(({ state }) => state.winner).length).toBeGreaterThanOrEqual(2);
    for (const { state } of played) expect(state.tick).toBeGreaterThan(200);
    // Speed 5 needs a tick to take a few milliseconds. This leaves room for a slow machine.
    for (const { slowest } of played) expect(slowest).toBeLessThan(150);
  }, 30_000);
});
