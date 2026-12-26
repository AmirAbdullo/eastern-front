import { terrainAt } from '../../core/battle';
import { fromOffset, pointToHex, toOffset, type Point } from '../../core/hex';
import type { BattleState } from '../../core/types';
import { HEX_SIZE, type Rect } from '../camera';
import { groundArea, RIVER, type Layout } from './layout';
import { hash, layeredNoise, mix, smoothstep, valueNoise } from './random';
import { mixTint, numberIn, SUMMER, tintIn, type Season, type Tint, type Year } from './season';

/*
 * The bare ground of a battle, painted pixel by pixel like the base of a diorama: light and shade on the hills,
 * fields in all their shades, water with its banks, and soft edges between all of them.
 *
 * What lies where is worked out on a coarse grid first. The pixels only blend what is there.
 */

/** Map units between two points of the coarse grid. */
const STEP = 2;
/** The sun is at the upper left, as it is for the models. */
const SUN: Point = { x: -0.78, y: -0.62 };

export interface Fields {
  readonly area: Rect;
  readonly cols: number;
  readonly rows: number;
  /** How much of each kind of ground is there, from 0 to 1. The edge is at 0.5. */
  readonly forest: Float32Array;
  readonly hills: Float32Array;
  readonly city: Float32Array;
  readonly sea: Float32Array;
  /** Map units to the middle of the closest river. */
  readonly river: Float32Array;
  readonly height: Float32Array;
  readonly slope: Float32Array;
  /** Light on the ground: 1 is flat land in the sun. */
  readonly light: Float32Array;
}

/** What is at a point of the map. */
export function sample({ area, cols, rows }: Fields, field: Float32Array, { x, y }: Point): number {
  const u = Math.min(Math.max((x - area.x) / STEP, 0), cols - 1.001);
  const v = Math.min(Math.max((y - area.y) / STEP, 0), rows - 1.001);
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const at = j * cols + i;
  const top = mix(field[at]!, field[at + 1]!, u - i);
  return mix(top, mix(field[at + cols]!, field[at + cols + 1]!, u - i), v - j);
}

/** Blurs in one pass each way. Twice of it looks like a soft lens. */
function blur(field: Float32Array, cols: number, rows: number, radius: number): void {
  const r = Math.max(Math.round(radius / STEP), 1);
  const row = new Float32Array(Math.max(cols, rows));
  const pass = (start: number, stride: number, length: number): void => {
    let sum = 0;
    const at = (i: number) => field[start + Math.min(Math.max(i, 0), length - 1) * stride]!;
    for (let i = -r; i <= r; i++) sum += at(i);
    for (let i = 0; i < length; i++) {
      row[i] = sum / (2 * r + 1);
      sum += at(i + r + 1) - at(i - r);
    }
    for (let i = 0; i < length; i++) field[start + i * stride] = row[i]!;
  };
  for (let twice = 0; twice < 2; twice++) {
    for (let j = 0; j < rows; j++) pass(j * cols, 1, cols);
    for (let i = 0; i < cols; i++) pass(i, cols, rows);
  }
}

