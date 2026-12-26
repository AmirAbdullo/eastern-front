import { describe, expect, it } from 'vitest';
import { campaigns, tutorial } from './campaigns';
import { bands, mapColorOf, mapColors, occupied, oklab, palette, seaRamp, seaStops, seasonAt, zoomLook, zooms, type ZoomLook } from './mapLook';
import { climateAt, CLIMATE_OFFSET, CLIMATE_RANGE, yearlyAt } from './map/climate';
import { growth } from '../src/render/gl/shaders/land';

const scenarios = [...campaigns, tutorial].map(({ scenario }) => scenario);
const LARGE = ['germany', 'ussr', 'uk', 'usa', 'france', 'italy', 'japan', 'china'];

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

/**
 * Whom a holder can meet once it has taken land of a neighbor: everybody around that land. The large ones can take whole
 * countries. Others that hold foreign land when a campaign begins get no farther than one more region.
 */
const meetings: readonly (readonly [holder: string, other: string])[] = (() => {
  const around = (side: string): string[] => neighbors.flatMap(([a, b]) => (a === side ? [b] : b === side ? [a] : []));
  const pairs = new Set(LARGE.flatMap((holder) => around(holder).flatMap(around).map((other) => `${holder} ${other}`)));
  for (const { provinces, regions } of scenarios) {
    const holderOf = (region: string): string => regions[region]!.holder ?? regions[region]!.home;
    const beside = new Map<string, Set<string>>(Object.keys(regions).map((region) => [region, new Set()]));
    for (const { region, neighbors: near, sea = [] } of Object.values(provinces)) for (const to of Object.keys(near)) if (!sea.includes(to)) beside.get(region)!.add(provinces[to]!.region);
    const holders = new Set(Object.values(regions).flatMap(({ home, holder = home }) => (holder === home ? [] : [holder])));
    for (const [taken, near] of beside) {
      const sides = [holderOf(taken), ...[...near].map(holderOf)];
      for (const holder of sides) if (holders.has(holder)) for (const other of sides) pairs.add(`${holder} ${other}`);
    }
  }
  return [...pairs].map((pair) => pair.split(' ') as [string, string]).filter(([a, b]) => a !== b);
})();

/** How far two countries are apart on the same land, right at their border (OKLab x 100). The land itself cancels out. */
function apart(a: string, b: string, { edge, edgePull }: Pick<ZoomLook, 'edge' | 'edgePull'>): number {
  const [p, q] = [oklab(mapColorOf(a)), oklab(mapColorOf(b))];
  return 100 * edge * Math.hypot((p[0] - q[0]) * edgePull, p[1] - q[1], p[2] - q[2]);
}

const tooClose = (pairs: readonly (readonly [string, string])[], zoom: Pick<ZoomLook, 'edge' | 'edgePull'>, least: number): string[] =>
  pairs.filter(([a, b]) => apart(a, b, zoom) < least).map(([a, b]) => `${a} and ${b}: ${apart(a, b, zoom).toFixed(1)}`);

type Lab = readonly [light: number, a: number, b: number];

/** On what kinds of land countries meet, how white it is, and how much of it is wood. */
const grounds: Readonly<Record<string, readonly [color: string, white: number, woods: number]>> = {
  'fields of July': [palette.fields.summer, 0, 0], 'fields of October': [palette.fields.autumn, 0, 0], 'woods of July': [palette.broadleaf.summer, 0, 1],
  'firs in frost': [palette.conifer.snow, 1, 1], desert: [palette.sand.summer, 0, 0], snow: [palette.fields.snow, 1, 0],
};

/** What gl/shaders/land.ts makes of a red that is so light that it would be pink. */
function noPink([light, a, b]: Lab): Lab {
  const step = (from: number, to: number, x: number): number => {
    const share = Math.min(Math.max((x - from) / (to - from), 0), 1);
    return share * share * (3 - 2 * share);
  };
  const strong = Math.max(Math.hypot(a, b), 0.0001);
  const excess = Math.max(strong - 0.028 + 0.016 * step(0.6, 0.78, light) - 1.35 * Math.max(0.575 - light, 0), 0) * step(0.5, 0.8, a / strong);
  const cut = (0.85 * excess) / strong;
  return [light - excess, a * (1 - cut), b * (1 - cut * (b > 0 ? 0.4 : 1))];
}

