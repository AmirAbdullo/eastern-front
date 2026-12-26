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

/** See `turning` for when which of them shows. */
export const palette: Readonly<Record<Biome, Seasons>> = {
  conifer: { spring: '#3a5640', summer: '#38513c', autumn: '#3a4e38', winter: '#33483a', snow: '#566a64' },
  broadleaf: { spring: '#64803f', summer: '#4c6237', autumn: '#96622c', winter: '#6a5e48', snow: '#8e9592' },
  fields: { spring: '#80a04c', summer: '#8e9056', autumn: '#94783f', winter: '#8a7f5e', snow: '#c6d0da' },
  steppe: { spring: '#93a059', summer: '#a99a5e', autumn: '#ab935a', winter: '#a08f66', snow: '#ccd3d8' },
  scrub: { spring: '#8f9a5a', summer: '#9a9560', autumn: '#9a8c5a', winter: '#8f8c5c', snow: '#ccd3d8' },
  sand: { spring: '#cbb47c', summer: '#cdb27c', autumn: '#cdb27c', winter: '#c6ac7a', snow: '#ccd3d8' },
  tundra: { spring: '#85805c', summer: '#7f8062', autumn: '#8a6a4a', winter: '#80785f', snow: '#d0d9e2' },
  marsh: { spring: '#647a50', summer: '#667552', autumn: '#6a6648', winter: '#6b664f', snow: '#aeb9c0' },
};

/** Bare rock is not a biome: it shows where the ground is steep. */
export const rock: Seasons = { spring: '#8a847a', summer: '#8a847a', autumn: '#88827a', winter: '#837f79', snow: '#a3a9af' };

/**
 * When which of these colors shows. Warmth decides and not the date, so spring comes to the south first and autumn to the north,
 * and both come late to the mountains. All in °C, for `degreesAt` of data/map/climate.ts.
 */
export const turning = {
  /** Below the first everything is bare, and above the second nothing is. */
  bare: [0, 8],
  /** In spring everything is green by so many degrees less than it takes to lose its leaves in autumn. */
  early: 4.5,
  /** Where winters are mild, it is bare within `near` degrees of the coldest day, and `green` degrees above that nothing is. Beyond `most` nothing loses its leaves. */
  mild: { near: 0.5, green: 3.5, most: 12 },
  /** It is full summer from here on, or `below` the warmest day where that is colder. It takes `steps` degrees to get there. */
  summer: 16,
  below: 1.5,
  steps: 5,
  /** Where even the coldest day is as warm as this, there are no seasons, and broadleaf is rainforest. */
  tropical: [15, 20],
  rainforest: '#35552f',
} as const;

const climb = (from: number, to: number, x: number): number => {
  const share = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return share * share * (3 - 2 * share);
};

/** How much of each season shows. `warmest` and `coldest` are the extreme days of the year there, and `rising` 1 while it gets warmer and 0 while it gets colder. The same as in gl/shaders/land.ts. */
export function seasonAt(degrees: number, warmest: number, coldest: number, rising: number): Readonly<Record<'spring' | 'summer' | 'autumn' | 'winter', number>> {
  const full = Math.min(turning.summer, warmest - turning.below);
  const summer = climb(full - turning.steps, full, degrees);
  const bare = Math.min(Math.max(turning.bare[0], coldest + turning.mild.near), turning.mild.most);
  const winter = (1 - climb(bare, Math.max(turning.bare[1] - turning.early * rising, bare + turning.mild.green), degrees)) * (1 - summer);
  const rest = 1 - summer - winter;
  return { spring: rest * rising, summer, autumn: rest * (1 - rising), winter };
}

/** What grows on single fields and in single woods, for the detail close up. `share` is how much of the biome it covers. */
export const patches = {
  ripe: '#bfa552',
  meadow: '#6c8a42',
  young: '#7fa544',
  stubble: '#b59a5c',
  ploughed: '#6e5a41',
  lateLeaves: { color: '#5f6a38', share: 0.3 },
} as const;

export const mud: Readonly<Partial<Record<Biome, string>>> = { fields: '#66513b', steppe: '#75603f', broadleaf: '#5b4a35' };

