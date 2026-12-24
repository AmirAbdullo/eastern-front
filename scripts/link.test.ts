import { expect, it } from 'vitest';
import { simulate } from './link';

it('auto-resolve comes close to battles that are played', () => {
  const all = simulate(0, 60);
  const mean = (pick: (c: (typeof all)[number]) => number) => all.reduce((sum, c) => sum + pick(c), 0) / all.length;
  const loss = (kind: 'odds' | 'battle') => mean((c) => c[kind].own + c[kind].enemy);
  expect(Math.abs(mean((c) => c.odds.win) - mean((c) => Number(c.battle.won)))).toBeLessThan(0.2);
  expect(loss('odds') / loss('battle')).toBeGreaterThan(0.75);
  expect(loss('odds') / loss('battle')).toBeLessThan(1.35);
  expect(Math.max(...all.map(({ turns }) => turns))).toBeLessThanOrEqual(11);
}, 30_000);
