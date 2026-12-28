import { describe, expect, it } from 'vitest';
import type { Support } from '../core/campaign/types';
import { wholeShares } from './ideas';

const lean = (democratic: number, fascist: number, communist: number, neutral: number): Support => ({ democratic, fascist, communist, neutral });
const sum = (shares: Support): number => Object.values(shares).reduce((all, one) => all + one, 0);

describe('whole shares', () => {
  it('add up to 100', () => {
    const shares = wholeShares(lean(25.9, 49.4, 7.9, 16.8), 50);
    expect(shares).toEqual(lean(26, 49, 8, 17));
    expect(wholeShares(lean(25, 49, 9, 17), 50)).toEqual(lean(25, 49, 9, 17));
    for (let i = 0; i < 400; i++) {
      const [a, b, c] = [(i * 7.31) % 45, (i * 3.77) % 25, (i * 1.93) % 20];
      expect(sum(wholeShares(lean(a, b, c, 100 - a - b - c), 50))).toBe(100);
    }
  });

  it('show no majority that is not there', () => {
    expect(wholeShares(lean(49.9, 30.05, 10.05, 10), 50).democratic).toBe(49);
    expect(wholeShares(lean(50, 30, 10, 10), 50).democratic).toBe(50);
  });
});
