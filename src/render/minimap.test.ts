import { describe, expect, it } from 'vitest';
import { fitted, piecesOf, seenPart } from './minimap';

const map = { width: 1000, height: 500 };

describe('the small map', () => {
  it('has all of the map in its room, in the middle and in the right shape', () => {
    expect(fitted(map, { width: 200, height: 200 })).toEqual({ x: 0, y: 50, width: 200, height: 100, scale: 0.2 });
    expect(fitted(map, { width: 200, height: 50 })).toEqual({ x: 50, y: 0, width: 100, height: 50, scale: 0.1 });
  });

  it('knows which part of the map shows', () => {
    const toMap = ({ x, y }: { x: number; y: number }) => ({ x: x / 2 + 100, y: y / 2 + 50 });
    expect(seenPart({ size: { width: 400, height: 200 }, toMap })).toEqual({ x: 100, y: 50, width: 200, height: 100 });
  });

  it('shows two pieces when the view goes over the edge of the world', () => {
    const seen = { x: 900, y: 100, width: 300, height: 200 };
    expect(piecesOf(seen, map, 1000)).toEqual([{ x: 900, y: 100, width: 100, height: 200 }, { x: 0, y: 100, width: 200, height: 200 }]);
    expect(piecesOf({ ...seen, x: -100 }, map, 1000)).toEqual([{ x: 0, y: 100, width: 200, height: 200 }, { x: 900, y: 100, width: 100, height: 200 }]);
    expect(piecesOf(seen, map, null)).toEqual([{ x: 900, y: 100, width: 100, height: 200 }]);
  });
});
