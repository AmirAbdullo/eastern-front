import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { applyCampaignAction } from '../../src/core/campaign/actions';
import { attackTargets, marchReach } from '../../src/core/campaign/march';
import type { CampaignAction, CampaignState, World } from '../../src/core/campaign/types';
import { aidFor, armyIn, createCampaign, dayOf, fitsIn, isWing, suppliedRegions, trainingProblem } from '../../src/core/campaign/world';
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
        id, neighbors.filter((other) => !sea.includes(other)).toSorted(),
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
    for (const id of seen) for (const next of scenario.regions[id]!.neighbors) seen.add(next);
    expect(seen.size).toBe(Object.keys(scenario.regions).length);
    for (const side of scenario.sides) {
      const supplied = suppliedRegions(state.owners, world, side);
      const cut = state.units.filter((unit) => unit.side === side && !supplied.has(unit.region));
      expect(cut.map((unit) => unit.region)).toEqual([]);
    }
  });

  it('has minor nations that are named and still train something to hold the line with', () => {
    for (const [nation, types] of Object.entries(minorNations)) {
      expect(text).toHaveProperty([`nation.${nation}`]);
      expect(types).toContain('infantry');
    }
    const minor = Object.values(scenario.regions).filter(({ nation, output }) => output && minorNations[nation!]);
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
    for (let turn = 1; turn <= 50; turn++) {
      const year = new Date(dayOf(world, turn)).getUTCFullYear();
      for (const side of scenario.sides) {
        if (side === 'ussr' && year >= 1942) expect(aidFor(world, side, turn)).toBeGreaterThan(0);
        else expect(aidFor(world, side, turn)).toBe(0);
      }
    }
  });

  it('puts troops only where armies are, and holders only on enemy ground', () => {
    for (const region of Object.keys(scenario.armies)) expect(scenario.regions).toHaveProperty(region);
    for (const { home, holder } of Object.values(scenario.regions)) expect(holder).not.toBe(home);
  });
});

describe.each(all)('random play of %s', (_, { scenario, world }) => {
  function playRandomly(seed: number, steps: number): CampaignState {
    let state = createCampaign(world, seed);
    let dice = seed;
    const pick = <T>(items: readonly T[]): T => {
      const roll = nextRandom(dice);
      dice = roll.seed;
      return items[Math.floor(roll.value * items.length)]!;
    };
    const types = Object.keys(world.rules.battle.unitTypes);
    for (let i = 0; i < steps && !state.winner; i++) {
      const side = state.activeSide;
      const options: CampaignAction[] = [{ type: 'endTurn' }];
      const mine = state.units.filter((unit) => unit.side === side && unit.movesLeft > 0);
      if (mine.length > 0) {
        const { region } = pick(mine);
        const group = armyIn(state, region).filter((unit) => unit.movesLeft > 0 && pick([0, 1, 1]));
        const unitIds = group.map((unit) => unit.id);
        const stops = [...marchReach(state, world, group).values()].filter((s) => s.canStop && s.cost > 0);
        if (stops.length > 0) options.push({ type: 'march', unitIds, to: pick(stops).region });
        const targets = attackTargets(state, world, group);
        if (targets.length > 0) options.push({ type: 'attack', unitIds, region: pick(targets) });
      }
      const region = pick(Object.keys(scenario.regions));
      const unitType = pick(types);
      if (!trainingProblem(state, world, side, region, unitType)) options.push({ type: 'train', region, unitType });
      const action = pick([...options.slice(1), ...options.slice(1), ...options]);
      state = applyCampaignAction(state, world, action).state;
      check(state, action);
    }
    return state;
  }

  function check(state: CampaignState, action: CampaignAction): void {
    const fail = (problem: string) => {
      throw new Error(`${problem} after ${JSON.stringify(action)}`);
    };
    for (const unit of state.units) {
      if (state.owners[unit.region] !== unit.side) fail(`${unit.id} stands on enemy ground`);
      if (!(unit.hp > 0 && unit.hp <= 10 && Number.isInteger(unit.hp)) || unit.movesLeft < 0) fail(`${unit.id} is broken`);
    }
    for (const region of new Set(state.units.map((unit) => unit.region))) {
      if (!fitsIn(world, armyIn(state, region))) fail(`The army in ${region} is too big`);
    }
    if (new Set(state.units.map((unit) => unit.id)).size !== state.units.length) fail('Two units share an id');
    if (Object.values(state.points).some((points) => points < 0)) fail('Points below zero');
  }

  it('never break the rules', () => {
    for (let seed = 1; seed <= 4; seed++) playRandomly(seed, 500);
  }, 20_000);

  it('play out the same from the same seed', () => {
    expect(playRandomly(3, 300)).toEqual(playRandomly(3, 300));
  });
});

describe('the computer in the real campaigns', () => {
  it('takes Moscow from an opponent that only waits', () => {
    const wait = () => ({ type: 'endTurn' }) as const;
    const { state } = playCampaign(worldOf('barbarossa'), 1, { ussr: wait }, 40);
    expect(state.winner).toBe('germany');
  }, 20_000);

  it.each(all)('reaches an end of %s against itself, and not at once', (_, { world }) => {
    const played = [1, 2, 3].map((seed) => playCampaign(world, seed * 7919 + 1).state);
    expect(played.filter((state) => state.winner).length).toBeGreaterThanOrEqual(2);
    for (const { turn } of played) expect(turn).toBeGreaterThan(3);
  }, 30_000);
});
