import { describe, expect, it } from 'vitest';
import { sounds, type Curve, type Sound } from '../data/sounds';
import { riverCrossing } from '../data/battles/riverCrossing';
import { ruleset } from '../data/ruleset';
import { loudestMoment, peakOf } from './audio/dsp';
import { makeEffect, secondsOf, variantsOf, type EffectName } from './audio/effects';
import { ceilingCurve } from './audio/mixer';
import { tensionOf } from './audio/tension';
import { createBattle } from './core/battle';

const RATE = 32_000;
const names = Object.keys(sounds) as EffectName[];
const valuesOf = (curve: Curve): number[] =>
  typeof curve === 'number' ? [curve] : curve.map((point) => (typeof point === 'number' ? point : point[1]));

describe.each(names)('the sound %s', (name) => {
  const sound: Sound = sounds[name];

  it('is a recipe that can be followed', () => {
    for (const layer of sound.layers) {
      const pitches = [
        ...(layer.filters ?? []).flatMap(({ at }) => valuesOf(at)),
        ...(layer.from === 'tone' ? valuesOf(layer.pitch) : layer.from === 'body' ? layer.partials.map(([hertz]) => hertz) : []),
      ];
      // Pitches slide by ratio, which cannot start or end at 0.
      for (const hertz of pitches) expect(hertz).toBeGreaterThan(20);
      for (const hertz of pitches) expect(hertz).toBeLessThan(RATE / 2);
      expect(layer.volume).toBeGreaterThan(0);
      expect(layer.length).toBeGreaterThan(0.005);
      expect((layer.rise ?? 0) + (layer.hold ?? 0)).toBeLessThan(layer.length);
    }
    expect(secondsOf(sound)).toBeLessThan(8);
  });

  it('is as loud as it should be, without cracks', () => {
    const samples = makeEffect(name, 0, RATE);
    expect(peakOf(samples)).toBeLessThan(0.81);
    expect(Math.abs(loudestMoment(samples, RATE) - sound.loud)).toBeLessThan(1.5);
    expect(Math.abs(samples.reduce((sum, value) => sum + value, 0) / samples.length)).toBeLessThan(0.001);
    expect(Math.abs(samples[0]!)).toBeLessThan(0.001);
    expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001);
  });
});

describe('the sounds together', () => {
  it('are quiet for the interface, louder for a gun, and loudest for an explosion', () => {
    const loud = (name: EffectName) => sounds[name].loud;
    expect(loud('hover')).toBeLessThan(loud('click') - 10);
    expect(loud('click')).toBeLessThan(loud('rifle'));
    expect(loud('rifle')).toBeLessThan(loud('tankGun'));
    expect(loud('explosionFar')).toBeLessThan(loud('explosion') - 6);
    expect(Math.max(...names.map(loud))).toBe(loud('explosion'));
  });

  it('come in versions that differ', () => {
    for (const name of ['click', 'rifle', 'explosion'] as const) {
      expect(variantsOf(name)).toBeGreaterThan(2);
      expect(makeEffect(name, 0, RATE)).not.toEqual(makeEffect(name, 1, RATE));
      expect(makeEffect(name, 0, RATE)).toEqual(makeEffect(name, 0, RATE));
    }
  });

  it('can never be louder than the ceiling, however many there are', () => {
    const curve = ceilingCurve();
    expect(peakOf(curve)).toBeLessThan(10 ** (-1 / 20));
    curve.forEach((value, i) => i > 0 && expect(value).toBeGreaterThanOrEqual(curve[i - 1]!));
  });

  it('exist, wherever the game asks for one', () => {
    const known = new Set([...names, 'victory', 'defeat', 'battleWon', 'battleLost']);
    const files = import.meta.glob<string>(['./screens/*.ts', './render/**/*.ts', './sound.ts'], { query: '?raw', import: 'default', eager: true });
    const asked = Object.values(files).flatMap((text) => [...text.matchAll(/(?<![.\w])play\(([^{;]*?)(?:, \{|\);)/g)].flatMap(([, what]) => [...what!.matchAll(/'(\w+)'/g)].map(([, name]) => name!)));
    expect(asked.length).toBeGreaterThan(20);
    for (const name of asked) expect(known).toContain(name);
  });
});

describe('the tension of a battle', () => {
  const start = createBattle(riverCrossing, ruleset, 1);

  it('grows with losses and stays between 0 and 1', () => {
    const side = start.sides[0]!;
    const calm = tensionOf(start, ruleset, side);
    const bloody = tensionOf({ ...start, units: start.units.map((unit) => ({ ...unit, hp: Math.ceil(unit.hp / 3) })) }, ruleset, side);
    expect(calm).toBeGreaterThan(0);
    expect(bloody).toBeGreaterThan(calm + 0.3);
    expect(bloody).toBeLessThanOrEqual(1);
  });

  it('is gone when the battle is over', () => {
    expect(tensionOf({ ...start, victory: { side: start.sides[0]!, by: 'rout' } }, ruleset, null)).toBe(0);
  });
});
