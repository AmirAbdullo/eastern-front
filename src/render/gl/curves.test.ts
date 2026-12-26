import { describe, expect, it } from 'vitest';
import type { Point } from '../../core/hex';
import { evenly, rounded, softened } from './curves';

/** The hardest turn of a line, in degrees. */
const turnOf = (line: readonly Point[]): number => Math.max(...line.slice(2).map((c, i) => {
  const [a, b] = [line[i]!, line[i + 1]!];
  const [one, two] = [Math.atan2(b.y - a.y, b.x - a.x), Math.atan2(c.y - b.y, c.x - b.x)];
  return Math.abs(Math.atan2(Math.sin(two - one), Math.cos(two - one))) * (180 / Math.PI);
}));
/** How far a point is from a line. */
const farFrom = ({ x, y }: Point, line: readonly Point[]): number => Math.min(...line.slice(1).map((b, i) => {
  const a = line[i]!;
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const share = Math.min(Math.max(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0), 1);
  return Math.hypot(x - a.x - dx * share, y - a.y - dy * share);
}));

describe('lines without corners', () => {
  const corner: Point[] = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 30 }];

  it('have points at even distances, and end where they did', () => {
    const points = evenly(corner, 1.5);
    expect([points[0], points.at(-1)]).toEqual([corner[0], corner[3]]);
    expect(points).toHaveLength(34);
    expect(evenly([corner[0]!, corner[0]!], 1.5)).toEqual([corner[0], corner[0]]);
  });

  it('turn slowly, and stay close to where they were', () => {
    const points = rounded(corner);
    expect(turnOf(corner)).toBeCloseTo(90);
    expect(turnOf(points)).toBeLessThan(30);
    expect([points[0], points.at(-1)]).toEqual([corner[0], corner[3]]);
    expect(Math.max(...points.map((point) => farFrom(point, corner)))).toBeLessThan(1);
  });

  it('are round at their first point too when they end there', () => {
    const points = rounded([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }, { x: 0, y: 0 }]);
    expect(points.at(-1)!.x).toBeCloseTo(points[0]!.x);
    expect(points.at(-1)!.y).toBeCloseTo(points[0]!.y);
    expect(turnOf([...points, points[1]!])).toBeLessThan(30);
  });

  it('go on without a corner in a line that is known', () => {
    const [one, two] = [evenly(corner.slice(0, 2), 1), evenly(corner.slice(2), 1)];
    const [a, b] = [softened(one, 3, [], two.slice(1, 4)), softened(two, 3, one.slice(-4, -1))];
    expect(a.at(-1)!.x).toBeCloseTo(b[0]!.x);
    expect(a.at(-1)!.y).toBeCloseTo(b[0]!.y);
    expect(turnOf([...a, ...b.slice(1)])).toBeLessThan(30);
  });
});
