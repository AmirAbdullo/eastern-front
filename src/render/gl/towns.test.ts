import { describe, expect, it } from 'vitest';
import { project } from '../../../data/map/projection';
import type { Place } from '../../../data/map/scenery';
import type { Point } from '../../core/hex';
import { boxes } from './sceneryAtlas';
import { depthIn, harborOf, housesOf, townOf, worksFor, worksOf } from './towns';

const placeAt = (lon: number, lat: number, size: Place['size'] = 3): Place => {
  const [x, y] = project([lon, lat]);
  return { at: { x, y }, size, turn: 30 };
};
const everywhere = (): boolean => true;
const town = townOf(placeAt(13.4, 52.5), { x: 0, y: 0 });

describe('towns', () => {
  it('are always built the same', () => {
    expect(housesOf(townOf(placeAt(13.4, 52.5), { x: 0, y: 0 }), everywhere)).toEqual(housesOf(town, everywhere));
  });

  it('move with the origin of their map', () => {
    const moved = townOf(placeAt(13.4, 52.5), { x: 1000, y: 500 });
    expect(moved.at).toEqual({ x: town.at.x - 1000, y: town.at.y - 500 });
    expect(housesOf(moved, everywhere)).toHaveLength(housesOf(town, everywhere).length);
  });

  it('have more houses the larger they are, inside of their edge, with pictures that exist', () => {
    let before = 0;
    for (const size of [0, 1, 2, 3, 4, 5] as const) {
      const next = townOf(placeAt(13.4, 52.5, size), { x: 0, y: 0 });
      const houses = housesOf(next, everywhere);
      expect(houses.length).toBeGreaterThan(before);
      before = houses.length;
      for (const { at, kind, picture, late } of houses) {
        expect(depthIn(next, at)).toBeGreaterThan(-0.3);
        expect(boxes[kind][picture]).toBeDefined();
        expect(late).toBeGreaterThanOrEqual(0);
        expect(late).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keep free what is not theirs', () => {
    const isWest = ({ x }: Point): boolean => x < town.at.x;
    const houses = housesOf(town, isWest);
    expect(houses.length).toBeGreaterThan(5);
    expect(houses.every(({ at }) => isWest(at))).toBe(true);
  });

  it('look different in other parts of the world', () => {
    const landmark = (lon: number, lat: number) => new Set(housesOf(townOf(placeAt(lon, lat), { x: 0, y: 0 }), everywhere).map(({ kind }) => kind));
    expect(landmark(13.4, 52.5)).toContain('church');
    expect(landmark(37.6, 55.7)).toContain('onion');
    expect(landmark(31.2, 30)).toContain('dome');
    expect(landmark(139.7, 35.7)).not.toContain('church');
  });
});

describe('industry', () => {
  it('grows with the factories', () => {
    expect([0, 1, 3, 4, 9, 20].map(worksFor)).toEqual([0, 1, 1, 2, 3, 4]);
  });

  it('stands outside of the town and apart', () => {
    const works = worksOf(town, 4, everywhere);
    expect(works).toHaveLength(4);
    for (const { at } of works) expect(depthIn(town, at)).toBeLessThan(0);
    expect(worksOf(town, 4, () => false)).toEqual([]);
  });

  it('turns harbors toward the water', () => {
    const { x, y } = town.at;
    expect([{ x: x + 9, y }, { x, y: y + 9 }, { x: x - 9, y }, { x, y: y - 9 }].map((coast) => harborOf(town, coast).picture)).toEqual([0, 1, 2, 3]);
  });
});
