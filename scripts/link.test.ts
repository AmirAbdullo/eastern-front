import { expect, it } from 'vitest';
import { simulate } from './link';

it('battles left to the clock end much like battles on the hex map', () => {
  const all = simulate(0, 60);
  const mean = (pick: (c: (typeof all)[number]) => number) => all.reduce((sum, c) => sum + pick(c), 0) / all.length;
  expect(Math.abs(mean((c) => Number(c.auto.won)) - mean((c) => Number(c.battle.won)))).toBeLessThan(0.25);
  expect(Math.max(...all.map(({ turns }) => turns))).toBeLessThanOrEqual(11);
}, 30_000);