/** The color of a country right at its border, as gl/shaders/land.ts mixes it. On land that is somebody else's by right, with the stripes in it, as the eye mixes them from afar. */
function atBorder(side: string, home: string, [ground, white, woods]: (typeof grounds)[string], zoom: ZoomLook): Lab {
  const [own, country, theirs] = [oklab(ground), oklab(mapColorOf(side)), oklab(mapColorOf(home))];
  const pull = zoom.edgePull + (bands.onPale - zoom.edgePull) * (ground === palette.sand.summer ? 1 : white);
  const [fromLight, fromColor] = bands.underCrowns.map((share) => 1 - share * woods * (1 - white)) as [number, number];
  const lies = home === side ? 0 : (occupied.wide / occupied.apart) * (white ? 0.44 : 1) * (1 - occupied.clear);
  const light = (own[0] + (country[0] - own[0]) * pull) * fromLight;
  const color = (i: 1 | 2): number => {
    const plain = (own[i] * 0.2 + country[i] * zoom.edge) * fromColor;
    return plain + (own[i] * 0.5 + theirs[i] * Math.max(zoom.inside, 0.6) - plain) * lies * occupied.share;
  };
  return noPink([white ? light + (theirs[0] - light) * 0.45 * lies : light - occupied.step * lies, color(1), color(2)]);
}

/** A slope away from the sun has about 0.6 of the light, and that is its cube root in OKLab. */
const shaded = (color: Lab): Lab => color.map((part) => part * Math.cbrt(0.6)) as [number, number, number];

/** Crowns that let `through` so much of the ground cover half of a wood, and they are the same for everybody. */
const underTrees = (color: Lab, crown: string): Lab => {
  const [hides, leaves] = [0.5 * (1 - bands.through), oklab(crown)];
  return color.map((part, i) => (i === 0 ? part : part * bands.betweenTrees) * (1 - hides) + leaves[i]! * hides) as [number, number, number];
};

const far = (a: Lab, b: Lab): number => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('colors of the land', () => {
  it('has woods far darker than the open land around them, in every season', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter', 'snow'] as const) {
      const light = (biome: keyof typeof palette): number => 100 * oklab(palette[biome][season])[0];
      expect(light('fields') - light('conifer'), season).toBeGreaterThan(15);
      expect(light('steppe') - light('conifer'), season).toBeGreaterThan(15);
    }
  });

  it('has green summers and brown autumns', () => {
    for (const biome of ['fields', 'steppe', 'broadleaf'] as const) {
      const [summer, autumn] = [oklab(palette[biome].summer), oklab(palette[biome].autumn)];
      expect(summer[1], biome).toBeLessThan(-0.03);
      expect(autumn[1], biome).toBeGreaterThan(0.01);
      expect(far(summer, autumn), biome).toBeGreaterThan(6);
    }
  });

  it('has white and cool snow, and frost on the woods of January', () => {
    for (const biome of ['fields', 'steppe', 'scrub', 'tundra'] as const) {
      const [light, , yellow] = oklab(palette[biome].snow);
      expect(light, biome).toBeGreaterThan(0.88);
      expect(yellow, biome).toBeLessThan(0);
    }
    expect(100 * (oklab(palette.conifer.snow)[0] - oklab(palette.conifer.summer)[0])).toBeGreaterThan(20);
  });
});

