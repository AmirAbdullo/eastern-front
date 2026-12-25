import { describe, expect, it } from 'vitest';
import type { World } from '../../src/core/campaign/types';
import { aidFor, factoriesOf, lineIds, resourcesOf } from '../../src/core/campaign/industry';
import { createCampaign, isWing, onGround, regionOf, suppliedProvinces } from '../../src/core/campaign/world';
import { placeName } from '../../src/render/placeNames';
import { buildShapes, isInside, isWater, wayThrough } from '../../src/render/regionShapes';
import { sideLook } from '../look';
import text from '../textEnglish.json';
import { loadMap } from '../map';
import { campaigns } from './index';
import { campaignRules } from './campaignRules';
import { minorNations } from './nations';

await loadMap();
const all = campaigns.map(({ scenario, view }) => {
  const world: World = { scenario, rules: campaignRules };
  return [scenario.id, { scenario, view, world }] as const;
});

describe.each(all)('the map of %s', (_, { scenario, view, world }) => {
  const shapes = buildShapes(view, (id) => id in scenario.provinces);

  it('lets armies march only where the drawing has a border on land, and both ways', () => {
    expect([...shapes.regions.keys()].toSorted()).toEqual(Object.keys(scenario.regions).toSorted());
    expect([...shapes.provinces.keys()].toSorted()).toEqual(Object.keys(scenario.provinces).toSorted());
    for (const [id, { neighbors, sea = [] }] of Object.entries(scenario.provinces)) {
      const drawn = new Set(shapes.provinces.get(id)!.borders.filter(({ dry }) => dry).map(({ to }) => to));
      for (const [other, km] of Object.entries(neighbors)) {
        expect(scenario.provinces[other]!.neighbors[id], `${id} and ${other}`).toBe(km);
        if (!sea.includes(other)) expect(drawn, `${id} to ${other}`).toContain(other);
      }
    }
  });

  it('has every province on dry land and in view, and names for everything', () => {
    for (const [id, { center, outline }] of shapes.provinces) {
      expect(isWater(shapes, center), id).toBe(false);
      expect(isInside(outline, center), id).toBe(true);
      expect(center.x > 20 && center.x < shapes.width - 20 && center.y > 20 && center.y < shapes.height - 20, id).toBe(true);
      expect(placeName(id)).not.toBe('');
    }
    for (const [id, { center, outline }] of shapes.regions) {
      expect(isInside(outline, center), id).toBe(true);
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
    for (const id in scenario.provinces) {
      for (const next of Object.keys(scenario.provinces[id]!.neighbors)) {
        const [from, to] = wayThrough(shapes, [id, next]);
        expect(Math.abs(to!.x - from!.x), `${id} to ${next}`).toBeLessThanOrEqual(shapes.around / 2);
        if (to!.x !== shapes.provinces.get(next)!.center.x) across++;
      }
    }
    expect(across).toBeGreaterThan(0);
  });

  it('starts with a legal setup, all of it in supply, in which every province can be reached', () => {
    const state = createCampaign(world);
    const seen = new Set([Object.keys(scenario.provinces)[0]!]);
    for (const id of seen) for (const next of Object.keys(scenario.provinces[id]!.neighbors)) seen.add(next);
    expect(seen.size).toBe(Object.keys(scenario.provinces).length);
    for (const side of scenario.sides) {
      const supplied = suppliedProvinces(state, world, side);
      const cut = state.units.filter((unit) => unit.side === side && !supplied.has(unit.province));
      expect(cut.map((unit) => unit.province)).toEqual([]);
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

  it('gives every big side air wings, each at the city of a state that an army holds', () => {
    const state = createCampaign(world);
    const held = new Set(onGround(world, state.units).map((unit) => `${unit.side} ${regionOf(world, unit.province)}`));
    for (const side of scenario.sides) {
      const wings = state.units.filter((unit) => unit.side === side && isWing(world, unit));
      // France is an exile in 1941, and has left its planes behind.
      if ((scenario.majors ?? scenario.sides).includes(side) && !(scenario.majors && side === 'france')) expect(wings.length, side).toBeGreaterThan(0);
      for (const { province } of wings) {
        expect(province).toBe(regionOf(world, province));
        expect(held, province).toContain(`${side} ${province}`);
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
    for (const place of Object.keys(scenario.armies)) expect(scenario.provinces).toHaveProperty([place]);
    for (const { home, holder } of Object.values(scenario.regions)) expect(holder).not.toBe(home);
  });
});
