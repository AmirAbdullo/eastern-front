import { describe, expect, it } from 'vitest';
import type { Place } from '../../../data/map/scenery';
import type { Point } from '../../core/hex';
import { firesAlong, firesIn, heatFrom, lightsOf } from './fire';
import { LONGER } from './shaders/scenery';
import { townOf } from './towns';

const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('the heat of a front', () => {
  it('is full where a battle is, fades with the distance, and is nothing without one', () => {
    const heat = heatFrom([{ at: { x: 100, y: 100 }, reach: 20 }]);
    expect(heat(100, 100)).toBe(1);
    expect(heat(120, 100)).toBe(1);
    expect(heat(150, 100)).toBeGreaterThan(heat(170, 100));
    expect(heat(400, 100)).toBe(0);
    expect(heatFrom([])(100, 100)).toBe(0);
  });

  it('is that of the closest battle and not the sum of all', () => {
    const at = { x: 0, y: 0 };
    expect(heatFrom([{ at, reach: 20 }, { at, reach: 20 }])(50, 0)).toBe(heatFrom([{ at, reach: 20 }])(50, 0));
  });
});

describe('single fires', () => {
  const line = [{ x: 0, y: 0 }, { x: 300, y: 40 }, { x: 310, y: 420 }];

  it('are always the same along the same border, so they do not jump when another border moves', () => {
    expect(firesAlong(line)).toEqual(firesAlong(line));
  });

  it('lie along the whole border and close to it', () => {
    const fires = firesAlong(line);
    expect(fires.length).toBeGreaterThan(60);
    for (const { at } of fires) {
      const closest = Math.min(...line.slice(1).flatMap((b, i) => Array.from({ length: 200 }, (_, k) => {
        const a = line[i]!;
        return far(at, { x: a.x + ((b.x - a.x) * k) / 199, y: a.y + ((b.y - a.y) * k) / 199 });
      })));
      expect(closest).toBeLessThan(17);
    }
  });

  it('thin out evenly when only the first ones have room', () => {
    const first = firesAlong([{ x: 0, y: 0 }, { x: 3000, y: 0 }]).filter(({ rank }) => rank < 0.2);
    const apart = first.slice(1).map(({ at }, i) => far(at, first[i]!.at));
    expect(first.length).toBeGreaterThan(50);
    expect(Math.max(...apart)).toBeLessThan(110);
  });

  it('stay inside of the province that is fought over, with the large ones first', () => {
    const outline = [[{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 60 }, { x: 0, y: 60 }]];
    const fires = firesIn({ outline, center: { x: 40, y: 30 } });
    expect(fires).toHaveLength(16);
    for (const { at: { x, y } } of fires) expect(x > 0 && x < 80 && y > 0 && y < 60).toBe(true);
    expect(fires[0]!.rank).toBe(0);
    expect(fires[0]!.size).toBeGreaterThan(fires.at(-1)!.size);
  });

  it('come to an end in a province that is as thin as a thread', () => {
    const outline = [[{ x: 0, y: 0 }, { x: 100, y: 99 }, { x: 100, y: 100 }]];
    expect(firesIn({ outline, center: { x: 0, y: 100 } }).length).toBeLessThanOrEqual(16);
  });
});

describe('the lights of towns', () => {
  const town = (size: Place['size']): Place => ({ at: { x: 500, y: 500 }, size, turn: 30 }) as Place;

  it('are more in a large town than in a small one, and show from farther away', () => {
    const [village, city] = [lightsOf([town(0)]), lightsOf([town(5)])];
    expect(village.length).toBeLessThan(5);
    expect(city.length).toBeGreaterThan(20);
    expect(city[0]!.from).toBeLessThan(village[0]!.from);
  });

  it('are bright in the middle and weaker at the edge, and lie where the houses are', () => {
    for (const size of [0, 1, 2, 3, 4, 5] as const) {
      const lights = lightsOf([town(size)]);
      expect(lights[0]!.at).toEqual({ x: 500, y: 500 });
      expect(lights[0]!.bright).toBeGreaterThan(lights.at(-1)!.bright);
      const { reach } = townOf(town(size), { x: 0, y: 0 });
      const most = Math.max(...lights.map(({ at }) => far(at, lights[0]!.at)));
      expect(most).toBeLessThan(reach * LONGER);
      expect(most).toBeGreaterThan(reach * 0.4);
    }
  });
});
