import { beforeAll, describe, expect, it } from 'vitest';
import { flowOf } from './flows';
import { loadMap, map } from './index';
import { decodeLine } from './lines';
import { project, type LonLat } from './projection';

interface Spot { readonly x: number; readonly y: number }

const spot = (at: LonLat): Spot => {
  const [x, y] = project(at);
  return { x, y };
};
const between = (one: Spot, other: Spot): number => Math.hypot(one.x - other.x, one.y - other.y);

describe('the way rivers flow', () => {
  let rivers: readonly (readonly Spot[])[];
  beforeAll(async () => {
    await loadMap();
    rivers = map!.rivers.map(([, text], i) => (flowOf(i).backward ? decodeLine(text).toReversed() : decodeLine(text)));
  });

  /** The points of all lines again and again, so that long straight stretches are not missed. */
  const fine = (line: readonly Spot[]): Spot[] => line.flatMap((to, i) => {
    const from = line[i - 1] ?? to;
    const steps = Math.max(Math.ceil(between(from, to) / 2), 1);
    return Array.from({ length: steps }, (_, k) => ({ x: from.x + ((to.x - from.x) * (k + 1)) / steps, y: from.y + ((to.y - from.y) * (k + 1)) / steps }));
  });

  /** What a boat without a motor sees: down the line that is closest, and on along the longest one that goes on from there. */
  function drift(start: LonLat): Spot[] {
    const lines = rivers.map(fine);
    const way: Spot[] = [];
    let at = spot(start);
    let near = 40;
    for (let i = 0; i < 60; i++) {
      const next = lines.flatMap((line) => {
        const closest = line.reduce((best, point, k) => (between(point, at) < between(line[best]!, at) ? k : best), 0);
        return between(line[closest]!, at) <= near ? [line.slice(closest + 1)] : [];
      }).toSorted((a, b) => b.length - a.length)[0];
      if (!next || next.length === 0) break;
      way.push(...next);
      at = next.at(-1)!;
      near = 4;
    }
    return way;
  }

  it('has a digit for every river', () => {
    // The one after the last has none.
    expect(map!.rivers.some((_, i) => flowOf(i).source)).toBe(true);
    expect(map!.rivers.some((_, i) => flowOf(i).backward)).toBe(true);
    expect(flowOf(map!.rivers.length)).toEqual({ backward: false, source: false });
  });

  it.each<[name: string, from: LonLat, over: readonly LonLat[], mouth: LonLat]>([
    ['Volga', [35.9, 56.9], [[49.1, 55.6], [44.6, 48.7]], [48, 46]],
    ['Dnieper', [32, 54.8], [[30.5, 50.4], [35.1, 48.4]], [32.5, 46.6]],
    ['Don', [39.1, 52], [[43.5, 48.7]], [39.4, 47.1]],
    // Its longest arm turns west at the delta.
    ['Lena', [108, 54], [[129.7, 62], [126.7, 72.3]], [122.7, 72.8]],
    ['Ob', [83.8, 53.3], [[73.4, 61.2]], [69, 66.7]],
    ['Rhine', [7.6, 47.6], [[7, 50.9]], [4.2, 51.9]],
    ['Danube', [10, 48.4], [[16.4, 48.2], [20.5, 44.8]], [29.5, 45.2]],
    ['Yenisei', [92.8, 56], [[90.2, 61.6]], [83.2, 70.1]],
    ['Vistula', [19.9, 50.05], [[21, 52.25]], [19, 54.35]],
    ['Elbe', [13.7, 51.05], [[11.6, 52.1]], [9.8, 53.5]],
    ['Nile', [32.5, 15.6], [[31.2, 30]], [31, 31]],
  ])('takes a boat on the %s to its mouth', (_, from, over, mouth) => {
    const way = drift(from);
    for (const city of over) expect(Math.min(...way.map((point) => between(point, spot(city))))).toBeLessThan(15);
    expect(between(way.at(-1)!, spot(mouth))).toBeLessThan(50);
  });
});
