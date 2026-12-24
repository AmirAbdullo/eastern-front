import { describe, expect, it } from 'vitest';
import {
  allHexes, DIRECTIONS, fromOffset, gridIndex, hexCorners, hexDistance, hexKey, hexToPoint,
  inGrid, neighbors, pointToHex, toOffset,
} from './hex';

const grid = { cols: 20, rows: 15 };

describe('hex math', () => {
  it('converts between offset and axial without loss', () => {
    for (let row = -3; row < 6; row++) {
      for (let col = -3; col < 6; col++) {
        expect(toOffset(fromOffset(col, row))).toEqual({ col, row });
      }
    }
  });

  it('has six different neighbors, all at distance 1', () => {
    const center = fromOffset(5, 5);
    const around = neighbors(center);
    expect(new Set(around.map(hexKey)).size).toBe(6);
    for (const hex of around) expect(hexDistance(center, hex)).toBe(1);
  });

  it('puts odd rows half a hex to the right', () => {
    const offsets = (col: number, row: number) =>
      neighbors(fromOffset(col, row)).map(toOffset).filter((o) => o.row === row + 1).map((o) => o.col).sort();
    expect(offsets(5, 4)).toEqual([4, 5]);
    expect(offsets(5, 5)).toEqual([5, 6]);
  });

  it('measures distance the same as counting steps outward', () => {
    const start = fromOffset(9, 7);
    const steps = new Map([[hexKey(start), 0]]);
    let ring = [start];
    for (let n = 1; ring.length > 0; n++) {
      ring = ring.flatMap(neighbors).filter((hex) => {
        if (!inGrid(grid, hex) || steps.has(hexKey(hex))) return false;
        steps.set(hexKey(hex), n);
        return true;
      });
    }
    for (const hex of allHexes(grid)) {
      expect(hexDistance(start, hex)).toBe(steps.get(hexKey(hex)));
      expect(hexDistance(hex, start)).toBe(steps.get(hexKey(hex)));
    }
  });

  it('knows the edges of the grid', () => {
    expect(inGrid(grid, fromOffset(0, 0))).toBe(true);
    expect(inGrid(grid, fromOffset(19, 14))).toBe(true);
    for (const [col, row] of [[-1, 0], [20, 0], [0, -1], [0, 15]] as const) {
      expect(inGrid(grid, fromOffset(col, row))).toBe(false);
    }
  });

  it('lists every hex once, in index order', () => {
    const hexes = allHexes(grid);
    expect(hexes).toHaveLength(300);
    hexes.forEach((hex, i) => expect(gridIndex(grid, hex)).toBe(i));
  });

  it('finds the hex under a point, from the center out to near each corner', () => {
    for (const hex of allHexes(grid)) {
      const center = hexToPoint(hex, 32);
      expect(pointToHex(center, 32)).toEqual(hex);
      for (const corner of hexCorners(center, 32 * 0.95)) expect(pointToHex(corner, 32)).toEqual(hex);
    }
  });

  it('matches each direction to the edge between corners i and i + 1', () => {
    const center = { x: 0, y: 0 };
    const corners = hexCorners(center, 32);
    DIRECTIONS.forEach((direction, i) => {
      const a = corners[i]!;
      const b = corners[(i + 1) % 6]!;
      const neighbor = hexToPoint(direction, 32);
      expect((a.x + b.x) / 2).toBeCloseTo(neighbor.x / 2);
      expect((a.y + b.y) / 2).toBeCloseTo(neighbor.y / 2);
    });
  });
});