/** Works out where everything is. */
export function fieldsOf(state: Pick<BattleState, 'map' | 'objectives'>, { seed, rivers }: Layout): Fields {
  const area = groundArea(state.map);
  const [cols, rows] = [Math.ceil(area.width / STEP) + 2, Math.ceil(area.height / STEP) + 2];
  const make = () => new Float32Array(cols * rows);
  const [forest, hills, city, sea, river, height, slope, light] = [make(), make(), make(), make(), make(), make(), make(), make()];
  river.fill(999);

  const kinds: Partial<Record<string, Float32Array>> = { forest, hills, city, sea };
  const { cols: wide, rows: high } = state.map;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [x, y] = [area.x + i * STEP, area.y + j * STEP];
      // Edges wind around the straight sides of the hexes, but never far, because the hexes are what counts.
      const point = {
        x: x + (valueNoise(x / 30, y / 30, seed) - 0.5) * 13 + (valueNoise(x / 9, y / 9, seed + 1) - 0.5) * 5,
        y: y + (valueNoise(x / 30, y / 30, seed + 2) - 0.5) * 13 + (valueNoise(x / 9, y / 9, seed + 3) - 0.5) * 5,
      };
      // Beyond the last hexes, their ground goes on.
      const { col, row } = toOffset(pointToHex(point, HEX_SIZE));
      const hex = fromOffset(Math.min(Math.max(col, 0), wide - 1), Math.min(Math.max(row, 0), high - 1));
      const field = kinds[terrainAt(state as BattleState, hex) ?? ''];
      if (field) field[j * cols + i] = 1;
    }
  }
  blur(forest, cols, rows, 3);
  blur(city, cols, rows, 5);
  blur(sea, cols, rows, 8);
  blur(hills, cols, rows, 11);

  const reach = 44;
  for (const line of rivers) {
    for (let s = 0; s < line.length - 1; s++) {
      const [a, b] = [line[s]!, line[s + 1]!];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = dx * dx + dy * dy || 1;
      const from = (v: number, start: number) => Math.max(Math.floor((v - reach - start) / STEP), 0);
      const to = (v: number, start: number, most: number) => Math.min(Math.ceil((v + reach - start) / STEP), most - 1);
      for (let j = from(Math.min(a.y, b.y), area.y); j <= to(Math.max(a.y, b.y), area.y, rows); j++) {
        for (let i = from(Math.min(a.x, b.x), area.x); i <= to(Math.max(a.x, b.x), area.x, cols); i++) {
          const [px, py] = [area.x + i * STEP - a.x, area.y + j * STEP - a.y];
          const t = Math.min(Math.max((px * dx + py * dy) / long, 0), 1);
          const away = Math.hypot(px - t * dx, py - t * dy);
          const at = j * cols + i;
          if (away < river[at]!) river[at] = away;
        }
      }
    }
  }

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const at = j * cols + i;
      const [x, y] = [area.x + i * STEP, area.y + j * STEP];
      const dome = smoothstep(0.06, 0.96, hills[at]!);
      // Ridges and gullies
      const ridge = 1 - Math.abs(2 * layeredNoise(x / 34, y / 34, 4, seed + 20) - 1);
      const roll = layeredNoise(x / 95, y / 95, 2, seed + 30) * 7;
      const river_ = 5 * (1 - smoothstep(RIVER * 0.6, RIVER * 2.1, river[at]!));
      height[at] = roll + dome * (8 + 13 * ridge * ridge) - river_ * 0.6 - 5 * smoothstep(0.3, 0.7, sea[at]!) + 1.4 * smoothstep(0.3, 0.7, forest[at]!);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const at = j * cols + i;
      const h = (di: number, dj: number) => height[Math.min(Math.max(j + dj, 0), rows - 1) * cols + Math.min(Math.max(i + di, 0), cols - 1)]!;
      const [gx, gy] = [(h(1, 0) - h(-1, 0)) / (2 * STEP), (h(0, 1) - h(0, -1)) / (2 * STEP)];
      slope[at] = Math.hypot(gx, gy);
      const lit = (1 + 1.05 * (gx * -SUN.x + gy * -SUN.y)) / Math.sqrt(1 + gx * gx + gy * gy);
      // Whatever stands higher toward the sun throws its shadow here.
      let hidden = 0;
      for (let s = 2; s <= 14; s += 2) hidden = Math.max(hidden, h(Math.round(SUN.x * s), Math.round(SUN.y * s)) - h(0, 0) - s * STEP * 0.42);
      light[at] = Math.min(Math.max(lit, 0.56), 1.26) * (1 - 0.3 * Math.min(hidden / 5, 1));
    }
  }
  return { area, cols, rows, forest, hills, city, sea, river, height, slope, light };
}

/* ---------- Farmland ---------- */

/** Fields that belong together lie the same way. */
interface Farm extends Point {
  readonly cos: number;
  readonly sin: number;
  readonly wide: number;
  readonly high: number;
}

