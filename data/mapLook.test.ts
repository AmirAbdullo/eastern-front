import { describe, expect, it } from 'vitest';
import { campaigns, tutorial } from './campaigns';
import { mapColorOf, mapColors, oklab, seaRamp, seaStops, zoomLook, zooms, type ZoomLook } from './mapLook';

const scenarios = [...campaigns, tutorial].map(({ scenario }) => scenario);

/** Pairs of countries with a common border on land or across a strait, by who holds the land and by whose it is by right: that shows as stripes. */
const neighbors: readonly (readonly [string, string])[] = (() => {
  const pairs = new Set<string>();
  for (const { provinces, regions } of scenarios) {
    const sidesOf = (id: string): string[] => {
      const { home, holder = home } = regions[provinces[id]!.region]!;
      return [holder, home];
    };
    for (const [id, { neighbors: near, sea = [], strait = [] }] of Object.entries(provinces)) {
      for (const to of Object.keys(near)) {
        if (sea.includes(to) && !strait.includes(to)) continue;
        for (const a of sidesOf(id)) for (const b of sidesOf(to)) if (a < b) pairs.add(`${a} ${b}`);
      }
    }
  }
  return [...pairs].map((pair) => pair.split(' ') as [string, string]);
})();

/** How far two countries are apart on the same land, right at their border (OKLab x 100). The land itself cancels out. */
function apart(a: string, b: string, { edge, edgePull }: Pick<ZoomLook, 'edge' | 'edgePull'>): number {
  const [p, q] = [oklab(mapColorOf(a)), oklab(mapColorOf(b))];
  return 100 * edge * Math.hypot((p[0] - q[0]) * edgePull, p[1] - q[1], p[2] - q[2]);
}

const tooClose = (pairs: readonly (readonly [string, string])[], zoom: Pick<ZoomLook, 'edge' | 'edgePull'>, least: number): string[] =>
  pairs.filter(([a, b]) => apart(a, b, zoom) < least).map(([a, b]) => `${a} and ${b}: ${apart(a, b, zoom).toFixed(1)}`);

describe('colors of countries on the map', () => {
  it('are there for every side', () => {
    for (const side of new Set(scenarios.flatMap(({ sides }) => sides))) expect(mapColors[side], side).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('are 8 or more apart for all neighbors, at every zoom', () => {
    expect(neighbors.length).toBeGreaterThan(80);
    for (const zoom of zooms) expect(tooClose(neighbors, zoom, 8), `scale ${zoom.scale}`).toEqual([]);
  });

  it('stay apart from each other for the large countries, which end up as neighbors of anybody', () => {
    const large = ['germany', 'ussr', 'uk', 'usa', 'france', 'italy', 'japan', 'china'];
    const pairs = large.flatMap((a, i) => large.slice(i + 1).map((b) => [a, b] as const));
    for (const zoom of zooms) expect(tooClose(pairs, zoom, 8), `scale ${zoom.scale}`).toEqual([]);
  });
});

describe('oklab', () => {
  it('has white at 1, black at 0, and no color in grays', () => {
    for (const [color, light] of [['#ffffff', 1], ['#000000', 0], ['#808080', 0.6]] as const) {
      const [l, a, b] = oklab(color);
      expect(l).toBeCloseTo(light, 2);
      expect(Math.hypot(a, b)).toBeLessThan(0.001);
    }
  });

  it('gives the published numbers for red', () => {
    const red = oklab('#ff0000');
    for (const [i, part] of [0.628, 0.2249, 0.1258].entries()) expect(red[i]).toBeCloseTo(part, 3);
  });
});

describe('what shows at a zoom', () => {
  it('is what the table says at its zooms, and the last one beyond them', () => {
    for (const zoom of zooms) for (const [key, value] of Object.entries(zoom)) expect(zoomLook(zoom.scale)[key as keyof ZoomLook]).toBeCloseTo(value, 9);
    expect(zoomLook(0.01)).toEqual(zooms[0]);
    expect(zoomLook(9)).toEqual(zooms.at(-1));
  });

  it('shows more of the land and wider borders the closer it gets', () => {
    const scales = Array.from({ length: 60 }, (_, i) => 0.1 * 1.07 ** i);
    for (const [i, scale] of scales.entries()) {
      if (i === 0) continue;
      const [far, near] = [zoomLook(scales[i - 1]!), zoomLook(scale)];
      expect(near.inside).toBeLessThanOrEqual(far.inside);
      expect(near.band).toBeGreaterThanOrEqual(far.band);
    }
  });
});

describe('the ramp of the sea', () => {
  const { width, pixels } = seaRamp();
  const at = (row: number, x: number): string => `#${[0, 1, 2].map((i) => pixels[(row * width + x) * 4 + i]!.toString(16).padStart(2, '0')).join('')}`;

  it('begins at the beach and gets darker with every step', () => {
    expect(at(0, 0)).toBe(seaStops[0]![1]);
    for (const row of [0, 1]) for (let x = 1; x < width; x++) expect(oklab(at(row, x))[0]).toBeLessThanOrEqual(oklab(at(row, x - 1))[0]);
  });

  it('keeps the shelf and the deep sea apart', () => {
    const lightAt = (depth: number): number => oklab(at(0, Math.round(Math.sqrt(depth / 11000) * (width - 1))))[0] * 100;
    expect(lightAt(60) - lightAt(5000)).toBeGreaterThan(15);
  });

  it('is only another one for warm seas where they are shallow', () => {
    expect(at(1, 0)).not.toBe(at(0, 0));
    expect(at(1, width - 1)).toBe(at(0, width - 1));
  });
});
