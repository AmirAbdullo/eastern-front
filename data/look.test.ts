import { describe, expect, it } from 'vitest';
import { createCampaign } from '../src/core/campaign/world';
import { campaigns } from './campaigns';
import { campaignRules } from './campaigns/campaignRules';
import { kitOf } from './equipment';
import { nationLook, sideLook, terrainLook, unitLook } from './look';
import { ruleset } from './ruleset';
import texts from './textEnglish.json' with { type: 'json' };

/** Contrast of white text on a color, as WCAG counts it. */
function contrastWithWhite(color: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

describe('looks', () => {
  it('has one for everything in the rules', () => {
    expect(Object.keys(unitLook).toSorted()).toEqual(Object.keys(ruleset.unitTypes).toSorted());
    expect(Object.keys(terrainLook).toSorted()).toEqual(Object.keys(ruleset.terrain).toSorted());
  });

  it('has a color for every side and a flag for every country with troops', () => {
    for (const { scenario } of campaigns) {
      for (const side of scenario.sides) expect(sideLook).toHaveProperty(side);
      const { units } = createCampaign({ scenario, rules: campaignRules });
      for (const { nation } of units) expect(nationLook).toHaveProperty(nation);
      // A city trains units of the country it is in.
      const homes = Object.values(scenario.regions).filter(({ factories }) => factories).map((region) => region.nation ?? region.home);
      for (const nation of homes) expect(nationLook).toHaveProperty(nation!);
    }
  });

  it('has a name for the equipment of every country', () => {
    for (const nation of [...Object.keys(nationLook), 'nowhere']) {
      const { rifle, gun, tank, plane } = kitOf(nation);
      for (const id of [rifle, gun, tank, plane]) expect(texts).toHaveProperty([`equipment.${id}`]);
    }
  });

  it('keeps white text readable on every side color', () => {
    for (const { color } of Object.values(sideLook)) expect(contrastWithWhite(color)).toBeGreaterThan(4.5);
  });

  it('gives every flag plain hex colors', () => {
    for (const [, ...colors] of Object.values(nationLook)) {
      expect(colors.length).toBeGreaterThan(0);
      for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
