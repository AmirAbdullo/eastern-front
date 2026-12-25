/**
 * The colors of the map that the graphics card draws, before light falls on them. The numbers are from section 2 of
 * docs/graphics-plan.md. The shaders and the scripts read them here, so tuning the look needs no change of code.
 *
 * Not in look.ts, because the start screen loads that one and shows none of this.
 */

/** In the order of the planes of `biomes-*.webp` and of the layers of the detail pictures. */
export const biomes = ['conifer', 'broadleaf', 'fields', 'steppe', 'scrub', 'sand', 'tundra', 'marsh'] as const;
export type Biome = (typeof biomes)[number];

/** How land looks through the year, and with snow on it. */
export interface Seasons {
  readonly spring: string;
  readonly summer: string;
  readonly autumn: string;
  /** Bare, without snow. */
  readonly winter: string;
  readonly snow: string;
}

/** North of the tropics. South of them the same half a year later. */
export const palette: Readonly<Record<Biome, Seasons>> = {
  conifer: { spring: '#3a5640', summer: '#38513c', autumn: '#3a4e38', winter: '#33483a', snow: '#566a64' },
  broadleaf: { spring: '#64803f', summer: '#4c6237', autumn: '#8f6636', winter: '#6a5e48', snow: '#8e9592' },
  fields: { spring: '#869a52', summer: '#8e9056', autumn: '#8c7a4e', winter: '#8a7f5e', snow: '#c6d0da' },
  steppe: { spring: '#93a059', summer: '#a99a5e', autumn: '#ab935a', winter: '#a08f66', snow: '#ccd3d8' },
  scrub: { spring: '#8f9a5a', summer: '#9a9560', autumn: '#9a8c5a', winter: '#8f8c5c', snow: '#ccd3d8' },
  sand: { spring: '#cbb47c', summer: '#cdb27c', autumn: '#cdb27c', winter: '#c6ac7a', snow: '#ccd3d8' },
  tundra: { spring: '#85805c', summer: '#7f8062', autumn: '#8a6a4a', winter: '#80785f', snow: '#d0d9e2' },
  marsh: { spring: '#647a50', summer: '#667552', autumn: '#6a6648', winter: '#6b664f', snow: '#aeb9c0' },
};

/** Bare rock is not a biome: it shows where the ground is steep. */
export const rock: Seasons = { spring: '#877c6c', summer: '#877c6c', autumn: '#857a6a', winter: '#807a70', snow: '#a3a9af' };

/** Closer to the equator than `latitude` there are no seasons: it is summer, and broadleaf is rainforest. */
export const tropics = { latitude: 23, broadleaf: '#35552f' } as const;

/** What grows on single fields and in single woods, for the detail close up. `share` is how much of the biome it covers. */
export const patches = {
  ripe: '#b5a05a',
  ploughed: '#6e5a41',
  lateLeaves: { color: '#5f6a38', share: 0.3 },
} as const;

export const mud: Readonly<Partial<Record<Biome, string>>> = { fields: '#66513b', steppe: '#75603f', broadleaf: '#5b4a35' };

export const snow = { peak: '#e9eef2', shade: '#93a8c4', wetEdge: '#8f9088' } as const;

/** How much of what shows at three zooms. In between, mix over the logarithm of the scale; beyond them, keep the last one. */
export interface ZoomLook {
  /** CSS pixels for each map unit. */
  readonly scale: number;
  /** How far the land turns to the color of its country: deep inside, and along its border. */
  readonly inside: number;
  readonly edge: number;
  /** The same for how light it is. Low, so that woods and mountains stay. */
  readonly pull: number;
  /** How wide the edge is, in CSS pixels. */
  readonly band: number;
  /** How many times higher mountains are than in life. */
  readonly relief: number;
}

export const zooms: readonly [world: ZoomLook, front: ZoomLook, province: ZoomLook] = [
  { scale: 0.13, inside: 0.72, edge: 0.9, pull: 0.6, band: 14, relief: 9 },
  { scale: 0.8, inside: 0.5, edge: 0.82, pull: 0.4, band: 26, relief: 5 },
  { scale: 3, inside: 0.28, edge: 0.7, pull: 0.2, band: 34, relief: 3 },
];

/** The sea by its depth in meters. The first one only shows within `shoreWidth` map units of the coast. */
export const seaStops: readonly (readonly [depth: number, color: string])[] = [
  [0, '#6a9f98'], [20, '#4f8a8c'], [60, '#37707f'], [200, '#275a70'], [1000, '#1c4860'], [3000, '#143950'], [6000, '#0f2c42'],
];

export const sea = {
  shoreWidth: 4,
  /** The first two stops where it is warm. */
  tropics: ['#5cb0a6', '#3f9599'],
  /** Mixed in beyond this latitude. */
  north: { latitude: 55, color: '#4a6468', share: 0.15 },
  ice: '#b4c4cc',
  glint: '#ffe9c4',
  foam: '#dbe9e6',
} as const;

/** Something that repeats and drifts over the map. */
export interface Drift {
  /** Map units until it repeats. */
  readonly across: number;
  /** Where it goes, in degrees: 0 is to the right and 90 down. */
  readonly toward: number;
  /** Map units in a second. */
  readonly speed: number;
}

/**
 * The waves of the sea, the long ones first. The clock of the light (gl/sky.ts) hands each one to the shaders as how far it has
 * gone, a share of `across` in both directions: `uFlow.xy`, `uFlow.zw`, `uFlow2.xy`, `uFlow2.zw`. So a program reads the picture
 * at `vAt / across - uFlow.xy`, with `across` from here.
 */
export const waves: readonly [Drift, Drift, Drift, Drift] = [
  { across: 610, toward: 27, speed: 2.9 }, { across: 420, toward: 118, speed: 2.4 }, { across: 97, toward: 64, speed: 3.2 }, { across: 70, toward: -20, speed: 2.7 },
];

/** Two sheets of clouds, in `uWind.xy` and `uWind.zw`. Their shadows go with them. */
export const clouds: readonly [Drift, Drift] = [{ across: 5200, toward: 12, speed: 14 }, { across: 2100, toward: -8, speed: 19 }];

export const river = { color: '#3d7488', ice: '#a9bcc6' } as const;

/**
 * Colors of countries on the map, as strong as they are far apart from each other there. All others get the middle between
 * the `land` and the `color` that they have in look.ts.
 */
export const mapColors: Readonly<Record<string, string>> = {
  ussr: '#a8392f', germany: '#4f5f6e', poland: '#8250a0', uk: '#c8678f', usa: '#4f8a3c', france: '#4463bd', italy: '#2c8b6b',
  japan: '#c2912a', romania: '#b09a1e', hungary: '#a5673a', finland: '#93a6cf', czechoslovakia: '#2f8f9e',
};
