import { describe, expect, it } from 'vitest';
import { simulate } from './simulate';

describe('battles between two computer players', () => {
  // Illegal actions throw, so finishing at all also proves that the AI plays by the rules.
  const outcomes = simulate(0, 24);

  it('come to an end, and not at once', () => {
    expect(outcomes.filter((o) => o.winner === null).length).toBeLessThanOrEqual(1);
    for (const { turns } of outcomes) expect(turns).toBeGreaterThan(3);
  });

  it('can be won by either side', () => {
    const wins = (side: string) => outcomes.filter((o) => o.winner === side).length;
    expect(wins('germany')).toBeGreaterThanOrEqual(4);
    expect(wins('ussr')).toBeGreaterThanOrEqual(4);
  });

  it('do not all go the same way', () => {
    expect(new Set(outcomes.map((o) => o.turns)).size).toBeGreaterThan(3);
  });
});
