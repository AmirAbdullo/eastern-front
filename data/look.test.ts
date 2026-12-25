import { describe, expect, it } from 'vitest';
import { campaigns } from './campaigns';
import { kitOf } from './equipment';
import { sideLook, terrainLook, unitLook } from './look';
import { flags } from './flags';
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

  it('has a color for every side', () => {
    for (const { scenario } of campaigns) {
      for (const side of scenario.sides) expect(sideLook).toHaveProperty(side);
    }
  });

  it('has a name for the equipment of every country', () => {
    for (const nation of [...Object.keys(flags), 'nowhere']) {
      const { rifle, gun, tank, plane } = kitOf(nation);
      for (const id of [rifle, gun, tank, plane]) expect(texts).toHaveProperty([`equipment.${id}`]);
    }
  });

  it('keeps white text readable on every side color', () => {
    for (const { color } of Object.values(sideLook)) expect(contrastWithWhite(color)).toBeGreaterThan(4.5);
  });
});
