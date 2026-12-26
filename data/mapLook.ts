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
  conifer: { spring: '#36553f', summer: '#2c4d34', autumn: '#3b3f27', winter: '#2f4236', snow: '#68878c' },
  broadleaf: { spring: '#5f7d3c', summer: '#3a5a2b', autumn: '#6b4a24', winter: '#574d3c', snow: '#a3b1b8' },
  fields: { spring: '#6f9a48', summer: '#80964a', autumn: '#8c7042', winter: '#867a5c', snow: '#dde4ea' },
  steppe: { spring: '#859e52', summer: '#8f9c52', autumn: '#a58548', winter: '#968a67', snow: '#dfe5e9' },
  scrub: { spring: '#8a9656', summer: '#8f8d54', autumn: '#a18a50', winter: '#8d895a', snow: '#dbe2e7' },
  sand: { spring: '#cbb47c', summer: '#cdb27c', autumn: '#cdb27c', winter: '#c6ac7a', snow: '#dde1e3' },
  tundra: { spring: '#7f7c5a', summer: '#707a56', autumn: '#8e613c', winter: '#7a735c', snow: '#dbe3ea' },
  marsh: { spring: '#5f764e', summer: '#577050', autumn: '#745f3f', winter: '#68634e', snow: '#c3cdd3' },
};

/** Bare rock is not a biome: it shows where the ground is steep. */
export const rock: Seasons = { spring: '#8a847a', summer: '#8a847a', autumn: '#88827a', winter: '#837f79', snow: '#a3a9af' };
/** The same where hardly anything grows. */
export const rockyDesert = '#a08a62';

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
  /** Leaves turn and grass is dry by so many degrees sooner than it takes to turn green again. */
  late: 2.5,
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
  const full = Math.min(turning.summer + turning.late * (1 - rising), warmest - turning.below);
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
  stubble: '#cdb67c',
  ploughed: '#6e5a41',
  sown: '#74803a',
  /** The crowns of autumn, above the dark floor that `palette` has for broadleaf then. */
  glowing: '#b06a20',
  lateLeaves: { color: '#5f6a38', share: 0.3 },
} as const;

export const mud: Readonly<Partial<Record<Biome, string>>> = { fields: '#66513b', steppe: '#75603f', broadleaf: '#5b4a35' };

export const snow = { peak: '#e9eef2', crown: '#5d7b78', wetEdge: '#8f9088' } as const;

/**
 * How a country colors its land, at five zooms. In between, mix over the logarithm of the scale; beyond them, keep the last one.
 *
 * Inside, land has the color of its season, moved a little toward its country. The country itself lives along its borders and
 * coasts, as the tinted rims on old atlases do: first a strong band, and behind it a wide one that fades out toward the inside.
 */
export interface ZoomLook {
  /** CSS pixels for each map unit. */
  readonly scale: number;
  /** How much of the color of its country the land has: deep inside, and along its border. */
  readonly inside: number;
  readonly edge: number;
  /** What comes on top of `inside` along the borders of its states, and how far that reaches, in CSS pixels. */
  readonly state: number;
  readonly line: number;
  /** How much the kinds of land differ in hue, and how much of the color that all of it has in common stays. */
  readonly keep: number;
  readonly common: number;
  /** How far the land gets lighter or darker with its country: deep inside, and along its border. */
  readonly pull: number;
  readonly edgePull: number;
  /** How wide the strong band is, in CSS pixels. */
  readonly band: number;
  /** How far the soft one behind it reaches, in CSS pixels, and how strong it is where it begins. */
  readonly reach: number;
  readonly wash: number;
  /** How much steeper slopes are than in life: `slope ** 0.7` times this. So hills show, and the Alps are not a wall. */
  readonly relief: number;
}

export const zooms: readonly [world: ZoomLook, ...ZoomLook[]] = [
  { scale: 0.16, inside: 0.62, edge: 0.88, state: 0.05, line: 8, keep: 0.62, common: 0.75, pull: 0.75, edgePull: 0.82, band: 17, reach: 52, wash: 0.6, relief: 7 },
  { scale: 0.3, inside: 0.54, edge: 0.88, state: 0.06, line: 10, keep: 0.62, common: 0.8, pull: 0.6, edgePull: 0.82, band: 20, reach: 70, wash: 0.64, relief: 6 },
  { scale: 0.5, inside: 0.5, edge: 0.88, state: 0.1, line: 16, keep: 0.6, common: 0.9, pull: 0.48, edgePull: 0.82, band: 22, reach: 90, wash: 0.65, relief: 6 },
  { scale: 0.8, inside: 0.46, edge: 0.88, state: 0.14, line: 26, keep: 0.62, common: 0.95, pull: 0.45, edgePull: 0.82, band: 26, reach: 118, wash: 0.7, relief: 6 },
  { scale: 3, inside: 0.29, edge: 0.88, state: 0.16, line: 34, keep: 0.68, common: 0.95, pull: 0.4, edgePull: 0.8, band: 40, reach: 140, wash: 0.6, relief: 8 },
];

/** What all land in the green half of the year has in common. */
export const plainLand = '#7c8453';

/** A middle light: countries lighter than this one lift their land, and darker ones lower it. */
export const middleLight = 0.58;

