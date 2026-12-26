import { describe, expect, it } from 'vitest';
import type { Point } from '../../core/hex';
import { spreadOver, type Room } from './spread';

const STEP = 100;
/** Land from 0 to `right` and `bottom`, apart from where `water` says so. */
function landOf(right: number, bottom: number, water: (at: Point) => boolean = () => false): Room {
  const has = (at: Point): boolean => at.x >= 0 && at.y >= 0 && at.x < right && at.y < bottom && !water(at);
  const points: Point[] = [];
  for (let y = STEP / 2; y < bottom; y += STEP) for (let x = STEP / 2; x < right; x += STEP) if (has({ x, y })) points.push({ x, y });
  return { points, step: STEP, has };
}

describe('a name that is repeated over a very large country', () => {
  it('comes once in each field, and lies on the land from end to end', () => {
    const land = landOf(7600, 2600);
    const spots = spreadOver(land, 700, 70);
    expect(spots).toHaveLength(18);
    for (const { x, y } of spots) for (const side of [-1, 1]) expect(land.has({ x: x + side * 350, y: y + side * 35 })).toBe(true);
  });

  it('keeps away from a sea in the middle of it', () => {
    const sea = ({ x }: Point): boolean => x > 800 && x < 1000;
    for (const { x } of spreadOver(landOf(3800, 1300, sea), 700, 70)) expect(x + 350 <= 800 || x - 350 >= 1000).toBe(true);
  });

  it('is left out where there is too little land, and where it does not fit', () => {
    expect(spreadOver(landOf(500, 500), 100, 50)).toEqual([]);
    expect(spreadOver(landOf(900, 1300), 1000, 70)).toEqual([]);
    expect(spreadOver(landOf(0, 0), 100, 50)).toEqual([]);
  });

  it('never stands next to itself', () => {
    // The land is on both sides of the line between two fields, so both would put their names close to it.
    for (const width of [255, 700]) {
      const spots = spreadOver(landOf(3800, 1300, ({ x }) => x < 800 || x > 1800), width, 70);
      expect(spots.length).toBeGreaterThan(0);
      for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.abs(a.x - b.x) > Math.max(width * 1.3, 650) || Math.abs(a.y - b.y) > 475).toBe(true);
    }
  });
});
