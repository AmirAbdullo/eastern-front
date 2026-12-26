import { describe, expect, it } from 'vitest';
import { soften } from './soften';

describe('drawn lines', () => {
  it('rounds corners a little and leaves straight lines alone', () => {
    const line = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const soft = soften(line);
    expect(soft).toContainEqual({ x: 50, y: 0 });
    expect(soft).toHaveLength(4 * 3 + 1);
    for (const { x, y } of soft) expect(x >= 0 && y >= 0 && x <= 100 && y <= 100).toBe(true);
  });
});
