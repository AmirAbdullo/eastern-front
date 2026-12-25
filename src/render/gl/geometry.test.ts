import { describe, expect, it } from 'vitest';
import { loadMap } from '../../../data/map';
import type { Point } from '../../core/hex';
import { buildShapes } from '../regionShapes';
import { chain, fillGeometry, landOf, ribbons, showRibbons, soften, someRibbons } from './geometry';

const square = (x: number, y: number, size: number): Point[] => [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }];

/** How much ground the triangles cover. */
function areaOf({ attributes, indexBuffer }: ReturnType<typeof fillGeometry>): number {
  const [points, corners] = [attributes.aPosition!.buffer.data, indexBuffer.data];
  let area = 0;
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [corners[i]! * 3, corners[i + 1]! * 3, corners[i + 2]! * 3];
    area += Math.abs((points[b]! - points[a]!) * (points[c + 1]! - points[a + 1]!) - (points[c]! - points[a]!) * (points[b + 1]! - points[a + 1]!)) / 2;
  }
  return area;
}

describe('the land as triangles', () => {
  it('leaves out a sea that lies inside of the land', () => {
    const lands = landOf([square(0, 0, 100), square(30, 30, 20).toReversed(), square(200, 0, 10)]);
    expect(lands.map((rings) => rings.length)).toEqual([2, 1]);
    expect(areaOf(fillGeometry(lands.map((rings) => ({ rings, value: 0 }))))).toBeCloseTo(100 * 100 - 20 * 20 + 10 * 10);
  });

  it('fills a region with an enclave and both of its parts', () => {
    expect(areaOf(fillGeometry([{ rings: [square(0, 0, 10), square(4, 4, 2), square(20, 0, 5)], value: 3 }]))).toBeCloseTo(100 - 4 + 25);
  });

  it('fills every province and state of the world', async () => {
    await loadMap();
    const { provinces, regions } = buildShapes();
    const holes = [...provinces, ...regions].filter(([, { outline }]) => {
      const inside = Math.abs(outline.reduce((sum, ring) => sum + ring.reduce((part, { x, y }, i) => {
        const next = ring[i + 1] ?? ring[0]!;
        return part + (x * next.y - next.x * y) / 2;
      }, 0), 0));
      return Math.abs(areaOf(fillGeometry([{ rings: outline, value: 1 }])) - inside) > inside * 0.03;
    });
    expect(holes.map(([id]) => id)).toEqual([]);
  });

  it('rounds corners a little and leaves straight lines alone', () => {
    const line = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const soft = soften(line);
    expect(soft).toContainEqual({ x: 50, y: 0 });
    expect(soft).toHaveLength(4 * 3 + 1);
    for (const { x, y } of soft) expect(x >= 0 && y >= 0 && x <= 100 && y <= 100).toBe(true);
  });
});

describe('lines as ribbons', () => {
  const [a, b, c, d] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 1 }, { x: 10, y: 9 }];

  it('joins borders to one line, straight on where three meet', () => {
    const lines = chain([[d, b], [c, b], [a, b]]);
    expect(lines.map((line) => line.length).toSorted()).toEqual([2, 3]);
    expect([[a, b, c], [c, b, a]]).toContainEqual(lines.find((line) => line.length === 3));
  });

  it('does not turn lines around when their sides matter', () => {
    expect(chain([[b, c], [b, a]], false)).toHaveLength(2);
    expect(chain([[b, c], [a, b]], false)).toEqual([[a, b, c]]);
  });

  it('shows only the lines that were chosen, also when there are none', () => {
    const all = ribbons([{ points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] }, { points: [{ x: 0, y: 9 }, { x: 5, y: 9 }, { x: 9, y: 9 }] }]);
    const some = someRibbons(all);
    showRibbons(some, all, [1]);
    expect([...some.indexBuffer.data].every((corner) => corner >= 4)).toBe(true);
    expect(some.indexBuffer.data).toHaveLength(12);
    showRibbons(some, all, []);
    expect([...some.indexBuffer.data]).toEqual([0, 0, 0]);
  });
});
