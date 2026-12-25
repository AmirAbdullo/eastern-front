import { terrainAt } from '../../core/battle';
import { fromOffset, pointToHex, toOffset, type Point } from '../../core/hex';
import type { BattleState } from '../../core/types';
import { HEX_SIZE, type Rect } from '../camera';
import { groundArea, RIVER, type Layout } from './layout';
import { hash, layeredNoise, mix, smoothstep, valueNoise } from './random';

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
type Tint = readonly [number, number, number];
/** What grows there, and how clearly its rows show. */
const CROPS: readonly { readonly color: Tint; readonly rows: number }[] = [
  { color: [198, 178, 108], rows: 0.04 }, // Ripe wheat
  { color: [184, 170, 114], rows: 0.06 }, // Stubble
  { color: [156, 163, 98], rows: 0.04 }, // Young rye
  { color: [160, 134, 94], rows: 0.09 }, // Plowed
  { color: [142, 156, 90], rows: 0.03 }, // Clover
  { color: [172, 167, 106], rows: 0.02 }, // Meadow
  { color: [172, 148, 102], rows: 0.07 }, // Harrowed
  { color: [160, 165, 102], rows: 0.02 }, // Pasture
];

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
export function* paintGround(fields: Fields, seed: number, pixels: number, snow = false): Generator<Band> {
  const { area, cols } = fields;
  const [width, height] = pictureSize(area, pixels);
  const { grain, cloud } = noiseTiles();
  const layers = [fields.forest, fields.hills, fields.city, fields.sea, fields.river, fields.light, fields.height, fields.slope] as const;
  /** One line of the coarse grid for each layer. */
  const lines = layers.map(() => new Float32Array(cols));
  const [forests, hills, cities, seas, rivers, lights, heights, slopes] = lines as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
  const BAND = 24;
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
      let crop = CROPS[0]!;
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
        let r = 138 + 40 * dry;
        let gr = 146 + 16 * dry;
        let b = 84 + 16 * dry;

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
            crop = CROPS[Math.floor(hash(col, row, (farm!.x + farm!.y) | 0) * CROPS.length)]!;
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
            r += (112 - r) * strip;
            gr += (124 - gr) * strip;
            b += (70 - b) * strip;
          }
        }

        // Hills: dry grass, bare rock where it is steep, and lines of equal height
        if (hill > 0.06) {
          const part = smoothstep(0.08, 0.5, hill + 0.05 * c);
          const slope = slopes[i]! + (slopes[i + 1]! - slopes[i]!) * f;
          const rock = smoothstep(0.5, 1.05, slope + 0.35 * c + 0.12 * g) * part;
          const high = heights[i]! + (heights[i + 1]! - heights[i]!) * f;
          const [warm, crest] = [1 + 0.12 * c, smoothstep(14, 26, high)];
          r += ((158 + 26 * crest) * warm - r) * part * 0.9;
          gr += ((143 + 10 * crest) * warm - gr) * part * 0.9;
          b += ((88 + 16 * crest) * warm - b) * part * 0.9;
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
          r += (70 + 12 * c - r) * part;
          gr += (86 + 12 * c - gr) * part;
          b += (50 + 6 * c - b) * part;
        }

        if (city > 0.25) {
          const part = smoothstep(0.36, 0.62, city + 0.06 * c);
          const yard = smoothstep(0.1, 0.5, c);
          r += (mix(170, 134, yard) + 6 * g - r) * part;
          gr += (mix(157, 140, yard) + 6 * g - gr) * part;
          b += (mix(130, 90, yard) + 6 * g - b) * part;
          light = mix(light, 1, part * 0.6);
        }

        if (snow) {
          // The wind has left it thin on furrows, crests and yards, and thick in the hollows. What is below still shows a little.
          const thin = smoothstep(0.35, 0.9, 0.5 - 0.5 * wide + 0.3 * g) * 0.35 + 0.3 * smoothstep(0.4, 0.7, city) + 0.34 * smoothstep(0.35, 0.6, forest);
          const cover = 0.85 - thin - 0.18 * c * (hill > 0.1 ? 1.6 : 1);
          const deep = 0.965 + 0.035 * wide;
          r += (232 * deep - r) * cover;
          gr += (238 * deep - gr) * cover;
          b += (243 * deep - b) * cover;
        }

        // The river: a dark green bank, mud, then water that is deeper in the middle
        if (river < 26) {
          const half = RIVER + 1.6 * c;
          if (!snow) {
            const lush = 1 - smoothstep(half + 2, half + 12, river + 3 * c);
            r += (104 - r) * lush * 0.75;
            gr += (128 - gr) * lush * 0.75;
            b += (70 - b) * lush * 0.75;
          }
          // Mud along the water, or ice
          const mud = 1 - smoothstep(half + 0.8, half + 3.2, river);
          r += ((snow ? 196 : 168) - r) * mud * 0.9;
          gr += ((snow ? 212 : 150) - gr) * mud * 0.9;
          b += ((snow ? 222 : 108) - b) * mud * 0.9;
          const wet = 1 - smoothstep(half - 0.5, half + 0.7, river);
          if (wet > 0) {
            const deep = 1 - smoothstep(0, half, river);
            const swirl = 1 + 0.07 * c + 0.03 * g;
            r += (mix(110, 58, Math.sqrt(deep)) * swirl - r) * wet;
            gr += (mix(152, 108, Math.sqrt(deep)) * swirl - gr) * wet;
            b += (mix(152, 126, Math.sqrt(deep)) * swirl - b) * wet;
            light = mix(light, 1, wet * 0.7);
          }
        }

        // The coast: dunes, dry sand, wet sand, then water that gets deeper
        if (sea > 0.08) {
          const s = sea + 0.012 * c;
          const sand = smoothstep(0.12, 0.22, s + 0.02 * g) * (snow ? smoothstep(0.24, 0.42, s + 0.03 * g) : 1);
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
