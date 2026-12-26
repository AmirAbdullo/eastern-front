import { afterEach, expect, it, vi } from 'vitest';
import { whenDensityChanges } from './density';

afterEach(() => vi.unstubAllGlobals());

it('hears of every change, not only of the first one', () => {
  const asked: { query: string; change: () => void }[] = [];
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('matchMedia', (query: string) => ({ addEventListener: (_: string, change: () => void) => asked.push({ query, change }) }));
  const heard = vi.fn();
  whenDensityChanges(heard);
  for (const density of [2, 1.5]) {
    vi.stubGlobal('devicePixelRatio', density);
    asked.at(-1)!.change();
  }
  expect(heard).toHaveBeenCalledTimes(2);
  expect(asked.map(({ query }) => query)).toEqual(['(resolution: 1dppx)', '(resolution: 2dppx)', '(resolution: 1.5dppx)']);
});
