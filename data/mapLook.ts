/**
 * The colors of the map that the graphics card draws, before light falls on them. The numbers are from section 2 of
 * docs/graphics-plan.md. The shaders and the scripts read them here, so tuning the look needs no change of code.
 *
 * Not in look.ts, because the start screen loads that one and shows none of this.
 */

import { sideLook } from './look';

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
  /** And along the borders of its states, so that it is clear whose land it is where no border of a country is in view. */
  readonly state: number;
  /** The same for how light it is, as a share of the two above. Low deep inside, so that woods and fields stay apart. */
  readonly pull: number;
  readonly edgePull: number;
  /** How wide the edge is, in CSS pixels. */
  readonly band: number;
  /** How many times higher mountains are than in life. */
  readonly relief: number;
}

export const zooms: readonly [world: ZoomLook, ...ZoomLook[]] = [
  { scale: 0.16, inside: 0.64, edge: 0.92, state: 0.72, pull: 0.28, edgePull: 0.8, band: 14, relief: 9 },
  { scale: 0.3, inside: 0.52, edge: 0.92, state: 0.76, pull: 0.3, edgePull: 0.8, band: 20, relief: 7 },
  { scale: 0.5, inside: 0.26, edge: 0.9, state: 0.68, pull: 0.32, edgePull: 0.78, band: 26, relief: 6 },
  { scale: 0.8, inside: 0.19, edge: 0.88, state: 0.56, pull: 0.32, edgePull: 0.75, band: 30, relief: 5 },
  { scale: 3, inside: 0.14, edge: 0.84, state: 0.7, pull: 0.25, edgePull: 0.75, band: 40, relief: 3 },
];

/** What shows at a zoom, in CSS pixels for each map unit. */
export function zoomLook(scale: number): ZoomLook {
  const next = zooms.findIndex((zoom) => zoom.scale > scale);
  if (next === 0) return zooms[0];
  if (next < 0) return zooms.at(-1)!;
  const [a, b] = [zooms[next - 1]!, zooms[next]!];
  const share = Math.log(scale / a.scale) / Math.log(b.scale / a.scale);
  const part = (key: keyof ZoomLook): number => a[key] + (b[key] - a[key]) * share;
  return { scale, inside: part('inside'), edge: part('edge'), state: part('state'), pull: part('pull'), edgePull: part('edgePull'), band: part('band'), relief: part('relief') };
}

/** The sea by its depth in meters. The first one only shows within `shoreWidth` map units of the coast. */
export const seaStops: readonly (readonly [depth: number, color: string])[] = [
  [0, '#6a9f98'], [20, '#4f8a8c'], [60, '#37707f'], [200, '#275a70'], [1000, '#1c4860'], [3000, '#143950'], [6000, '#0f2c42'],
];

export const sea = {
  shoreWidth: 4,
  /** The first two stops where it is warm: all of it closer to the equator than `latitude`, and gone `fade` degrees farther out. */
  tropics: { colors: ['#5cb0a6', '#3f9599'], latitude: 20, fade: 14 },
  /** Mixed in beyond this latitude, all of it `fade` degrees farther north. */
  north: { latitude: 55, fade: 12, color: '#4a6468', share: 0.15 },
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
 * Colors of countries on the map. Those that share a border in any campaign are 8 or more apart where they meet, at every zoom
 * (OKLab x 100, see mapLook.test.ts). They need not go with white text, unlike those of the counters in look.ts.
 */
export const mapColors: Readonly<Record<string, string>> = {
  germany: '#3c658e', uk: '#c8628c', usa: '#4f8727', ussr: '#b2323a', france: '#4b57c5', italy: '#068a79',
  japan: '#cd8e27', china: '#8da947', poland: '#8250a0', czechoslovakia: '#1297bb', austria: '#be9760', hungary: '#926422',
  romania: '#bb9c10', bulgaria: '#70a283', yugoslavia: '#8b80af', greece: '#3aa8d9', albania: '#b9674d', finland: '#9098de',
  sweden: '#a9a253', norway: '#916d92', denmark: '#d1794f', netherlands: '#d96030', belgium: '#8f7a43', estonia: '#5e9aaf',
  latvia: '#b17b6f', lithuania: '#93a777', luxembourg: '#aa80be', slovakia: '#7190c2', switzerland: '#ba8eb0', spain: '#b38139',
  portugal: '#4eb38d', turkey: '#c5907d', persia: '#5caba7', ethiopia: '#9f8c25', siam: '#8880d0', mongolia: '#9b6d52',
  brazil: '#61b165', mexico: '#9b905e', allies: '#41813f',
};

/** A country without a color here gets the middle between the `land` and the `color` that it has in look.ts. */
export function mapColorOf(side: string): string {
  const own = mapColors[side];
  if (own) return own;
  const { land, color } = sideLook[side]!;
  const [a, b] = [bytesOf(land), bytesOf(color)];
  return `#${a.map((part, i) => Math.round((part + b[i]!) / 2).toString(16).padStart(2, '0')).join('')}`;
}

/* ---------- Color spaces, the same as in gl/shaders/common.ts ---------- */

type Triple = readonly [number, number, number];

const bytesOf = (color: string): [number, number, number] => {
  const all = parseInt(color.slice(1), 16);
  return [(all >> 16) & 255, (all >> 8) & 255, all & 255];
};
const toLinear = (part: number): number => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
const toScreen = (part: number): number => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055);

/** `#rrggbb` as OKLab, where distances are as large as they look. Light goes from 0 to 1. */
export function oklab(color: string): [light: number, a: number, b: number] {
  const [r, g, b] = bytesOf(color).map((part) => toLinear(part / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/**
 * The colors of the sea for the graphics card, by the square root of the depth as a share of 11000 meters, like in the picture
 * of the depth. The first row is for temperate seas and the second for warm ones.
 */
export function seaRamp(): { readonly width: number; readonly pixels: Uint8Array<ArrayBuffer> } {
  const width = 64;
  const warm = seaStops.map(([depth, color], i) => [depth, sea.tropics.colors[i] ?? color] as const);
  const pixels = [seaStops, warm].flatMap((stops) => Array.from({ length: width }, (_, x) => {
    const depth = (x / (width - 1)) ** 2 * 11000;
    const next = stops.findIndex(([at]) => at > depth);
    const [from, to] = next < 0 ? [stops.at(-1)!, stops.at(-1)!] : [stops[next - 1]!, stops[next]!];
    const share = next < 0 ? 0 : (depth - from[0]) / (to[0] - from[0]);
    const [a, b] = [from, to].map(([, color]) => bytesOf(color).map((part) => toLinear(part / 255)) as unknown as Triple) as [Triple, Triple];
    return [...a.map((part, i) => Math.round(toScreen(part + (b[i]! - part) * share) * 255)), 255];
  })).flat();
  return { width, pixels: new Uint8Array(pixels) };
}
