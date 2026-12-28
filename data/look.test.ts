import { describe, expect, it } from 'vitest';
import { campaigns } from './campaigns';
import { kitOf } from './equipment';
import { roundels, sideLook, tankSigns, terrainLook, unitLook } from './look';
import { countries } from './flags';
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
    for (const nation of [...countries, 'nowhere']) {
      const { rifle, gun, tank, plane } = kitOf(nation);
      for (const id of [rifle, gun, tank, plane]) expect(texts).toHaveProperty([`equipment.${id}`]);
    }
  });

  it('has roundels and signs only for countries that exist', () => {
    // Vichy flies the flag of France, so it has none of its own.
    for (const nation of [...Object.keys(roundels), ...Object.keys(tankSigns)]) expect([...countries, 'vichy']).toContain(nation);
    for (const nation of ['germany', 'ussr', 'uk', 'usa', 'france', 'italy', 'japan', 'poland']) expect(roundels).toHaveProperty(nation);
    for (const layers of [...Object.values(roundels).map((roundel) => roundel.layers), ...Object.values(tankSigns)]) {
      expect(layers.length).toBeGreaterThan(0);
      for (const { size, color, thick = 0 } of layers) {
        expect(size).toBeLessThanOrEqual(1);
        expect(thick).toBeLessThan(size);
        expect(color).toMatch(/^#[0-9a-f]{6}$/);
      }
      // Something is left of it where it is small.
      expect(layers.some(({ fine }) => !fine)).toBe(true);
    }
  });

  it('gives Germany the Balkenkreuz: straight black bars with white along them and open ends', () => {
    for (const layers of [roundels.germany!.layers, tankSigns.germany!]) {
      expect(new Set(layers.map(({ shape, size }) => `${shape} ${size}`))).toEqual(new Set(['cross 1']));
      const [white, black] = layers.slice(-2);
      expect(black!.thick).toBe(0.25);
      expect(white!.thick).toBe(0.5);
      expect(contrastWithWhite(black!.color)).toBeGreaterThan(12);
      expect(contrastWithWhite(white!.color)).toBeLessThan(1.5);
    }
  });

  it('knows no forbidden signs, and leaves out the countries that had nothing else', () => {
    const shapes = Object.values(roundels).flatMap(({ layers }) => layers.map(({ shape }) => shape));
    expect(['disc', 'square', 'checks', 'cross', 'saltire', 'star']).toEqual(expect.arrayContaining(shapes));
    // Finland had a swastika until 1945 and gets the rings of afterward.
    expect(roundels.finland!.layers.every(({ shape }) => shape === 'disc')).toBe(true);
    for (const nation of ['latvia', 'spain']) expect(roundels).not.toHaveProperty(nation);
    expect(roundels.italy!.layers.every(({ shape }) => shape === 'disc')).toBe(true);
  });

  it('keeps white text readable on every side color', () => {
    for (const { color } of Object.values(sideLook)) expect(contrastWithWhite(color)).toBeGreaterThan(4.5);
  });
});
