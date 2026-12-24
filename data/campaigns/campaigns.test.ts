import { describe, expect, it } from 'vitest';
import { playCampaign, world } from '../../scripts/campaigns';
import { applyCampaignAction } from '../../src/core/campaign/actions';
import { attackTargets, marchReach } from '../../src/core/campaign/march';
import type { CampaignAction, CampaignState } from '../../src/core/campaign/types';
import { armyIn, createCampaign, trainingProblem } from '../../src/core/campaign/world';
import { nextRandom } from '../../src/core/random';
import { buildShapes, isWater, landNeighbors } from '../../src/render/regionShapes';
import { sideLook } from '../look';
import text from '../textEnglish.json';
import * as geography from './geography';

const { scenario } = world;

describe('the campaign map', () => {
  const shapes = buildShapes(geography);

  it('has the same regions and neighbors as the drawing', () => {
    const drawn = Object.fromEntries(landNeighbors(shapes));
    const played = Object.fromEntries(
      Object.entries(scenario.regions).map(([id, { neighbors }]) => [id, neighbors.toSorted()]),
    );
    expect(played).toEqual(drawn);
  });

  it('has every region on dry land, and names for everything', () => {
    for (const [id, { center }] of shapes.regions) {
      expect(isWater(shapes, center), id).toBe(false);
      expect(text).toHaveProperty([`region.${id}`]);
    }
    expect(text).toHaveProperty([`campaign.${scenario.id}`]);
    for (const side of scenario.sides) {
      expect(sideLook).toHaveProperty(side);
      expect(text).toHaveProperty([`side.${side}`]);
    }
  });

  it('starts with a legal setup in which every region can be reached', () => {
    expect(() => createCampaign(world)).not.toThrow();
    const seen = new Set([scenario.goals.germany!]);
    for (const id of seen) for (const next of scenario.regions[id]!.neighbors) seen.add(next);
    expect(seen.size).toBe(Object.keys(scenario.regions).length);
  });
});

describe('random campaigns', () => {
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
    const counts = new Map<string, number>();
    for (const unit of state.units) {
      counts.set(unit.region, (counts.get(unit.region) ?? 0) + 1);
      if (state.owners[unit.region] !== unit.side) fail(`${unit.id} stands on enemy ground`);
      if (!(unit.hp > 0 && unit.hp <= 10 && Number.isInteger(unit.hp)) || unit.movesLeft < 0) fail(`${unit.id} is broken`);
    }
    if (Math.max(0, ...counts.values()) > world.rules.stackLimit) fail('An army is too big');
    if (new Set(state.units.map((unit) => unit.id)).size !== state.units.length) fail('Two units share an id');
    if (Object.values(state.points).some((points) => points < 0)) fail('Points below zero');
  }

  it('never break the rules', () => {
    for (let seed = 1; seed <= 8; seed++) playRandomly(seed, 600);
  }, 20_000);

  it('play out the same from the same seed', () => {
    expect(playRandomly(3, 300)).toEqual(playRandomly(3, 300));
  });
});

describe('the computer in the real campaign', () => {
  it('takes Moscow from an opponent that only waits', () => {
    const wait = () => ({ type: 'endTurn' }) as const;
    const { state } = playCampaign(1, { ussr: wait }, 40);
    expect(state.winner).toBe('germany');
  }, 20_000);

  it('reaches an end against itself, and not at once', () => {
    const played = [1, 2, 3].map((seed) => playCampaign(seed * 7919 + 1).state);
    expect(played.filter((state) => state.winner).length).toBeGreaterThanOrEqual(2);
    for (const { turn } of played) expect(turn).toBeGreaterThan(3);
  }, 30_000);
});
