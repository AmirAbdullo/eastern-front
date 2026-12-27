import { afterEach, expect, it, vi } from 'vitest';
import { keepMode, keptMode, mapModes, nextMode } from './mapMode';
import { hasText } from '../text';

afterEach(() => vi.unstubAllGlobals());

it('goes through all map modes and starts again, both ways', () => {
  expect(nextMode('political')).toBe('terrain');
  expect(nextMode('naval')).toBe('political');
  expect(nextMode('political', -1)).toBe('naval');
  let [there, back] = [mapModes[0] as (typeof mapModes)[number], mapModes[0] as (typeof mapModes)[number]];
  const seen = mapModes.map(() => (there = nextMode(there)));
  expect(new Set(seen).size).toBe(mapModes.length);
  for (const _ of mapModes) back = nextMode(back, -1);
  expect([there, back]).toEqual(['political', 'political']);
});

it('has a name and an explanation for each', () => {
  for (const mode of mapModes) {
    for (const key of [`mapMode.${mode}`, `tooltip.mapMode.${mode}`, `tooltip.mapMode.${mode}.text`]) expect(hasText(key), key).toBe(true);
  }
});

it('remembers the mode, and starts with the political one when nothing sensible is stored', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
  expect(keptMode()).toBe('political');
  keepMode('supply');
  expect(keptMode()).toBe('supply');
  for (const key of kept.keys()) kept.set(key, 'nonsense');
  expect(keptMode()).toBe('political');
});

it('does without a storage', () => {
  const refuse = () => { throw new Error('blocked'); };
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
  expect(() => keepMode('air')).not.toThrow();
  expect(keptMode()).toBe('political');
});