export const snow = { peak: '#e9eef2', shade: '#93a8c4', wetEdge: '#8f9088' } as const;

/**
 * How a country colors its land, at five zooms. In between, mix over the logarithm of the scale; beyond them, keep the last one.
 *
 * The land keeps its light and shade, and gets the hue of its country instead of its own. Mixing the two would give brown for
 * red on green. A part of what makes woods, fields and steppe different in color stays, so that they can be told apart.
 */
export interface ZoomLook {
  /** CSS pixels for each map unit. */
  readonly scale: number;
  /** How much of the color of its country the land has: deep inside, and along its border. */
  readonly inside: number;
  readonly edge: number;
  /** What comes on top of `inside` along the borders of its states. */
  readonly state: number;
  /** How much of its own color the land keeps deep inside, and how much of the green that all land has in common is taken off that. */
  readonly keep: number;
  readonly gone: number;
  /** How far the land gets lighter or darker with its country: deep inside, and along its border. */
  readonly pull: number;
  readonly edgePull: number;
  /** How wide the edge is, in CSS pixels. */
  readonly band: number;
  /** How much steeper slopes are than in life: `slope ** 0.7` times this. So hills show, and the Alps are not a wall. */
  readonly relief: number;
}

export const zooms: readonly [world: ZoomLook, ...ZoomLook[]] = [
  { scale: 0.16, inside: 0.64, edge: 0.8, state: 0.05, keep: 0.4, gone: 0.9, pull: 0.5, edgePull: 0.75, band: 14, relief: 7 },
  { scale: 0.3, inside: 0.62, edge: 0.8, state: 0.05, keep: 0.4, gone: 0.8, pull: 0.48, edgePull: 0.75, band: 20, relief: 6 },
  { scale: 0.5, inside: 0.61, edge: 0.8, state: 0.06, keep: 0.6, gone: 0.7, pull: 0.45, edgePull: 0.75, band: 26, relief: 6 },
  { scale: 0.8, inside: 0.58, edge: 0.8, state: 0.08, keep: 0.75, gone: 0.75, pull: 0.42, edgePull: 0.75, band: 32, relief: 6 },
  { scale: 3, inside: 0.5, edge: 0.8, state: 0.12, keep: 0.75, gone: 0.8, pull: 0.35, edgePull: 0.7, band: 72, relief: 8 },
];

/** What all land in the green half of the year has in common: `gone` takes it off. */
export const plainLand = '#7c8453';

/** A middle light: countries lighter than this one lift their land, and darker ones lower it. */
export const middleLight = 0.58;

/** Land that somebody holds who has no right to it: stripes in the color of the country it belongs to, and darker by `step`, so that nobody needs to tell red from green. Sizes in CSS pixels. */
export const occupied = { apart: 12, wide: 5, share: 0.8, step: 0.045 } as const;

/** What shows at a zoom, in CSS pixels for each map unit. */
export function zoomLook(scale: number): ZoomLook {
  const next = zooms.findIndex((zoom) => zoom.scale > scale);
  if (next === 0) return zooms[0];
  if (next < 0) return zooms.at(-1)!;
  const [a, b] = [zooms[next - 1]!, zooms[next]!];
  const share = Math.log(scale / a.scale) / Math.log(b.scale / a.scale);
  const part = (key: keyof ZoomLook): number => a[key] + (b[key] - a[key]) * share;
  return {
    scale, inside: part('inside'), edge: part('edge'), state: part('state'), keep: part('keep'), gone: part('gone'),
    pull: part('pull'), edgePull: part('edgePull'), band: part('band'), relief: part('relief'),
  };
}

/** The sea by its depth in meters. The first one only shows within `shoreWidth` map units of the coast. */
export const seaStops: readonly (readonly [depth: number, color: string])[] = [
  [0, '#6a9f98'], [20, '#3f7b81'], [60, '#2f6677'], [200, '#245369'], [1000, '#1c4860'], [3000, '#143950'], [6000, '#0f2c42'],
];

