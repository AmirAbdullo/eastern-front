import { decodeNumbers } from './lines';
import raw from './provinces.json';

/**
 * The smallest tiles of the map, as scripts/map/build.mjs left them: the provinces that every region is made of. The one with the
 * city of a region has the same id as the region.
 */
export interface ProvinceFacts {
  readonly region: string;
  /** Longitude and latitude of its town, or of its middle. */
  readonly at: readonly [lon: number, lat: number];
  readonly terrain: ProvinceTerrain;
  /** What the towns in it count for. */
  readonly points: number;
  /** The biggest town in it. Those without one go by where they are in their region. */
  readonly name: string | null;
}

const terrains = ['plains', 'forest', 'hills', 'mountains', 'marsh', 'desert', 'city'] as const;
export type ProvinceTerrain = (typeof terrains)[number];

/** In threes from a row of numbers */
const threes = (text: string): [number, number, number][] => {
  const values = decodeNumbers(text);
  return Array.from({ length: values.length / 3 }, (_, i) => [values[i * 3]!, values[i * 3 + 1]!, values[i * 3 + 2]!]);
};

/** The file has each region with its number of provinces, and the rest in their order. Numbers count from those of the province before. */
export const provinceFacts: Readonly<Record<string, ProvinceFacts>> = (() => {
  const [facts, names] = [threes(raw.facts), raw.names.split('|')];
  const provinces: Record<string, ProvinceFacts> = {};
  let [i, lon, lat] = [0, 0, 0];
  for (const [, region, count] of raw.regions.matchAll(/(\w+) (\d+)/g)) {
    for (let k = 0; k < Number(count); k++, i++) {
      const [east, north, rest] = facts[i]!;
      lon += east;
      lat += north;
      provinces[k === 0 ? region! : `${region}-${k}`] = {
        region: region!, at: [lon / 100, lat / 100], terrain: terrains[rest % terrains.length]!, points: Math.floor(rest / terrains.length), name: names[i] || null,
      };
    }
  }
  return provinces;
})();

export interface Way {
  readonly to: string;
  readonly km: number;
  readonly river: boolean;
  readonly sea: boolean;
  readonly strait: boolean;
}

/** Where one can go from each province. */
export const provinceWays: Readonly<Record<string, readonly Way[]>> = (() => {
  const ids = Object.keys(provinceFacts);
  const ways: Record<string, Way[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const add = (text: string, wayOf: (is: boolean) => Omit<Way, 'to' | 'km'>) => {
    let from = 0;
    for (const [step, far, rest] of threes(text)) {
      from += step;
      const [one, other] = [ids[from]!, ids[from + far]!];
      const way = { km: rest >> 1, ...wayOf(rest % 2 === 1) };
      ways[one]!.push({ to: other, ...way });
      ways[other]!.push({ to: one, ...way });
    }
  };
  add(raw.links, (river) => ({ river, sea: false, strait: false }));
  add(raw.crossings, (strait) => ({ river: false, sea: true, strait }));
  return ways;
})();
