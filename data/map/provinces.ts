import data from './provinces.json';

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

interface Raw {
  readonly provinces: readonly (readonly [id: string, region: string, lon: number, lat: number, terrain: number, size: number, points: number, name: string | null])[];
  /** Over land, with the kilometers in between and whether there is a wide river. */
  readonly links: readonly (readonly [a: number, b: number, km: number, river: number])[];
  /** Over water, and whether it is only a strait. */
  readonly crossings: readonly (readonly [a: number, b: number, km: number, strait: number])[];
}

const raw = data as unknown as Raw;

export const provinceFacts: Readonly<Record<string, ProvinceFacts>> = Object.fromEntries(
  raw.provinces.map(([id, region, lon, lat, terrain, , points, name]) =>
    [id, { region, at: [lon, lat], terrain: terrains[terrain]!, points, name }]),
);

export interface Way {
  readonly to: string;
  readonly km: number;
  readonly river: boolean;
  readonly sea: boolean;
  readonly strait: boolean;
}

/** Where one can go from each province. */
export const provinceWays: Readonly<Record<string, readonly Way[]>> = (() => {
  const ways: Record<string, Way[]> = Object.fromEntries(raw.provinces.map(([id]) => [id, []]));
  const add = (a: number, b: number, way: Omit<Way, 'to'>) => {
    const [one, other] = [raw.provinces[a]![0], raw.provinces[b]![0]];
    ways[one]!.push({ to: other, ...way });
    ways[other]!.push({ to: one, ...way });
  };
  for (const [a, b, km, river] of raw.links) add(a, b, { km, river: river === 1, sea: false, strait: false });
  for (const [a, b, km, strait] of raw.crossings) add(a, b, { km, river: false, sea: true, strait: strait === 1 });
  return ways;
})();