describe('colors of countries on the map', () => {
  it('are there for every side', () => {
    for (const side of new Set(scenarios.flatMap(({ sides }) => sides))) expect(mapColors[side], side).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('are 8 or more apart for all neighbors, at every zoom', () => {
    expect(neighbors.length).toBeGreaterThan(80);
    for (const zoom of zooms) expect(tooClose(neighbors, zoom, 8), `scale ${zoom.scale}`).toEqual([]);
  });

  it('are still 8 or more apart on snow, on sand and between trees', () => {
    for (const zoom of zooms) for (const [name, ground] of Object.entries(grounds)) {
      const close = neighbors.map(([a, b]) => [a, b, far(atBorder(a, a, ground, zoom), atBorder(b, b, ground, zoom))] as const).filter(([, , apart]) => apart < 8);
      expect(close, `${name}, scale ${zoom.scale}`).toEqual([]);
    }
  });

  it('are 8 or more apart for every holder and everybody around the land that it can take, also on a shaded slope and under trees', () => {
    expect(meetings.length).toBeGreaterThan(150);
    for (const zoom of zooms) for (const [name, ground] of Object.entries(grounds)) {
      const close = [...neighbors, ...meetings].flatMap(([a, b]) => {
        const [p, q] = [atBorder(a, a, ground, zoom), atBorder(b, b, ground, zoom)];
        const crown = ground[1] ? palette.conifer.snow : palette.broadleaf.summer;
        const least = Math.min(far(shaded(p), shaded(q)), ground[2] ? far(underTrees(p, crown), underTrees(q, crown)) : Infinity);
        return least < 8 ? [`${a} and ${b}: ${least.toFixed(1)}`] : [];
      });
      expect(close, `${name}, scale ${zoom.scale}`).toEqual([]);
    }
  });

  it('are 8 or more apart where one of the large countries holds land of another one, up to the front between them', () => {
    const large = ['germany', 'ussr', 'uk', 'france', 'italy', 'japan', 'china'];
    for (const zoom of zooms) for (const [name, ground] of Object.entries(grounds)) {
      const close = large.flatMap((holder) => large.filter((home) => home !== holder).map((home) => [holder, home, far(atBorder(holder, home, ground, zoom), atBorder(home, home, ground, zoom))] as const));
      expect(close.filter(([, , apart]) => apart < 8), `${name}, scale ${zoom.scale}`).toEqual([]);
    }
  });

  it('are never pink: a red or a magenta is deep', () => {
    for (const [side, color] of Object.entries(mapColors)) {
      const [light, a, b] = oklab(color);
      const hue = Math.atan2(b, a) * (180 / Math.PI);
      if (hue > -60 && hue < 50) expect(light, side).toBeLessThan(0.58);
    }
  });

  it('differ in light as well for Germany and the USSR, for people who cannot tell their hues apart', () => {
    expect(oklab(mapColorOf('ussr'))[0] - oklab(mapColorOf('germany'))[0]).toBeGreaterThan(0.08);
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
      expect(near.reach).toBeGreaterThanOrEqual(far.reach);
    }
  });
});

describe('the seasons', () => {
  type Place = readonly [lon: number, lat: number, meters: number];

  const yearOf = ([lon, lat, meters]: Place) => {
    const degrees = (day: number): number => climateAt(lon, lat, meters, ((day - 1) % 365) + 1).degrees;
    const all = Array.from({ length: 365 }, (_, i) => degrees(i + 1));
    const [warmest, coldest] = [Math.max(...all), Math.min(...all)];
    return { degrees, warmest, coldest, on: (day: number) => seasonAt(degrees(day), warmest, coldest, degrees(day + 1) > degrees(day) ? 1 : 0) };
  };
  /** What shows most at a place on a day of the year. */
  const mostOf = (place: Place, day: number): string => Object.entries(yearOf(place).on(day)).sort((a, b) => b[1] - a[1])[0]![0];

  it.each<[name: string, place: Place, ...seasons: string[]]>([
    ['Kiev', [30.5, 50.45, 150], 'winter', 'spring', 'summer', 'autumn'], ['Berlin', [13.4, 52.5, 40], 'winter', 'spring', 'summer', 'autumn'],
    ['Moscow', [37.6, 55.75, 155], 'winter', 'winter', 'summer', 'autumn'], ['Singapore', [103.8, 1.35, 10], 'summer', 'summer', 'summer', 'summer'],
  ])('come to %s in January, April, July and October', (_, place, ...seasons) => {
    expect([15, 105, 196, 288].map((day) => mostOf(place, day))).toEqual(seasons);
  });

  it('are greener in spring than they are colorful in autumn, when both days are as warm', () => {
    const [spring, autumn] = [1, 0].map((rising) => seasonAt(5, 19, -6, rising));
    expect(spring!.winter).toBeLessThan(0.05);
    expect(autumn!.winter).toBeGreaterThan(0.2);
  });

  it('leave no autumn leaves on the trees in the middle of a mild winter, and turn around south of the equator', () => {
    for (const place of [[0, 51.5, 20], [2.3, 48.9, 40], [12.5, 41.9, 30]] as const) expect(mostOf(place, 28)).toBe('winter');
    expect([mostOf([151, -33.9, 10], 15), mostOf([151, -33.9, 10], 210)]).toEqual(['summer', 'winter']);
  });

  it('add up to one', () => {
    for (const lat of [-40, 0, 45, 60, 72]) for (let day = 1; day <= 365; day += 9) {
      const all = Object.values(yearOf([30, lat, 300]).on(day));
      expect(all.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 9);
      expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
    }
  });

  it('come to the south first, and to the mountains last', () => {
    const firstSummer = (lat: number, meters: number): number => Array.from({ length: 200 }, (_, i) => i + 20).find((day) => mostOf([31, lat, meters], day) === 'summer')!;
    expect(firstSummer(46, 50)).toBeLessThan(firstSummer(52, 50));
    expect(firstSummer(46, 50)).toBeLessThan(firstSummer(46, 900));
  });

  it('are the same in the shader', () => {
    // These two functions read as JavaScript once the types are gone, and the one with four results gives a list.
    const bodyOf = (name: string): string =>
      new RegExp(`(?:float|vec4) ${name}\\(.*\\) \\{\\n([\\s\\S]*?)\\n\\}`).exec(growth)![1]!.replace(/float (\w+ =)/g, 'const $1').replace('vec4(', 'list(');
    const smoothstep = (a: number, b: number, x: number): number => {
      const share = Math.min(Math.max((x - a) / (b - a), 0), 1);
      return share * share * (3 - 2 * share);
    };
    const math = { smoothstep, cos: Math.cos, sin: Math.sin, abs: Math.abs, min: Math.min, max: Math.max, sign: Math.sign, list: (...all: number[]) => all };
    const run = (name: string, values: Record<string, unknown>): unknown => {
      const all = { ...math, ...values };
      return new Function(...Object.keys(all), bodyOf(name))(...Object.values(all));
    };
    for (const place of [[30.5, 50.45, 150], [37.6, 55.75, 155], [2.3, 48.9, 40], [151, -33.9, 10], [10, 46.5, 2200]] as const) {
      const { degrees, warmest, on } = yearOf(place);
      const climate = { g: (yearlyAt([place[0], place[1]]).swing + CLIMATE_OFFSET) / CLIMATE_RANGE };
      for (const day of [15, 80, 110, 140, 260, 290, 320]) {
        expect(run('warmestAt', { climate, degrees: degrees(day), day })).toBeCloseTo(warmest, 1);
        const { spring, summer, autumn, winter } = on(day);
        const drawn = run('seasonsAt', { climate, degrees: degrees(day), warmest, day }) as number[];
        for (const [i, share] of [spring, summer, autumn, winter].entries()) expect(drawn[i], `latitude ${place[1]}, day ${day}, ${i}`).toBeCloseTo(share, 1);
      }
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

  it('gives the shallow North Sea another color than its deep north, and coasts something dark to stand out from', () => {
    const lightAt = (depth: number): number => oklab(at(0, Math.round(Math.sqrt(depth / 11000) * (width - 1))))[0] * 100;
    expect(lightAt(25) - lightAt(300)).toBeGreaterThan(10);
    expect(lightAt(25)).toBeLessThan(45);
  });

  it('is only another one for warm seas where they are shallow', () => {
    expect(at(1, 0)).not.toBe(at(0, 0));
    expect(at(1, width - 1)).toBe(at(0, width - 1));
  });
});
