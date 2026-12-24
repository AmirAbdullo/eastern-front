import { describe, expect, it } from 'vitest';
import type { World } from '../../src/core/campaign/types';
import { aidFor, factoriesOf, lineIds, resourcesOf } from '../../src/core/campaign/industry';
import { armyIn, createCampaign, isWing, suppliedRegions } from '../../src/core/campaign/world';
import { buildShapes, isWater, landNeighbors, wayThrough } from '../../src/render/regionShapes';
import { sideLook } from '../look';
import text from '../textEnglish.json';
import { campaigns } from './index';
import { campaignRules } from './campaignRules';
import { minorNations } from './nations';

const all = campaigns.map(({ scenario, view, geography }) => {
  const world: World = { scenario, rules: campaignRules };
  return [scenario.id, { scenario, view, geography, world }] as const;
});

describe.each(all)('the map of %s', (_, { scenario, view, geography, world }) => {
  const shapes = buildShapes(geography, view, (id) => id in scenario.regions);

  it('has the same regions and neighbors as the drawing', () => {
    // Where there is only a narrow piece of sea between two regions that touch on the drawing, it counts as sea.
    const drawn = Object.fromEntries([...landNeighbors(shapes)].map(([id, near]) => [
      id, near.filter((other) => !scenario.regions[id]!.sea?.includes(other)),
    ]));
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

  it('draws the way to a neighbor as the short one, also across the edge', () => {
    if (shapes.around === null) return;
    let across = 0;
    for (const id in scenario.regions) {
      for (const next of Object.keys(scenario.regions[id]!.neighbors)) {
        const [from, to] = wayThrough(shapes, [id, next]);
        expect(Math.abs(to!.x - from!.x), `${id} to ${next}`).toBeLessThanOrEqual(shapes.around / 2);
        if (to!.x !== shapes.regions.get(next)!.center.x) across++;
      }
    }
    expect(across).toBeGreaterThan(0);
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

  it('gives every big side air wings, each next to an army that holds the ground', () => {
    const state = createCampaign(world);
    for (const side of scenario.sides) {
      const wings = state.units.filter((unit) => unit.side === side && isWing(world, unit));
      // France is an exile in 1941, and has left its planes behind.
      if ((scenario.majors ?? scenario.sides).includes(side) && !(scenario.majors && side === 'france')) expect(wings.length, side).toBeGreaterThan(0);
      for (const { region } of wings) {
        expect(armyIn(state, region).some((unit) => !isWing(world, unit))).toBe(true);
      }
    }
  });

  it('sends lend-lease to the USSR alone, from 1942 on', () => {
    for (const day of ['1941-06-22', '1941-12-31', '1942-01-01', '1944-08-01']) {
      for (const side of scenario.sides) {
        // What reached China over land has its own test below. From the earlier dates, America's focuses send the rest.
        if (scenario.majors && (side === 'china' || scenario.startDate < '1941')) continue;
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
      if (scenario.majors && !scenario.majors.includes(side)) continue;
      for (const [id, { own, need }] of Object.entries(resourcesOf(state, world, side))) {
        expect(own, `${id} for ${side}`).toBeGreaterThanOrEqual(need / 3);
      }
    }
  });

  it('puts troops only where armies are, and holders only on enemy ground', () => {
    for (const region of Object.keys(scenario.armies)) expect(scenario.regions).toHaveProperty(region);
    for (const { home, holder } of Object.values(scenario.regions)) expect(holder).not.toBe(home);
  });
});