/** What the shader does to the colors of countries where they are strongest. The test of neighbors counts with the same numbers. */
export const bands = {
  /** Instead of `edgePull` on snow and sand, where a color would be pastel. */
  onPale: 0.93,
  /** What the shade between trees takes away: from the light, and from the color. */
  underCrowns: [0.05, 0],
  /** So much of the ground shows through the crown of a tree, and between trees its color is so much stronger: a wood says as well whose it is. */
  through: 0.3,
  betweenTrees: 1.2,
  /** By how much less of a red shows inside its land in spring, summer, autumn and winter. The bands say the rest. */
  red: [0.68, 0.78, 0.8, 0.78],
  /** How much of the soft band along coasts a red has there. It is wide, and would turn half of the Crimea to brick. */
  redCoast: 0.35,
  /**
   * Along a coast land keeps so much of its own light, and the last pixels before the water are lifted toward `light`. The sea
   * beside it lies in a shade that is `shadeWide` CSS pixels wide.
   */
  coastal: { keeps: 0.7, light: 0.62, share: 0.7, wide: 15, shade: 0.48, shadeWide: 26 },
  /** How much of its color land outside the war has. */
  abroad: 0.82,
} as const;

/** Land that somebody holds who has no right to it: stripes in the color of the country it belongs to, and darker by `step`, so that nobody needs to tell red from green. Sizes in CSS pixels. By a border `clear` of them is gone. */
export const occupied = { apart: 13, wide: 4, share: 0.6, step: 0.03, clear: 0.75 } as const;

/** What shows at a zoom, in CSS pixels for each map unit. */
export function zoomLook(scale: number): ZoomLook {
  const next = zooms.findIndex((zoom) => zoom.scale > scale);
  if (next === 0) return zooms[0];
  if (next < 0) return zooms.at(-1)!;
  const [a, b] = [zooms[next - 1]!, zooms[next]!];
  const share = Math.log(scale / a.scale) / Math.log(b.scale / a.scale);
  const part = (key: keyof ZoomLook): number => a[key] + (b[key] - a[key]) * share;
  return {
    scale, inside: part('inside'), edge: part('edge'), state: part('state'), line: part('line'), keep: part('keep'), common: part('common'),
    pull: part('pull'), edgePull: part('edgePull'), band: part('band'), reach: part('reach'), wash: part('wash'), relief: part('relief'),
  };
}

/** The sea by its depth in meters. The first one only shows within `shoreWidth` map units of the coast. */
export const seaStops: readonly (readonly [depth: number, color: string])[] = [
  [0, '#7aaea2'], [5, '#225c67'], [20, '#1d5462'], [45, '#1b4e5e'], [80, '#154155'], [120, '#103448'], [250, '#0c283d'], [1000, '#0c2439'], [3000, '#0a1d32'], [6000, '#07182a'],
];

export const sea = {
  shoreWidth: 2.6,
  /** The first three stops where it is warm: all of it closer to the equator than `latitude`, and gone `fade` degrees farther out. */
  tropics: { colors: ['#5fa99c', '#26707a', '#1f606c'], latitude: 20, fade: 14 },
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
  glint: '#dcebf2',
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

/**
 * The haze around the world, which shows above and below it from the farthest away. Sizes in CSS pixels. By day it is pale where
 * the world ends and gets deeper within `fades` pixels, and at night it is as dark as the land. The world itself disappears in it
 * within `over` pixels, with a thin veil of `veil` that reaches `wide` pixels. Toward the rim of the view `far` of it lies over
 * everything, because the way through the air is longer there.
 */
export const haze = { rim: '#c4d9e3', color: '#8fb0c8', deep: '#4d7189', thin: 14, fades: 90, over: 10, wide: 70, veil: 0.4, far: 0.2 } as const;

/** Rivers, and lakes as well, freeze below `freezes` degrees. */
export const river = { color: '#3a6875', ice: '#a9bcc6', freezes: -4 } as const;

/**
 * Colors of countries on the map. Those that share a border in any campaign are 8 or more apart where they meet, at every zoom
 * (OKLab x 100, see mapLook.test.ts). They need not go with white text, unlike those of the counters in look.ts.
 */
export const mapColors: Readonly<Record<string, string>> = {
  germany: '#2a416d', ussr: '#b33022', uk: '#6b2455', usa: '#3e712b', france: '#68c7fd', italy: '#09a576', japan: '#c77401',
  china: '#83d1a4', poland: '#824b8b', czechoslovakia: '#527caf', austria: '#b8761c', hungary: '#4d741c', romania: '#dbb244', bulgaria: '#9562a1',
  yugoslavia: '#1c7ab7', greece: '#88d7b8', albania: '#955549', finland: '#8f87c2', sweden: '#a9a14f', norway: '#7348a3', denmark: '#8b6962',
  netherlands: '#8f6968', belgium: '#9ba135', estonia: '#469297', latvia: '#5b6d0a', lithuania: '#ac9519', luxembourg: '#896288', slovakia: '#7486d4',
  switzerland: '#dab093', spain: '#bca08a', portugal: '#368aa3', turkey: '#deb26f', persia: '#7d88b5', ethiopia: '#a5a320', siam: '#826aa8',
  mongolia: '#8982bc', brazil: '#409166', mexico: '#a28749', allies: '#55732c',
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
