import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing } from '../../data/map';
import drawing from '../../data/map/drawing.json';
import placesText from '../../data/map/places.json?raw';
import railsText from '../../data/map/rails.json?raw';
import { locate, project, UNIT, type LonLat } from '../../data/map/projection';
import { regionFacts } from '../../data/map/regions';
import { loadScenery, type Scenery } from '../../data/map/scenery';
import { HEIGHT, readShore, WIDTH, type Shore } from './paint/shore';
import { bigCities } from './places';
import { bridges, withoutRails } from './railways';

/* rails.json and places.json as they are, read the way the game reads them. */

type Spot = { readonly x: number; readonly y: number };

const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const spotOf = (place: LonLat): Spot => {
  const [x, y] = project(place);
  return { x, y };
};
const say = ({ x, y }: Spot) => locate(x, y).map((degrees) => degrees.toFixed(2)).join();
const toStretch = (at: Spot, a: Spot, b: Spot) => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.min(Math.max(((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0), 1);
  return Math.hypot(at.x - a.x - dx * t, at.y - a.y - dy * t);
};
/** Spots along a line, half a map unit apart. */
const along = (line: readonly Spot[]): Spot[] => line.slice(1).flatMap((to, i) => {
  const from = line[i]!;
  const count = Math.ceil(far(from, to) * 2) || 1;
  return Array.from({ length: count + 1 }, (_, k) => ({ x: from.x + ((to.x - from.x) * k) / count, y: from.y + ((to.y - from.y) * k) / count }));
});
const kmOf = (line: readonly Spot[]) => line.slice(1).reduce((sum, to, i) => {
  const from = line[i]!;
  return sum + far(from, to) * (111.2 / UNIT) * Math.cos((locate(0, (from.y + to.y) / 2)[1] * Math.PI) / 180);
}, 0);

let scenery: Scenery;
let shore: Shore;
/** Every end of a line, by where it is, with the lines that end there. */
const ends = new Map<string, { at: Spot; lines: Scenery['rails'][number][] }>();
const crossings = bridges.map(([from, to]) => [spotOf(from), spotOf(to)] as const);
const wet = (line: readonly Spot[]) => along(line).filter((at) => shore.waterAt(at.x, at.y) !== 0 && !crossings.some(([a, b]) => toStretch(at, a, b) < 5));

beforeAll(async () => {
  shore = readShore(drawing as unknown as Drawing);
  scenery = await loadScenery();
  for (const rail of scenery.rails) {
    for (const at of [rail.line[0]!, rail.line.at(-1)!]) {
      const key = `${at.x} ${at.y}`;
      ends.set(key, { at, lines: [...(ends.get(key)?.lines ?? []), rail] });
    }
  }
});

describe('the railways', () => {
  it('end only at towns and where they meet', () => {
    const open = [...ends.values()].filter(({ at, lines }) => lines.length < 2 && !scenery.places.some((place) => far(place.at, at) <= 1));
    expect(open.map(({ at }) => say(at))).toEqual([]);
  });

  it('stay out of the water, except on bridges', () => {
    expect(scenery.rails.flatMap(({ line }) => wet(line)).map(say)).toEqual([]);
  });

  it('have no two junctions side by side, unless water or a border of states is between them', () => {
    const cities = new Set(scenery.places.filter(({ at }) => Object.values(regionFacts).some(({ city }) => far(spotOf(city), at) < 4)).map(({ at }) => at));
    const isCity = (at: Spot) => [...cities].some((city) => far(city, at) <= 1);
    const list = [...ends.values()].map(({ at }) => at);
    const close = list.flatMap((a, i) => list.slice(i + 1).filter((b) => far(a, b) < 7.5).map((b) => [a, b] as const))
      .filter(([a, b]) => !(isCity(a) && isCity(b)) && !along([a, b]).some((at) => shore.waterAt(at.x, at.y) !== 0));
    expect(close.map((pair) => pair.map(say).join(' and '))).toEqual([]);
  });

  it('leave out what was built later', () => {
    const there = Object.entries(withoutRails).filter(([, [lon, lat, around]]) => {
      const middle = spotOf([lon, lat]);
      // How many map units a degree to the north is there
      const reach = middle.y - spotOf([lon, lat + around]).y;
      return scenery.rails.some(({ line }) => line.some((to, i) => i > 0 && toStretch(middle, line[i - 1]!, to) < reach));
    });
    expect(there.map(([name]) => name)).toEqual([]);
  });

  /** The shortest way by rail: how long it is, and the ranks of its lines. */
  function travel(from: Spot, to: Spot): { km: number; ranks: number[] } {
    const nodes = [...ends];
    const nearest = (at: Spot) => nodes.toSorted(([, a], [, b]) => far(a.at, at) - far(b.at, at))[0]![0];
    const [start, goal] = [nearest(from), nearest(to)];
    const km = new Map([[start, 0]]);
    const back = new Map<string, { key: string; rank: number }>();
    const open = new Set([start]);
    while (open.size > 0) {
      const key = [...open].reduce((least, other) => (km.get(other)! < km.get(least)! ? other : least));
      if (key === goal) break;
      open.delete(key);
      for (const { rank, line } of ends.get(key)!.lines) {
        const [a, b] = [line[0]!, line.at(-1)!].map(({ x, y }) => `${x} ${y}`) as [string, string];
        const next = a === key ? b : a;
        const whole = km.get(key)! + kmOf(line);
        if (whole >= (km.get(next) ?? Infinity)) continue;
        km.set(next, whole);
        back.set(next, { key, rank });
        open.add(next);
      }
    }
    const ranks: number[] = [];
    for (let step = back.get(goal); step; step = back.get(step.key)) ranks.push(step.rank);
    return { km: km.get(goal) ?? Infinity, ranks };
  }

  const at = {
    berlin: [13.4, 52.52], warsaw: [21.01, 52.23], brest: [23.69, 52.1], minsk: [27.56, 53.9], smolensk: [32.05, 54.78], moscow: [37.62, 55.75], leningrad: [30.32, 59.94], tver: [35.9, 56.86],
    paris: [2.35, 48.86], cologne: [6.96, 50.94], kiev: [30.52, 50.45], bryansk: [34.37, 53.25], stalingrad: [44.5, 48.71], irkutsk: [104.28, 52.29], omsk: [73.37, 54.99], murmansk: [33.08, 68.97],
    beijing: [116.4, 39.9], tientsin: [117.2, 39.13], tsinan: [117, 36.67], hankow: [114.29, 30.58], shanghai: [121.47, 31.23], nanking: [118.78, 32.06], harbin: [126.65, 45.75], dairen: [121.6, 38.92], mukden: [123.43, 41.8],
    tokyo: [139.75, 35.69], osaka: [135.5, 34.69], nagoya: [136.9, 35.18], london: [-0.12, 51.5], edinburgh: [-3.2, 55.95], delhi: [77.2, 28.65], calcutta: [88.36, 22.57], rome: [12.48, 41.9], milan: [9.19, 45.46],
    chicago: [-87.65, 41.85], newYork: [-73.98, 40.75], chita: [113.5, 52.03], khabarovsk: [135.1, 48.45], vladivostok: [131.91, 43.13],
  } as const satisfies Record<string, readonly [number, number]>;
  type Name = keyof typeof at;

  // Real lengths by rail, rounded. Lines on the map are smoother than real ones, most of all where those wind through forests and
  // hills, so they are up to a quarter shorter. Each leg is on its own, as other ways between the ends can be a little shorter.
  const trips: readonly (readonly [km: number, stops: readonly Name[]])[] = [
    [1880, ['berlin', 'warsaw', 'brest', 'minsk', 'smolensk', 'moscow']], [650, ['moscow', 'tver', 'leningrad']], [1070, ['paris', 'cologne', 'berlin']], [872, ['moscow', 'bryansk', 'kiev']],
    [1073, ['moscow', 'stalingrad']], [5185, ['moscow', 'omsk', 'irkutsk']], [1445, ['leningrad', 'murmansk']], [3090, ['chita', 'khabarovsk', 'vladivostok']], [1215, ['beijing', 'hankow']], [1460, ['beijing', 'tientsin', 'tsinan', 'nanking', 'shanghai']],
    [944, ['harbin', 'mukden', 'dairen']], [556, ['tokyo', 'nagoya', 'osaka']], [632, ['london', 'edinburgh']], [1450, ['delhi', 'calcutta']], [632, ['rome', 'milan']], [1460, ['newYork', 'chicago']],
  ];
  it.each(trips)('take about %i km for %j, on main lines', (km, stops) => {
    const legs = stops.slice(1).map((to, i) => travel(spotOf(at[stops[i]!]), spotOf(at[to])));
    const long = legs.reduce((sum, leg) => sum + leg.km, 0);
    expect(long / km).toBeGreaterThan(0.74);
    expect(long / km).toBeLessThan(1.1);
    expect(legs.flatMap(({ ranks }) => ranks).filter((rank) => rank !== 1)).toEqual([]);
  });
});

describe('the towns', () => {
  it('stand on dry land, the larger ones first, each with a size and a turn', () => {
    const { places } = scenery;
    expect(places.filter(({ at: spot }) => shore.waterAt(spot.x, spot.y) !== 0).map(({ at: spot }) => say(spot))).toEqual([]);
    expect(places.every(({ at: { x, y } }) => x > 0 && x < WIDTH && y > 0 && y < HEIGHT)).toBe(true);
    expect(places.every(({ size, turn }) => [0, 1, 2, 3, 4, 5].includes(size) && Number.isInteger(turn) && turn >= 0 && turn < 180)).toBe(true);
    expect(places.every(({ size }, i) => i === 0 || places[i - 1]!.size >= size)).toBe(true);
  });

  it('have every city of a state but five bare islands, and nothing else is as large', () => {
    const cities = Object.entries(regionFacts).map(([id, { city }]) => ({ id, at: spotOf(city) }));
    const missing = cities.filter((city) => !scenery.places.some((place) => far(place.at, city.at) < 15));
    expect(missing.map(({ id }) => id)).toEqual(['iwojima', 'truk', 'kwajalein', 'wake', 'midway']);
    const large = scenery.places.filter(({ size }) => size > 3);
    expect(large.filter((place) => !cities.some((city) => far(place.at, city.at) < 15)).map(({ at: spot }) => say(spot))).toEqual([]);
    expect(large.filter(({ size }) => size === 5)).toHaveLength(bigCities.length);
  });

  it('lie along the main line that goes through them', () => {
    // The Trans-Siberian runs almost level through Omsk, so the town does as well.
    const omsk = scenery.places.find((place) => far(place.at, spotOf([73.4, 54.99])) < 3)!;
    expect(Math.min(omsk.turn, 180 - omsk.turn)).toBeLessThan(25);
  });
});

it('keeps both files small', async () => {
  const packed = async (text: string) => (await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()).byteLength;
  expect(railsText.length).toBeLessThan(100_000);
  expect(placesText.length).toBeLessThan(130_000);
  expect(await packed(railsText)).toBeLessThan(55_000);
  expect(await packed(placesText)).toBeLessThan(55_000);
});