const FARM = 176;
/** Grass holds the ground together, and bare earth turns to mud. */
const [GROWN, BARE] = [0.34, 0.6];
/** What is on a field through the year, how clearly its rows show, and how much of it can turn to mud. */
const CROPS: readonly { readonly color: Year<Tint>; readonly rows: Year<number>; readonly soft: number }[] = [
  // Ripe wheat. In spring it is young, and in autumn it is stubble.
  { color: { summer: [198, 178, 108], spring: [128, 154, 82], autumn: [184, 158, 98], winter: [158, 142, 104] }, rows: { summer: 0.04, spring: 0.06, autumn: 0.07, winter: 0.06 }, soft: GROWN },
  // Stubble, which is plowed before the winter
  { color: { summer: [184, 170, 114], spring: [128, 102, 72], autumn: [118, 92, 64], winter: [128, 108, 82] }, rows: { summer: 0.06, spring: 0.1, autumn: 0.13, winter: 0.11 }, soft: BARE },
  // Young rye. That of the next year comes up in autumn.
  { color: { summer: [156, 163, 98], spring: [150, 166, 92], autumn: [138, 142, 80], winter: [134, 132, 90] }, rows: { summer: 0.04, spring: 0.05, autumn: 0.07, winter: 0.06 }, soft: GROWN },
  // Plowed
  { color: { summer: [160, 134, 94], spring: [120, 94, 66], autumn: [108, 83, 58], winter: [118, 98, 75] }, rows: { summer: 0.09, spring: 0.11, autumn: 0.13, winter: 0.12 }, soft: BARE },
  // Clover
  { color: { summer: [142, 156, 90], spring: [112, 140, 72], autumn: [150, 142, 86], winter: [142, 131, 95] }, rows: { summer: 0.03, spring: 0.03, autumn: 0.04, winter: 0.04 }, soft: GROWN },
  // Meadow
  { color: { summer: [172, 167, 106], spring: [154, 162, 98], autumn: [176, 155, 97], winter: [158, 144, 106] }, rows: { summer: 0.02, spring: 0.02, autumn: 0.03, winter: 0.02 }, soft: GROWN },
  // Harrowed
  { color: { summer: [172, 148, 102], spring: [142, 116, 82], autumn: [132, 105, 73], winter: [136, 116, 88] }, rows: { summer: 0.07, spring: 0.09, autumn: 0.1, winter: 0.09 }, soft: BARE },
  // Pasture
  { color: { summer: [160, 165, 102], spring: [138, 152, 88], autumn: [163, 149, 91], winter: [150, 137, 101] }, rows: { summer: 0.02, spring: 0.02, autumn: 0.02, winter: 0.02 }, soft: GROWN },
];
/** Grass where it is lush, and how much of each color comes on top where it is dry. */
const GRASS: Year<Tint> = { summer: [138, 146, 84], spring: [122, 140, 74], autumn: [150, 134, 80], winter: [136, 122, 88] };
const DRY: Year<Tint> = { summer: [40, 16, 16], spring: [36, 16, 16], autumn: [34, 22, 20], winter: [28, 24, 20] };
/** Between two fields */
const STRIP: Year<Tint> = { summer: [112, 124, 70], spring: [102, 130, 60], autumn: [130, 114, 66], winter: [114, 101, 72] };
const HILLS: Year<Tint> = { summer: [158, 143, 88], spring: [142, 146, 80], autumn: [162, 134, 82], winter: [146, 128, 92] };
const WOODS: Year<Tint> = { summer: [70, 86, 50], spring: [90, 98, 56], autumn: [116, 80, 42], winter: [92, 77, 57] };
/** Where the river waters it, and right at the water */
const LUSH: Year<Tint> = { summer: [104, 128, 70], spring: [96, 134, 62], autumn: [126, 116, 66], winter: [116, 104, 74] };
const BANK: Year<Tint> = { summer: [168, 150, 108], spring: [140, 118, 84], autumn: [134, 111, 78], winter: [138, 120, 92] };
const YARD: Year<Tint> = { summer: [134, 140, 90], spring: [126, 140, 82], autumn: [140, 122, 82], winter: [130, 117, 90] };
/** Rain and melted snow stand on wet earth, and the sky is in them. */
const WET: Tint = [94, 73, 51];
const PUDDLE: Tint = [142, 150, 152];