export const sea = {
  shoreWidth: 4,
  /** The first two stops where it is warm: all of it closer to the equator than `latitude`, and gone `fade` degrees farther out. */
  tropics: { colors: ['#5cb0a6', '#388a90'], latitude: 20, fade: 14 },
  /** Mixed in beyond this latitude, all of it `fade` degrees farther north. */
  north: { latitude: 55, fade: 12, color: '#4a6468', share: 0.15 },
  ice: '#a7bac6',
  /** Below so many degrees half of the sea has ice on it: where it is shallow, and where it is deeper than about 300 meters. */
  freezes: { shallow: -5, deep: -15 },
  /**
   * Where a warm current keeps it open all winter: between the two longitudes in the middle, less and less to those outside of
   * them. East of Norway (`west`) only north of the first latitude, and not at all south of the second one, or the Baltic would
   * never freeze. So Murmansk is a free port, and Arkhangelsk is not.
   */
  open: { longitudes: [-32, -23, 36, 47], latitudes: [69.3, 67.8], west: [9, 14] },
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

/** A sheet of waves. */
export interface Wave extends Drift {
  /**
   * By how many degrees the picture is turned. All waves in it run to about 45 degrees, so without that, four sheets would be
   * four times the same rows. `toward` counts in the turned picture: at 45 a sheet goes the way its own waves run.
   */
  readonly turn: number;
}

/**
 * The waves of the sea, the long ones first. The clock of the light (gl/sky.ts) hands each one to the shaders as how far it has
 * gone, a share of `across` in both directions: `uFlow.xy`, `uFlow.zw`, `uFlow2.xy`, `uFlow2.zw`. So a program turns the place on
 * the map, reads the picture at `place / across - uFlow.xy`, and turns what it finds back (`sheetOf` in gl/shaders/water.ts).
 */
export const waves: readonly [Wave, Wave, Wave, Wave] = [
  { across: 610, turn: 17, toward: 45, speed: 3.4 }, { across: 431, turn: -38, toward: 52, speed: 2.6 },
  { across: 103, turn: 6, toward: 45, speed: 3.2 }, { across: 71, turn: -51, toward: 38, speed: 2.5 },
];

/** Two sheets of clouds, in `uWind.xy` and `uWind.zw`. Their shadows go with them. */
export const clouds: readonly [Drift, Drift] = [{ across: 5200, toward: 12, speed: 14 }, { across: 2100, toward: -8, speed: 19 }];

/** Rivers, and lakes as well, freeze below `freezes` degrees. */
export const river = { color: '#3a6875', ice: '#a9bcc6', freezes: -4 } as const;

/**
 * Colors of countries on the map. Those that share a border in any campaign are 8 or more apart where they meet, at every zoom
 * (OKLab x 100, see mapLook.test.ts). They need not go with white text, unlike those of the counters in look.ts.
 */
export const mapColors: Readonly<Record<string, string>> = {
  germany: '#505d70', ussr: '#a5373e', uk: '#bb688c', usa: '#527e24', france: '#526ec3', italy: '#029581',
  japan: '#d18f1f', china: '#b2bc70', poland: '#8b62ac', czechoslovakia: '#359cac', austria: '#cc9069', hungary: '#71ae6b',
  romania: '#d0a442', bulgaria: '#935688', yugoslavia: '#8784c0', greece: '#65b4e9', albania: '#bd6e67', finland: '#b19fe5',
  sweden: '#bbb76a', norway: '#ae7294', denmark: '#e3825e', netherlands: '#e38407', belgium: '#b5b567', estonia: '#6da6ad',
  latvia: '#bf8a8d', lithuania: '#98b591', luxembourg: '#b984ac', slovakia: '#72b9e4', switzerland: '#d4cbaa', spain: '#d39463',
  portugal: '#5abfca', turkey: '#d79d97', persia: '#69b8b0', ethiopia: '#aca848', siam: '#a78ada', mongolia: '#daa192',
  brazil: '#71b175', mexico: '#aaa874', allies: '#498642',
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

export const bytesOf = (color: string): [number, number, number] => {
  const all = parseInt(color.slice(1), 16);
  return [(all >> 16) & 255, (all >> 8) & 255, all & 255];
};
export const toLinear = (part: number): number => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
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
