import { beforeAll, describe, expect, it } from 'vitest';
import { loadMap } from '../../../data/map';
import { buildShapes, type River } from '../regionShapes';
import { packed, streamsOf, windingRivers } from './streams';

const river = (rank: number, source: boolean, ...line: [number, number][]): River => ({ rank, source, line: line.map(([x, y]) => ({ x, y })) });

/** All of it at once. */
function finish<T>(steps: Generator<void, T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

describe('how wide rivers are', () => {
  it('begins thin at the source, and goes on as wide as the piece before', () => {
    const [upper, brook, lower] = streamsOf([
      river(3, true, [0, 0], [500, 0]), river(6, true, [500, 300], [500, 0]), river(3, false, [500, 0], [1500, 0]),
    ]);
    expect(upper!.from).toBeLessThan(upper!.to / 3);
    expect(brook!.to).toBeLessThan(upper!.to);
    expect(lower!.from).toBe(upper!.to);
    expect(lower!.to).toBeGreaterThan(lower!.from);
  });

  it('survives rivers that run in a circle', () => {
    const ring = [river(2, false, [0, 0], [10, 0]), river(2, false, [10, 0], [0, 10]), river(2, false, [0, 10], [0, 0])];
    for (const { from, to } of streamsOf(ring)) expect(from).toBeLessThanOrEqual(to);
  });

  it('packs both widths into one number of a corner', () => {
    for (const one of [{ from: 0.31, to: 1.05 }, { from: 5.7, to: 5.77 }]) {
      const value = Math.fround(packed(one));
      // The same as `streamGlsl`
      expect((value % 1) * 8).toBeCloseTo(one.from, 2);
      expect(Math.abs(Math.floor(value) / 64 - one.to)).toBeLessThan(1 / 64);
    }
  });

  describe('on the map of the world', () => {
    let rivers: readonly River[];
    beforeAll(async () => {
      await loadMap();
      rivers = buildShapes().rivers;
    }, 60_000);

    it('never gets thinner on the way to the sea, and has no pieces of no width', () => {
      const streams = streamsOf(rivers);
      expect(streams).toHaveLength(rivers.length);
      for (const { from, to } of streams) {
        expect(from).toBeGreaterThan(0.1);
        expect(from).toBeLessThanOrEqual(to);
        expect(to).toBeLessThan(8);
      }
    });

    it('winds, but stays close to where it was, and pieces that met still meet', () => {
      const { width, height, provinces } = buildShapes();
      const ways = finish(windingRivers({ rivers, width, height }, streamsOf(rivers), [...provinces.values()].flatMap(({ borders }) => borders.filter(({ dry }) => dry).map(({ line }) => line))));
      expect(ways).toHaveLength(rivers.length);
      /** Where the ends went that were at the same place. */
      const ends = new Map<string, { x: number; y: number }[]>();
      ways.forEach((way, i) => {
        const { line } = rivers[i]!;
        for (const k of [0, -1]) {
          const [old, now] = [line.at(k)!, way.at(k)!];
          expect(Math.hypot(now.x - old.x, now.y - old.y)).toBeLessThan(2);
          const key = `${old.x} ${old.y}`;
          ends.set(key, [...(ends.get(key) ?? []), now]);
        }
      });
      const apart = [...ends.values()].flatMap(([first, ...others]) => others.map(({ x, y }) => Math.hypot(x - first!.x, y - first!.y)));
      expect(apart.length).toBeGreaterThan(100);
      expect(Math.max(...apart)).toBeLessThan(0.01);
    });
  });
});