const farms = new Map<string, Farm>();
function farmAt(i: number, j: number, seed: number): Farm {
  const key = `${i} ${j} ${seed}`;
  let farm = farms.get(key);
  if (!farm) {
    if (farms.size > 2000) farms.clear();
    const angle = (hash(i, j, seed + 2) - 0.5) * 2.2;
    farms.set(key, farm = {
      x: (i + 0.15 + 0.7 * hash(i, j, seed)) * FARM,
      y: (j + 0.15 + 0.7 * hash(i, j, seed + 1)) * FARM,
      cos: Math.cos(angle), sin: Math.sin(angle),
      wide: 62 + 46 * hash(i, j, seed + 3),
      high: 27 + 17 * hash(i, j, seed + 4),
    });
  }
  return farm;
}

/** The farm a point belongs to, and how close the next one is. */
function closestFarm(x: number, y: number, seed: number): { farm: Farm; margin: number } {
  const [ci, cj] = [Math.floor(x / FARM), Math.floor(y / FARM)];
  let [best, least, second]: [Farm | null, number, number] = [null, Infinity, Infinity];
  for (let j = cj - 1; j <= cj + 1; j++) {
    for (let i = ci - 1; i <= ci + 1; i++) {
      const farm = farmAt(i, j, seed);
      const away = Math.hypot(farm.x - x, farm.y - y);
      if (away < least) [best, least, second] = [farm, away, least];
      else if (away < second) second = away;
    }
  }
  return { farm: best!, margin: second - least };
}

/** The field a point is in: a number that stands for it, how far its edge is, and how far along its rows the point is. */
function parcelAt(farm: Farm, x: number, y: number): { id: number; edge: number; across: number } {
  const [dx, dy] = [x - farm.x, y - farm.y];
  const u = dx * farm.cos + dy * farm.sin;
  const v = -dx * farm.sin + dy * farm.cos;
  const row = Math.floor(v / farm.high);
  const shifted = u + hash(row, farm.x | 0) * farm.wide;
  const col = Math.floor(shifted / farm.wide);
  const [a, b] = [shifted - col * farm.wide, v - row * farm.high];
  return { id: hash(col, row, (farm.x + farm.y) | 0), edge: Math.min(a, farm.wide - a, b, farm.high - b), across: v };
}

/** Whether a hedge grows at a point, for the bushes that are planted along it. */
export function hedgeAt(x: number, y: number, seed: number): boolean {
  const { farm, margin } = closestFarm(x, y, seed);
  if (margin < 3) return margin < 1.6;
  const { id, edge } = parcelAt(farm, x, y);
  return edge < 1.3 && id > 0.5;
}

/** How much of the ground at a point is farmed. */
export function farmed(fields: Fields, at: Point): number {
  const { forest, hills, city, sea, river } = fields;
  return (1 - smoothstep(0.2, 0.45, sample(fields, forest, at))) * (1 - smoothstep(0.1, 0.3, sample(fields, hills, at))) *
    (1 - smoothstep(0.35, 0.6, sample(fields, city, at))) * (1 - smoothstep(0.12, 0.26, sample(fields, sea, at))) *
    smoothstep(RIVER * 1.4, RIVER * 2.1, sample(fields, river, at));
}

/* ---------- Pixels ---------- */

/** Noise in a square that repeats, from -1 to 1. Looking it up is much faster than making it. */
const TILE = 256;
let tiles: { grain: Float32Array; cloud: Float32Array } | null = null;
function noiseTiles(): { grain: Float32Array; cloud: Float32Array } {
  if (tiles) return tiles;
  const [grain, cloud] = [new Float32Array(TILE * TILE), new Float32Array(TILE * TILE)];
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      grain[y * TILE + x] = (valueNoise(x / 2, y / 2, 71, TILE / 2) + hash(x, y, 72) + valueNoise(x / 4, y / 4, 73, TILE / 4)) / 1.5 - 1;
      cloud[y * TILE + x] = (layeredNoise(x / 32, y / 32, 4, 74, TILE / 32) - 0.5) * 2.4;
    }
  }
  return (tiles = { grain, cloud });
}

/** The noise at a spot between the numbers of a tile, for edges that have to be smooth. */
function between(tile: Float32Array, x: number, y: number): number {
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [x - col, y - row];
  const [left, right, upper, lower] = [col & 255, (col + 1) & 255, (row & 255) * TILE, ((row + 1) & 255) * TILE];
  const top = tile[upper + left]! * (1 - across) + tile[upper + right]! * across;
  return top * (1 - down) + (tile[lower + left]! * (1 - across) + tile[lower + right]! * across) * down;
}

