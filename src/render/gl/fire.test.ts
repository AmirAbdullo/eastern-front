import { describe, expect, it } from 'vitest';
import type { Place } from '../../../data/map/scenery';
import type { Point } from '../../core/hex';
import { firesAlong, firesIn, heatFrom, KINDS, lightsOf, tend, waterNear } from './fire';
import { CATCH, DIE } from './shaders/fire';
import { LONGER } from './shaders/scenery';
import { finish } from './steps';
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

  it('is weaker around a battle that is only beginning or almost over', () => {
    const at = { x: 0, y: 0 };
    expect(heatFrom([{ at, reach: 20, strong: 0.25 }])(0, 0)).toBe(0.25);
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

  it('lie along the whole border and close to it, in groups with bare ground between them', () => {
    const fires = firesAlong(line);
    expect(fires.length).toBeGreaterThan(80);
    for (const { at } of fires) {
      const closest = Math.min(...line.slice(1).flatMap((b, i) => Array.from({ length: 200 }, (_, k) => {
        const a = line[i]!;
        return far(at, { x: a.x + ((b.x - a.x) * k) / 199, y: a.y + ((b.y - a.y) * k) / 199 });
      })));
      expect(closest).toBeLessThan(17);
    }
  });

  it('have all shapes and are from .4 to 1.6 as large as each other', () => {
    const fires = firesAlong([{ x: 0, y: 0 }, { x: 3000, y: 0 }]);
    expect(new Set(fires.map(({ kind }) => kind))).toEqual(new Set(Object.values(KINDS)));
    const sizes = fires.map(({ size }) => size);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(0.4);
    expect(Math.min(...sizes)).toBeLessThan(0.45);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1.6);
    expect(Math.max(...sizes)).toBeGreaterThan(1.5);
  });

  it('are few where nobody fights, and guns only fire where somebody does', () => {
    const fires = firesAlong([{ x: 0, y: 0 }, { x: 3000, y: 0 }]);
    const [calm, hot] = [0, 1].map((heat) => fires.filter(({ from, to }) => heat >= from && heat <= to)) as [typeof fires, typeof fires];
    expect(calm.length).toBeGreaterThan(0);
    expect(calm.length).toBeLessThan(hot.length / 10);
    expect(calm.some(({ kind }) => kind === KINDS.gun)).toBe(false);
  });

  it('thin out evenly when only the first ones have room', () => {
    const first = firesAlong([{ x: 0, y: 0 }, { x: 3000, y: 0 }]).filter(({ rank, kind, from }) => rank < 0.2 && kind !== KINDS.gun && from > 0);
    const apart = first.slice(1).map(({ at }, i) => far(at, first[i]!.at));
    // The first ones of all groups, which are the large ones
    expect(first.length).toBeGreaterThan(50);
    expect(Math.min(...first.map(({ size }) => size))).toBeGreaterThanOrEqual(1.1);
    expect(Math.max(...apart)).toBeLessThan(110);
  });

  it('stay inside of the province that is fought over, and the first one is at its town', () => {
    const outline = [[{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 90 }, { x: 0, y: 90 }]];
    const town = { x: 30, y: 30 };
    const fires = firesIn({ outline, center: { x: 60, y: 45 }, town });
    expect(fires.length).toBeGreaterThan(4);
    for (const { at: { x, y }, kind } of fires) {
      expect(x > 0 && x < 120 && y > 0 && y < 90).toBe(true);
      expect(kind).not.toBe(KINDS.gun);
    }
    expect(fires[0]!.rank).toBe(0);
    expect(far(fires[0]!.at, town)).toBeLessThan(10);
  });

  it('come to an end in a province that is as thin as a thread', () => {
    const outline = [[{ x: 0, y: 0 }, { x: 100, y: 99 }, { x: 100, y: 100 }]];
    expect(firesIn({ outline, center: { x: 0, y: 100 }, town: { x: 0, y: 100 } }).length).toBeLessThanOrEqual(10);
  });
});

describe('a battle in a fast war', () => {
  type Lit = { from: number; to: number };
  const lit = (one: Lit): Lit => ({ ...one });
  const wanted = new Map([['a', lit]]);
  const none = new Map<string, typeof lit>();
  /** As in the shader, without its curves */
  const strongAt = ({ from, to }: Lit, now: number): number => Math.min(Math.max((now - from) / CATCH, 0), 1) * Math.min(Math.max(1 - (now - to) / DIE, 0), 1);

  it('catches, burns down when it is over, and is forgotten', () => {
    const burning = new Map<string, Lit>();
    tend(burning, wanted, 5, false);
    const one = burning.get('a')!;
    expect([strongAt(one, 5), strongAt(one, 5 + CATCH), strongAt(one, 500)]).toEqual([0, 1, 1]);
    tend(burning, none, 10, false);
    expect(strongAt(one, 10)).toBe(1);
    expect(strongAt(one, 10.8)).toBeGreaterThan(0.3);
    expect(strongAt(one, 11.2)).toBe(0);
    tend(burning, none, 10.8, false);
    expect(burning.size).toBe(1);
    tend(burning, none, 11.2, false);
    expect(burning.size).toBe(0);
  });

  it('never jumps when it begins again at the same place while it burns down', () => {
    for (const again of [10.1, 10.5, 10.7, 11]) {
      const burning = new Map<string, Lit>();
      tend(burning, wanted, 5, false);
      tend(burning, none, 10, false);
      const before = strongAt(burning.get('a')!, again);
      tend(burning, wanted, again, false);
      expect(strongAt(burning.get('a')!, again)).toBeCloseTo(before);
      expect(strongAt(burning.get('a')!, again + CATCH)).toBe(1);
    }
  });

  it('burns at once and is gone at once when nothing on the map moves', () => {
    const burning = new Map<string, Lit>();
    tend(burning, wanted, 5, true);
    expect(strongAt(burning.get('a')!, 5)).toBe(1);
    tend(burning, none, 6, true);
    expect(burning.size).toBe(0);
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

  it('are never in the water, nor so close to it that they would shine on it', () => {
    // A bay from the right, almost up to the town, and an island in it
    const coast = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 497 }, { x: 502, y: 497 }, { x: 502, y: 507 }, { x: 1000, y: 507 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }];
    const island = [{ x: 505, y: 499 }, { x: 510, y: 499 }, { x: 510, y: 504 }, { x: 505, y: 504 }];
    const places = [town(5)];
    const isWet = finish(waterNear(places, [coast, island]));
    const at = places[0]!.at;
    expect([{ x: 495, y: 500 }, { x: 503.5, y: 500 }, { x: 507, y: 501 }, { x: 507, y: 510 }, { x: 501.8, y: 500 }].map((light) => isWet(light, at))).toEqual([false, true, false, false, true]);
    expect(lightsOf(places, isWet).length).toBeLessThan(lightsOf(places).length);
  });
});
