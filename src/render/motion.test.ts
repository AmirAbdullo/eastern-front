import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let [reduced, kept] = [false, null as string | null];
let changed = (): void => {};
const page = { dataset: {} as Record<string, string> };

beforeEach(() => {
  [reduced, kept] = [false, null];
  vi.resetModules();
  vi.stubGlobal('document', { documentElement: page });
  vi.stubGlobal('matchMedia', () => ({ get matches() { return reduced; }, addEventListener: (_: string, listener: () => void) => (changed = listener) }));
  vi.stubGlobal('localStorage', { getItem: () => kept, setItem: (_: string, value: string) => (kept = value) });
});
afterEach(() => vi.unstubAllGlobals());

it('follows the computer until the player wants it another way', async () => {
  const { followMotion, motion, reducedMotion, setMotion, whenMotionChanges } = await import('./motion');
  followMotion();
  const heard = vi.fn();
  whenMotionChanges(heard);
  expect([motion(), reducedMotion(), page.dataset.motion]).toEqual(['system', false, 'full']);
  reduced = true;
  changed();
  expect([reducedMotion(), page.dataset.motion]).toEqual([true, 'reduced']);
  setMotion('full');
  expect([reducedMotion(), page.dataset.motion, kept]).toEqual([false, 'full', 'full']);
  reduced = false;
  setMotion('reduced');
  expect([reducedMotion(), page.dataset.motion, kept]).toEqual([true, 'reduced', 'reduced']);
  expect(heard).toHaveBeenCalledTimes(3);
});

it('remembers the choice, but nothing that it does not know', async () => {
  kept = 'reduced';
  expect((await import('./motion')).motion()).toBe('reduced');
  vi.resetModules();
  kept = 'sideways';
  expect((await import('./motion')).motion()).toBe('system');
  vi.resetModules();
  vi.stubGlobal('localStorage', undefined);
  const { motion, reducedMotion, setMotion } = await import('./motion');
  expect(motion()).toBe('system');
  setMotion('reduced');
  expect(reducedMotion()).toBe(true);
});