/** A few lines of the finished picture */
export interface Band {
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

/** Width and height of the picture of an area, with so many pixels for each map unit. */
export const pictureSize = (area: Rect, pixels: number): readonly [number, number] => [Math.round(area.width * pixels), Math.round(area.height * pixels)];

/** Paints the ground with so many pixels for each map unit, a band at a time, so that others get their turn in between. */
export function* paintGround(fields: Fields, seed: number, pixels: number, season: Season = SUMMER): Generator<Band> {
  const { area, cols } = fields;
  const [width, height] = pictureSize(area, pixels);
  const { grain, cloud } = noiseTiles();
  const layers = [fields.forest, fields.hills, fields.city, fields.sea, fields.river, fields.light, fields.height, fields.slope] as const;
  /** One line of the coarse grid for each layer. */
  const lines = layers.map(() => new Float32Array(cols));
  const [forests, hills, cities, seas, rivers, lights, heights, slopes] = lines as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
  const BAND = 24;
  const { snow, ice } = season;
  /** A little rain is enough to make fields dark. */
  const wetness = season.mud ** 0.7;
  const crops = CROPS.map(({ color, rows, soft }) => ({
    color: mixTint(tintIn(season, color), WET, soft * wetness), rows: numberIn(season, rows) * (1 + 0.5 * wetness), bare: soft === BARE,
  }));
  /** The color of something in this season, and in wet earth. */
  const seasonal = (year: Year<Tint>, soft = 0): Tint => mixTint(tintIn(season, year), WET, soft * wetness);
  const [grass, dries, strips, hilly] = [seasonal(GRASS, 0.2), seasonal(DRY), seasonal(STRIP, 0.2), seasonal(HILLS, 0.2)];
  const [woods, lushes, banks, yards] = [seasonal(WOODS), seasonal(LUSH), seasonal(BANK), seasonal(YARD, 0.4)];
  /** The river is gray under the sky of autumn, and brown from the earth that the rain washes into it. Its colors at the bank and in the middle. */
  const [shallow, middle] = ([[[110, 152, 152], [96, 118, 119]], [[58, 108, 126], [62, 87, 97]]] as const).map(([bright, gray]) =>
    mixTint(mixTint(bright, gray, 0.85 * Math.min(season.autumn + season.winter, 1)), [112, 104, 84], 0.45 * wetness)) as [Tint, Tint];
  const unit = 1 / pixels;

  for (let top = 0; top < height; top += BAND) {
    const band = Math.min(BAND, height - top);
    const data = new Uint8ClampedArray(width * band * 4);
    for (let line = 0; line < band; line++) {
      const py = top + line;
      const y = area.y + (py + 0.5) * unit;
      const v = (y - area.y) / STEP;
      const j = Math.floor(v);
      const down = v - j;
      for (let n = 0; n < layers.length; n++) {
        const [layer, to] = [layers[n]!, lines[n]!];
        for (let i = 0; i < cols; i++) {
          const a = layer[j * cols + i]!;
          to[i] = a + (layer[(j + 1) * cols + i]! - a) * down;
        }
      }
      let farm: Farm | null = null;
      let until = -Infinity;
      let margin = 0;
      let crop = crops[0]!;
      let parcel = NaN;
      let lane = 0;
      let offset = 0;

      for (let px = 0; px < width; px++) {
        const x = area.x + (px + 0.5) * unit;
        const u = (x - area.x) / STEP;
        const i = Math.floor(u);
        const f = u - i;
        const forest = forests[i]! + (forests[i + 1]! - forests[i]!) * f;
        const hill = hills[i]! + (hills[i + 1]! - hills[i]!) * f;
        const city = cities[i]! + (cities[i + 1]! - cities[i]!) * f;
        const sea = seas[i]! + (seas[i + 1]! - seas[i]!) * f;
        const river = rivers[i]! + (rivers[i + 1]! - rivers[i]!) * f;
        let light = lights[i]! + (lights[i + 1]! - lights[i]!) * f;
        const g = grain[(py & 255) * TILE + (px & 255)]!;
        const c = cloud[((py >> 1) & 255) * TILE + ((px >> 1) & 255)]!;
        const wide = cloud[(((py / 7) | 0) & 255) * TILE + (((px / 7) | 0) & 255)]!;

        // Grass, greener here and drier there
        const dry = 0.5 + 0.42 * wide + 0.16 * c;
        let r = grass[0] + dries[0] * dry;
        let gr = grass[1] + dries[1] * dry;
        let b = grass[2] + dries[2] * dry;
        /** Snow lies thinner on what the plow has thrown up. */
        let ridge = 0;

        // Fields
        let fields_ = 1;
        if (forest > 0.2) fields_ *= 1 - smoothstep(0.2, 0.45, forest);
        if (hill > 0.1) fields_ *= 1 - smoothstep(0.1, 0.3, hill);
        if (city > 0.35) fields_ *= 1 - smoothstep(0.35, 0.6, city);
        if (sea > 0.12) fields_ *= 1 - smoothstep(0.12, 0.26, sea);
        if (river < RIVER * 2.1) fields_ *= smoothstep(RIVER * 1.4, RIVER * 2.1, river);
        if (fields_ > 0.02) {
          if (x > until) {
            ({ farm, margin } = closestFarm(x, y, seed));
            // Nothing can change until the border is reached, at half of the difference.
            until = x + Math.max(margin / 2 - 0.5, 0);
            parcel = NaN;
          }
          const { cos, sin, wide: long, high } = farm!;
          const [dx, dy] = [x - farm!.x, y - farm!.y];
          const along = dx * cos + dy * sin;
          const across = -dx * sin + dy * cos;
          const row = Math.floor(across / high);
          if (row !== lane || parcel !== parcel) {
            lane = row;
            offset = hash(row, farm!.x | 0) * long;
          }
          const shifted = along + offset;
          const col = Math.floor(shifted / long);
          const now = row * 1000 + col;
          if (now !== parcel) {
            parcel = now;
            crop = crops[Math.floor(hash(col, row, (farm!.x + farm!.y) | 0) * crops.length)]!;
          }
          const [p, q] = [shifted - col * long, across - row * high];
          const edge = Math.min(p, long - p, q, high - q, Math.max(until - x, margin / 2) + 0.4);
          const rows = Math.sin(across * 1.75 + 0.6 * c) * crop.rows;
          const part = fields_ * 0.8;
          const shade = 1 + rows + 0.05 * c;
          r += (crop.color[0] * shade - r) * part;
          gr += (crop.color[1] * shade - gr) * part;
          b += (crop.color[2] * shade - b) * part;
          // A grassy strip between two fields
          if (edge < 1.8) {
            const strip = (1 - smoothstep(0.5, 1.8, edge + 0.5 * g)) * fields_ * 0.75;
            r += (strips[0] - r) * strip;
            gr += (strips[1] - gr) * strip;
            b += (strips[2] - b) * strip;
          }
          if (snow > 0) ridge = rows * fields_ * 0.8;
          // Where a field is low, it is soaked, and in the middle of that water stands on it.
          if (wetness > 0 && edge > 1) {
            const low = 0.28 * wetness - 0.55 * wide - 0.5 * c - 0.02 * edge * (edge < 6 ? 6 - edge : 0);
            const damp = smoothstep(0.3, 0.62, low) * fields_ * (crop.bare ? 0.6 : 0.4) * Math.min(wetness * 1.7, 1);
            r += (WET[0] - r) * damp;
            gr += (WET[1] - gr) * damp;
            b += (WET[2] - b) * damp;
            // The ridges between the furrows look out of it.
            const pool = smoothstep(0.66, 0.76, low - 0.035 * Math.sin(across * 1.75 + 0.6 * c) + 0.02 * g) * fields_ * 0.8 * Math.min(wetness * 1.7, 1);
            const sky = 0.94 + 0.2 * smoothstep(0.76, 1, low);
            r += (PUDDLE[0] * sky - r) * pool;
            gr += (PUDDLE[1] * sky - gr) * pool;
            b += (PUDDLE[2] * sky - b) * pool;
          }
        }

        // Hills: dry grass, bare rock where it is steep, and lines of equal height
        if (hill > 0.06) {
          const part = smoothstep(0.08, 0.5, hill + 0.05 * c);
          const slope = slopes[i]! + (slopes[i + 1]! - slopes[i]!) * f;
          const rock = smoothstep(0.5, 1.05, slope + 0.35 * c + 0.12 * g) * part;
          const high = heights[i]! + (heights[i + 1]! - heights[i]!) * f;
          const [warm, crest] = [1 + 0.12 * c, smoothstep(14, 26, high)];
          r += ((hilly[0] + 26 * crest) * warm - r) * part * 0.9;
          gr += ((hilly[1] + 10 * crest) * warm - gr) * part * 0.9;
          b += ((hilly[2] + 16 * crest) * warm - b) * part * 0.9;
          r += (163 - r) * rock * 0.6;
          gr += (150 - gr) * rock * 0.6;
          b += (128 - b) * rock * 0.6;
          const level = high / 4.5;
          const line_ = Math.abs(level - Math.round(level)) * 4.5 / Math.max(slope, 0.12);
          if (line_ < 0.75) light *= 1 - 0.2 * part * (1 - line_ / 0.75);
        }

        // Under the trees it is dark.
        if (forest > 0.25) {
          const part = smoothstep(0.32, 0.55, forest + 0.05 * g + 0.05 * c);
          r += (woods[0] + 12 * c - r) * part;
          gr += (woods[1] + 12 * c - gr) * part;
          b += (woods[2] + 6 * c - b) * part;
        }

        if (city > 0.25) {
          const part = smoothstep(0.36, 0.62, city + 0.06 * c);
          const yard = smoothstep(0.1, 0.5, c);
          r += (mix(170, yards[0], yard) + 6 * g - r) * part;
          gr += (mix(157, yards[1], yard) + 6 * g - gr) * part;
          b += (mix(130, yards[2], yard) + 6 * g - b) * part;
          light = mix(light, 1, part * 0.6);
        }

        let white = 0;
        if (snow > 0) {
          // The wind has left it thin on furrows, crests and yards, and thick in the hollows. What is below still shows a little.
          const thin = smoothstep(0.35, 0.9, 0.5 - 0.5 * wide + 0.3 * g) * 0.35 + 0.3 * smoothstep(0.4, 0.7, city) + 0.34 * smoothstep(0.35, 0.6, forest);
          // When there is only a little, it lies in patches, and longest in the shade of the woods.
          const patch = 0.5 + 0.34 * wide + 0.24 * c - 0.2 * Math.min(forest * 2, 1);
          white = smoothstep(patch - 0.14, patch + 0.14, snow * 1.3 - 0.15);
          const cover = (0.85 - thin - 0.18 * c * (hill > 0.1 ? 1.6 : 1) - ridge) * white;
          // Around a patch that melts the ground is dark.
          const melts = 1.2 * white * (1 - white);
          r += (WET[0] - r) * melts;
          gr += (WET[1] - gr) * melts;
          b += (WET[2] - b) * melts;
          const deep = 0.965 + 0.035 * wide;
          r += (232 * deep - r) * cover;
          gr += (238 * deep - gr) * cover;
          b += (243 * deep - b) * cover;
        }

        // The river: a dark green bank, mud, then water that is deeper in the middle
        if (river < 26) {
          const half = RIVER + 1.6 * c;
          const lush = (1 - smoothstep(half + 2, half + 12, river + 3 * c)) * 0.75 * (1 - white);
          r += (lushes[0] - r) * lush;
          gr += (lushes[1] - gr) * lush;
          b += (lushes[2] - b) * lush;
          // Mud along the water. In snow, this slope of the bank lies in the shade.
          const mud = (1 - smoothstep(half + 0.8, half + 3.2, river)) * 0.9;
          r += (mix(banks[0], 146, white) - r) * mud;
          gr += (mix(banks[1], 156, white) - gr) * mud;
          b += (mix(banks[2], 166, white) - b) * mud;
          const wet = 1 - smoothstep(half - 0.5, half + 0.7, river);
          if (wet > 0) {
            const deep = Math.sqrt(1 - smoothstep(0, half, river));
            const swirl = 1 + 0.07 * c + 0.03 * g;
            let wr = mix(shallow[0], middle[0], deep) * swirl;
            let wg = mix(shallow[1], middle[1], deep) * swirl;
            let wb = mix(shallow[2], middle[2], deep) * swirl;
            if (ice > 0) {
              // It freezes from the banks. The middle, where the water is fastest, stays open for long stretches even in January.
              // `wide` and `c` are steps of some pixels, and a rim that follows them would be a saw. So here is what they are in between.
              const [long, short] = [between(cloud, px / 7, py / 7), between(cloud, px / 9 + 70, py / 9 + 30)];
              const aside = river / half + 0.09 * short;
              const gap = 1.25 * (0.92 - ice ** 0.6) + 0.68 * smoothstep(0.4, 0.82, 0.5 + 0.55 * long + 0.06 * short);
              const frozen = smoothstep(gap - 0.08, gap + 0.06, aside + 0.015 * g);
              // Snow has blown over parts of the ice, cracks run through it, and along the banks it is gray.
              const blown = smoothstep(0.02, 0.4, 0.8 * c - 0.5 * wide + 0.15 * g) * 0.75 * Math.min(snow * 1.4, 1);
              const crack = 1 - smoothstep(0.012, 0.05, Math.abs(cloud[((py + 90) & 255) * TILE + ((px + 40) & 255)]! - 0.14));
              const tone = (1 - 0.3 * smoothstep(0.74, 0.98, aside)) * (1 - 0.2 * crack * (1 - blown)) *
                (1 + 0.14 * (1 - smoothstep(0, 0.16, Math.abs(aside - gap - 0.1)))) * (1 + 0.05 * wide + 0.02 * g);
              const cold = Math.min(ice * 2, 1);
              wr = mix(mix(wr, 40 + 8 * c, cold), mix(158, 212, blown) * tone, frozen);
              wg = mix(mix(wg, 62 + 8 * c, cold), mix(181, 223, blown) * tone, frozen);
              wb = mix(mix(wb, 76 + 8 * c, cold), mix(196, 232, blown) * tone, frozen);
            }
            r += (wr - r) * wet;
            gr += (wg - gr) * wet;
            b += (wb - b) * wet;
            light = mix(light, 1, wet * 0.7);
          }
        }

        // The coast: dunes, dry sand, wet sand, then water that gets deeper
        if (sea > 0.08) {
          const s = sea + 0.012 * c;
          const sand = smoothstep(0.12, 0.22, s + 0.02 * g) * mix(1, smoothstep(0.24, 0.42, s + 0.03 * g), white);
          r += (222 + 8 * g - r) * sand;
          gr += (203 + 8 * g - gr) * sand;
          b += (154 + 7 * g - b) * sand;
          const damp = smoothstep(0.4, 0.47, s);
          r += (178 - r) * damp * 0.8;
          gr += (156 - gr) * damp * 0.8;
          b += (112 - b) * damp * 0.8;
          const wet = smoothstep(0.468, 0.482, s);
          if (sand > 0) light = mix(light, 1, sand * 0.8);
          if (wet > 0) {
            const deep = smoothstep(0.47, 0.98, s);
            // Swell, seen from above
            const swell = Math.sin((x * 0.32 + y * 0.95) * 0.34 + 2.4 * c + 1.4 * wide) * 0.045 + Math.sin((y - x * 0.2) * 0.9 + 3 * c) * 0.022;
            const shade = 1 + swell + 0.025 * g + 0.07 * wide;
            const shoal = Math.min(deep * 2, 1);
            const depth = Math.max(deep * 2 - 1, 0);
            r += (mix(mix(142, 84, shoal), 46, depth) * shade - r) * wet;
            gr += (mix(mix(180, 138, shoal), 90, depth) * shade - gr) * wet;
            b += (mix(mix(166, 146, shoal), 110, depth) * shade - b) * wet;
          }
        }

        light *= 1 + 0.045 * g;
        const at = (line * width + px) * 4;
        // Warm light and cool shadows
        const cool = Math.max(1 - light, 0);
        data[at] = r * (light - 0.05 * cool);
        data[at + 1] = gr * light;
        data[at + 2] = b * (light + 0.16 * cool);
        data[at + 3] = 255;
      }
    }
    yield { top, width, height: band, data };
  }
}
