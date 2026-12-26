/*
 * What the ground looks like close up: eleven pictures that repeat, worked out from formulas and chance. Each is a landscape of
 * its own with heights, and the heights become normals. There is no light in them, because the sun of the map moves.
 * scripts/map/paint/detail.mjs draws them as sheets to look at.
 */

/** Pixels on a side. A power of two, so that whatever leaves on one side comes back on the other with a single `&`. */
export const SIZE = 1024;
const [COUNT, MASK] = [SIZE * SIZE, SIZE - 1];

/** In the order of the texture: the biomes as in data/mapLook.ts, and then what is not a biome. */
export const layers = ['conifer', 'broadleaf', 'fields', 'steppe', 'scrub', 'sand', 'tundra', 'marsh', 'rock', 'snow', 'town'] as const;
export type LayerName = (typeof layers)[number];

/** A number for every pixel. */
type Field = Float32Array;
type Pair = readonly [number, number];

/** A piece of land, with all lengths in pixels. */
interface Land {
  /** How high it is, for the normals. */
  readonly height: Field;
  /** How light it is by itself. Only the differences count: the mean becomes neutral. */
  readonly tone: Field;
  /** How far the tone moves from neutral, as the usual distance. */
  readonly contrast: number;
  /** What the shader gets as height, from 0 to 1. What each layer means by it stands at the layer. */
  readonly top: Field;
}

/* ---------- Chance, noise and fields that repeat ---------- */

const random = (seed: number) => (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
};

/** Always the same number from 0 to 1 for the same three. */
const chance = (a: number, b: number, c: number): number => {
  let mixed = Math.imul(a ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(b + 0x165667b1, 0x9e3779b1) ^ Math.imul(c + 0x3c6ef372, 0x85ebca6b);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x2c1b3c6d);
  mixed = Math.imul(mixed ^ (mixed >>> 12), 0x297a2d39);
  return ((mixed ^ (mixed >>> 15)) >>> 0) / 2 ** 32;
};

const clamp = (value: number): number => Math.min(Math.max(value, 0), 1);
const smooth = (from: number, to: number, value: number): number => {
  const part = clamp((value - from) / (to - from));
  return part * part * (3 - 2 * part);
};
const mix = (a: number, b: number, share: number): number => a + (b - a) * share;

function fieldOf(value: (i: number, x: number, y: number) => number): Field {
  const field = new Float32Array(COUNT);
  for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) field[i] = value(i, x, y);
  return field;
}

/** `a * p + b * q` is the largest number that divides both. */
function commonOf(p: number, q: number): [common: number, a: number, b: number] {
  if (q === 0) return p < 0 ? [-p, -1, 0] : [p, 1, 0];
  const [common, a, b] = commonOf(q, p % q);
  return [common, b, a - Math.trunc(p / q) * b];
}

/**
 * Soft noise around 0 that repeats after `SIZE`. `along` says how many of its cells lie on the way across the picture and how
 * many on the way down, and `beside` the same for the other side of the cells. So they may lie at any angle and be longer than
 * wide, and still fit at the seam. Cells that all lie straight would show as a grid.
 */
function noise(seed: number, along: Pair, beside: Pair = [-along[1], along[0]]): Field {
  const [[p, q], [r, s]] = [along, beside];
  const [columns, a, b] = commonOf(p, q);
  const slant = a * r + b * s;
  const rows = Math.abs(p * s - q * r) / columns;
  const next = random(seed);
  const slopes = new Float32Array(columns * rows * 2);
  for (let i = 0; i < slopes.length; i += 2) {
    const turn = next() * Math.PI * 2;
    [slopes[i], slopes[i + 1]] = [Math.cos(turn) * 1.5, Math.sin(turn) * 1.5];
  }
  /** Corners of cells that lie on each other when the picture repeats are the same corner. */
  const cornerOf = (column: number, row: number): number => {
    const times = Math.floor(column / columns);
    const own = (row - times * slant) % rows;
    return ((column - times * columns) * rows + (own < 0 ? own + rows : own)) * 2;
  };
  const field = new Float32Array(COUNT);
  // This runs a hundred million times, so it is written for speed.
  for (let y = 0, i = 0; y < SIZE; y++) {
    let [column, row, c00, c10, c01, c11] = [NaN, NaN, 0, 0, 0, 0];
    for (let x = 0; x < SIZE; x++, i++) {
      const u = (p * x + q * y) / SIZE;
      const v = (r * x + s * y) / SIZE;
      const cu = Math.floor(u);
      const cv = Math.floor(v);
      if (cu !== column || cv !== row) {
        column = cu;
        row = cv;
        c00 = cornerOf(cu, cv);
        c10 = cornerOf(cu + 1, cv);
        c01 = cornerOf(cu, cv + 1);
        c11 = cornerOf(cu + 1, cv + 1);
      }
      const fu = u - cu;
      const fv = v - cv;
      const eu = fu * fu * fu * (fu * (fu * 6 - 15) + 10);
      const above = slopes[c00]! * fu + slopes[c00 + 1]! * fv;
      const below = slopes[c01]! * fu + slopes[c01 + 1]! * (fv - 1);
      const top = above + (slopes[c10]! * (fu - 1) + slopes[c10 + 1]! * fv - above) * eu;
      const bottom = below + (slopes[c11]! * (fu - 1) + slopes[c11 + 1]! * (fv - 1) - below) * eu;
      field[i] = top + (bottom - top) * fv * fv * fv * (fv * (fv * 6 - 15) + 10);
    }
  }
  return field;
}

/** Noise in several sizes. Each is turned against the one before and a little more than twice as fine. */
function rough(seed: number, [p, q]: Pair, times: number, gain = 0.5): Field {
  const sum = new Float32Array(COUNT);
  for (let round = 0, [a, b, weight] = [p, q, 1]; round < times; round++, [a, b, weight] = [2 * a - b, a + 2 * b, weight * gain]) {
    const part = noise(seed + round * 101, [a, b]);
    for (let i = 0; i < COUNT; i++) sum[i] = sum[i]! + part[i]! * weight;
  }
  return sum;
}

/** The mean around each pixel: twice over a square, which is almost round. */
function blur(field: Field, reach: number): Field {
  let [now, next] = [Float32Array.from(field), new Float32Array(COUNT)];
  const pass = (step: number, line: number): void => {
    for (let start = 0; start < SIZE; start++) {
      const from = start * line;
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += now[from + (k & MASK) * step]!;
      for (let k = 0; k < SIZE; k++) {
        next[from + k * step] = sum / (2 * reach + 1);
        sum += now[from + ((k + reach + 1) & MASK) * step]! - now[from + ((k - reach) & MASK) * step]!;
      }
    }
    [now, next] = [next, now];
  };
  for (let round = 0; round < 2; round++) {
    pass(1, SIZE);
    pass(SIZE, 1);
  }
  return now;
}

/** What is left without the large differences. They are what the eye finds first when a picture repeats. */
function level(field: Field, reach: number, share = 1): Field {
  const around = blur(field, reach);
  return fieldOf((i) => field[i]! - around[i]! * share);
}

/** The value between pixels, at any place. */
function sample(field: Field, x: number, y: number): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const left = cx & MASK;
  const right = (cx + 1) & MASK;
  const top = (cy & MASK) * SIZE;
  const bottom = ((cy + 1) & MASK) * SIZE;
  return mix(mix(field[top + left]!, field[top + right]!, x - cx), mix(field[bottom + left]!, field[bottom + right]!, x - cx), y - cy);
}

/** Smears a field along a direction that may change from place to place, in radians, `steps` times `stride` pixels to each side. That is how wind draws grass and snow. */
function combed(field: Field, turn: (i: number) => number, steps: number, stride = 1): Field {
  return fieldOf((i, x, y) => {
    const dx = Math.cos(turn(i)) * stride;
    const dy = Math.sin(turn(i)) * stride;
    let sum = field[i]!;
    for (let k = 1; k <= steps; k++) sum += sample(field, x + dx * k, y + dy * k) + sample(field, x - dx * k, y - dy * k);
    return sum / (2 * steps + 1);
  });
}

/** Lifts what is higher than before, with something on top of the land around a place. `shape` gets the way from its middle. */
function stamp(height: Field, own: Field | null, value: number, cx: number, cy: number, reach: number, shape: (dx: number, dy: number) => number): void {
  for (let y = Math.ceil(cy - reach); y <= cy + reach; y++) {
    for (let x = Math.ceil(cx - reach); x <= cx + reach; x++) {
      const top = shape(x - cx, y - cy);
      const i = (y & MASK) * SIZE + (x & MASK);
      if (top <= height[i]!) continue;
      height[i] = top;
      if (own) own[i] = value;
    }
  }
}

interface Tree { readonly x: number; readonly y: number; readonly r: number }

/** Things that keep their distance: `apart` is the least one, as a share of both radiuses. Tries `tries` places. */
function scatter(seed: number, tries: number, sizeAt: (i: number, chance: number) => number, apart: number, largest: number): Tree[] {
  const next = random(seed);
  const cells = Math.max(Math.floor(SIZE / (2 * largest * apart)), 3);
  const grid: Tree[][] = Array.from({ length: cells * cells }, () => []);
  const all: Tree[] = [];
  const wrap = (d: number): number => d - Math.round(d / SIZE) * SIZE;
  for (let turn = 0; turn < tries; turn++) {
    const [x, y, part] = [next() * SIZE, next() * SIZE, next()];
    const r = sizeAt(Math.floor(y) * SIZE + Math.floor(x), part);
    if (r <= 0) continue;
    const [column, row] = [Math.floor((x / SIZE) * cells), Math.floor((y / SIZE) * cells)];
    let free = true;
    for (let dr = -1; dr <= 1 && free; dr++) {
      for (let dc = -1; dc <= 1 && free; dc++) {
        const cell = grid[((row + dr + cells) % cells) * cells + ((column + dc + cells) % cells)]!;
        free = cell.every((other) => Math.hypot(wrap(other.x - x), wrap(other.y - y)) >= (other.r + r) * apart);
      }
    }
    if (!free) continue;
    const tree = { x, y, r };
    grid[row * cells + column]!.push(tree);
    all.push(tree);
  }
  return all;
}

interface Plot {
  /** Which spot is closest, and how far the border with the next one is. */
  readonly id: Int32Array;
  readonly border: Field;
  readonly spots: readonly Pair[];
}

/** Cuts the picture into areas around spots, one in each cell of a grid. `wayX` and `wayY` bend the borders. */
function areas(seed: number, cells: number, wayX: Field | null, wayY: Field | null, spread = 0.9): Plot {
  const next = random(seed);
  const size = SIZE / cells;
  const spots = Array.from({ length: cells * cells }, (_, i): Pair =>
    [((i % cells) + 0.5 + (next() - 0.5) * spread) * size, (Math.floor(i / cells) + 0.5 + (next() - 0.5) * spread) * size]);
  const [id, border] = [new Int32Array(COUNT), new Float32Array(COUNT)];
  // The spots of the cell of a pixel and of two cells to each side. They stay the same until the next cell begins.
  const [atX, atY, who] = [new Float64Array(25), new Float64Array(25), new Int32Array(25)];
  let [knownColumn, knownRow] = [NaN, NaN];
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const px = x + (wayX ? wayX[i]! : 0);
      const py = y + (wayY ? wayY[i]! : 0);
      const column = Math.floor(px / size);
      const row = Math.floor(py / size);
      if (column !== knownColumn || row !== knownRow) {
        knownColumn = column;
        knownRow = row;
        for (let k = 0; k < 25; k++) {
          const c = column + (k % 5) - 2;
          const r = row + Math.floor(k / 5) - 2;
          const spot = (((r % cells) + cells) % cells) * cells + (((c % cells) + cells) % cells);
          who[k] = spot;
          atX[k] = spots[spot]![0] + Math.floor(c / cells) * SIZE;
          atY[k] = spots[spot]![1] + Math.floor(r / cells) * SIZE;
        }
      }
      let near = Infinity;
      let best = 0;
      for (let k = 0; k < 25; k++) {
        const far = (atX[k]! - px) ** 2 + (atY[k]! - py) ** 2;
        if (far < near) {
          near = far;
          best = k;
        }
      }
      let edge = Infinity;
      for (let k = 0; k < 25; k++) {
        if (k === best) continue;
        const dx = atX[k]! - atX[best]!;
        const dy = atY[k]! - atY[best]!;
        // How far the line in the middle between both spots is
        const far = (((atX[k]! + atX[best]!) / 2 - px) * dx + ((atY[k]! + atY[best]!) / 2 - py) * dy) / Math.sqrt(dx * dx + dy * dy);
        if (far < edge) edge = far;
      }
      id[i] = who[best]!;
      border[i] = edge;
    }
  }
  return { id, border, spots };
}

/** Cuts a line into pieces of different lengths, always the same for the same seed: which piece a place is in, how far its closer end is, and which of all the cuts that end is. */
function pieceAt(place: number, length: number, seed: number): [piece: number, end: number, middle: number, half: number, cut: number] {
  const cut = (k: number): number => (k + (chance(k, seed, 7) - 0.5) * 0.62) * length;
  let piece = Math.floor(place / length);
  if (place < cut(piece)) piece--;
  else if (place >= cut(piece + 1)) piece++;
  const [from, to] = [cut(piece), cut(piece + 1)];
  return [piece, Math.min(place - from, to - place), (from + to) / 2, (to - from) / 2, place - from < to - place ? piece : piece + 1];
}

/* ---------- The eleven kinds of ground ---------- */

/** A wood from its trees: `height` with the crowns in it, and for each pixel how light its tree is. Gaps between crowns are dark by themselves. */
function woodOf(height: Field, own: Field, tallest: number, contrast: number): Land {
  const around = blur(height, 5);
  return {
    height,
    // The deeper between the crowns, the less of the sky. That holds for any sun.
    tone: fieldOf((i) => own[i]! * 1.3 + Math.max(Math.min((height[i]! - around[i]!) * 0.05, 0.2), -0.5)),
    contrast,
    top: fieldOf((i) => clamp(height[i]! / tallest)),
  };
}

/** Spruces and pines: narrow and pointed, close together, with small clearings. `top`: the height of the trees, 0 on the ground. */
function conifer(): Land {
  const open = rough(11, [19, 11], 2);
  const [bendX, bendY] = [noise(17, [5, 3]), noise(18, [4, -5])];
  // Woods are felled and planted piece by piece, so each stand has trees of one age.
  const stands = areas(19, 9, fieldOf((i) => bendX[i]! * 50), fieldOf((i) => bendY[i]! * 50));
  const ageOf = (i: number): number => chance(stands.id[i]!, 3, 19);
  const [height, own] = [new Float32Array(COUNT), new Float32Array(COUNT).fill(0.2)];
  const next = random(13);
  const trees = scatter(14, 90000, (i, part) => {
    const age = ageOf(i);
    if ((open[i]! > 0.4 || stands.border[i]! < 3) && part < 0.93) return 0;
    return age < 0.12 && part < 0.8 ? 0 : 3.8 + age * 3 + part * part * 4.5;
  }, 0.68, 12);
  for (const { x, y, r } of trees) {
    const [arms, turn, top, lean] = [5 + Math.floor(next() * 4), next() * 7, r * (0.8 + next() * 0.45), (next() - 0.5) * 0.3];
    const age = ageOf(Math.floor(y) * SIZE + Math.floor(x));
    stamp(height, own, 0.5 + (next() - 0.5) * 0.5 - (age - 0.5) * 0.22, x, y, r * 1.12, (dx, dy) => {
      const far = Math.hypot(dx, dy) / r;
      const [round, arm] = [Math.atan2(dy, dx), Math.cos(Math.atan2(dy, dx) * arms + turn)];
      // Branches reach out a little farther than the gaps between them.
      const edge = 0.94 + 0.13 * arm + 0.06 * Math.cos(round * 3 + turn * 2);
      return far > edge ? -1 : top * (1.05 - (far / edge) ** 1.2 + lean * far * arm) + 2 + (r - 5) * 0.9;
    });
  }
  const [needles, grass] = [noise(15, [230, 147]), rough(16, [70, 43], 2)];
  for (let i = 0; i < COUNT; i++) height[i] = height[i]! > 0 ? height[i]! + needles[i]! * 1.1 : grass[i]! * 1.2;
  return woodOf(height, own, 18, 0.125);
}

/** Oaks, beeches and birches: wide crowns out of many heads of leaves. `top`: the height of the trees, 0 on the ground. */
function broadleaf(): Land {
  const open = rough(21, [17, -10], 2);
  const [height, own] = [new Float32Array(COUNT), new Float32Array(COUNT).fill(0.12)];
  const next = random(23);
  const trees = scatter(24, 26000, (i, part) => (open[i]! > 0.43 && part < 0.9 ? 0 : 7 + part * part * 9.5), 0.7, 17);
  for (const { x, y, r } of trees) {
    const [tone, tall] = [0.5 + (next() - 0.5) * 0.5, 6 + r * 0.5 + next() * 5];
    const heads = Math.round(6 + r * 0.9);
    for (let k = 0; k < heads; k++) {
      // From the middle outward, turned by the golden angle, so that they lie evenly but not in rows
      const [far, turn] = [Math.sqrt((k + 0.3) / heads) * r * 0.82, k * 2.4 + next() * 0.9 + tone * 9];
      const [size, base] = [r * (0.27 + next() * 0.2), tall + r * 0.62 * (1 - (far / r) ** 2) + next() * 1.6];
      stamp(height, own, tone + (next() - 0.5) * 0.12, x + Math.cos(turn) * far, y + Math.sin(turn) * far, size, (dx, dy) => {
        const flat = (dx * dx + dy * dy) / (size * size);
        return flat > 1 ? -1 : base + size * 0.85 * Math.sqrt(1 - flat);
      });
    }
  }
  const [leaves, grass] = [noise(25, [190, 121]), rough(26, [61, 38], 2)];
  for (let i = 0; i < COUNT; i++) height[i] = height[i]! > 0 ? height[i]! + leaves[i]! * 1.4 : grass[i]! * 1.3;
  return woodOf(height, own, 28, 0.12);
}

/**
 * Farms: strips and squares that lie together in blocks, each block turned its own way. Hedges stand on the edges between them,
 * never on a plot. `top` says what grows there: ripe grain up to .15, plowed earth around .3, meadows and green crops around .52,
 * hedges and trees from .85. In this order, because from higher up a hedge and what is beside it become one pixel. The mean of
 * both is then something green or dark, and not a pale rim of grain around each bush.
 */
function fields(): Land {
  const [bendX, bendY] = [rough(31, [3, 2], 3), rough(32, [2, -3], 3)];
  const blocks = areas(33, 4, fieldOf((i) => bendX[i]! * 46), fieldOf((i) => bendY[i]! * 46), 0.8);
  const [grain, patches, tufts] = [noise(34, [211, 90]), rough(35, [17, 11], 3), noise(36, [71, -40])];
  const [height, tone, top] = [new Float32Array(COUNT), new Float32Array(COUNT), new Float32Array(COUNT)];
  /** How far the middle of a hedge is. */
  const line = new Float32Array(COUNT).fill(99);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const block = blocks.id[i]!;
      const border = blocks.border[i]!;
      const [sx, sy] = blocks.spots[block]!;
      const wrap = (d: number): number => d - Math.round(d / SIZE) * SIZE;
      const [dx, dy] = [wrap(x - sx), wrap(y - sy)];
      const turn = chance(block, 5, 1) * Math.PI;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      // Fields follow the ground, so their edges are never quite straight.
      const [u, v] = [dx * cos + dy * sin + bendX[i]! * 9, dy * cos - dx * sin + bendY[i]! * 9];
      const [row, rowEnd, , , rowCut] = pieceAt(v, 74 + 40 * chance(block, 6, 1), block * 31 + 1);
      const wide = (chance(row, block, 2) < 0.45 ? 30 : 62) * (0.8 + 0.5 * chance(row, block, 3));
      const [strip, stripEnd, , , stripCut] = pieceAt(u, wide, block * 977 + row * 13);
      // Turned by the golden angle from plot to plot, so that no crop fills a whole corner. The eye would find it again and again.
      const crop = (((strip * 0.618 + row * 0.382 + block * 0.273 + (chance(strip, row * 57 + 3, block) - 0.5) * 0.24) % 1) + 1) % 1;
      const shade = chance(strip, row * 91 + 4, block) - 0.5;
      const edge = Math.min(rowEnd, stripEnd, border);
      const isLane = border < 2.6;
      // Some edges have a hedge from one corner to the next, with a gap now and then. The others are only a strip of grass.
      if (patches[i]! > -0.3) {
        if (border > 3 && chance(rowCut, block, 8) < 0.42) line[i] = rowEnd;
        if (border > 3 && chance(stripCut, row * 57 + 8, block) < 0.13) line[i] = Math.min(line[i]!, stripEnd);
      }
      // Along a lane there are rows of trees, on one side or on both.
      if (patches[i]! > 0.05) line[i] = Math.min(line[i]!, Math.abs(border - 5));
      const across = chance(strip, row, block + 9) < 0.8 ? v : u;
      const inside = smooth(1, 4, edge);
      let [high, light, kind] = [0, 0, 0];
      if (crop < 0.27) {
        // Plowed: dark earth with deep furrows
        [high, light, kind] = [Math.sin((across / 6.2) * Math.PI * 2) * 0.62 + grain[i]! * 0.7, -0.17 + shade * 0.12, 0.3 + shade * 0.04];
      } else if (crop < 0.62) {
        // Meadow or young crops: soft, with patches where it is wetter
        [high, light, kind] = [1.5 + tufts[i]! * 0.8 + grain[i]! * 0.4, -0.02 + shade * 0.18 + patches[i]! * 0.12, 0.52 + shade * 0.06];
      } else {
        // Grain stands dense, with the tracks of carts every few rows
        const track = Math.abs(((across / 21) % 1 + 1) % 1 - 0.5) * 21;
        [high, light, kind] = [3 + Math.sin((across / 5.1) * Math.PI * 2) * 0.24 + grain[i]! * 0.5 - 1.1 * smooth(1.8, 0.8, track), 0.14 + shade * 0.16 + patches[i]! * 0.05, 0.08 + shade * 0.06];
        light -= 0.07 * smooth(1.8, 0.8, track);
      }
      // The grass below a hedge is as green as the hedge, so it is a line also where single bushes are smaller than a pixel.
      const verge = smooth(2.9, 1.7, line[i]!);
      height[i] = mix(1, high, inside) + verge * 0.8;
      tone[i] = mix(mix(isLane ? 0.2 : 0.03, light, inside), -0.2, verge);
      top[i] = mix(mix(isLane ? 0.4 : 0.52, kind, inside), 0.88, verge);
    }
  }
  // Bushes stand side by side along the line, with a taller tree here and there, and a few trees alone on a meadow.
  const [crowns, own] = [new Float32Array(COUNT), new Float32Array(COUNT)];
  const next = random(38);
  const hedges = scatter(37, 500_000, (i, part) => (line[i]! < 0.7 ? (part > 0.9 ? 3.9 : 2.2 + part * 0.9) : 0), 0.66, 4);
  const single = scatter(39, 1400, (i, part) => (top[i]! > 0.45 && top[i]! < 0.6 && part < 0.12 ? 3 + part * 12 : 0), 3, 5);
  for (const { x, y, r } of [...hedges, ...single]) {
    const tall = 1.5 + r * (0.8 + next() * 0.3);
    stamp(crowns, own, 0.8 + next() * 0.4, x, y, r, (dx, dy) => {
      const flat = (dx * dx + dy * dy) / (r * r);
      return flat > 1 ? -1 : tall + r * 0.8 * Math.sqrt(1 - flat);
    });
  }
  for (let i = 0; i < COUNT; i++) if (own[i]! > 0) [height[i], tone[i], top[i]] = [Math.max(height[i]!, crowns[i]!), -0.22 * own[i]! + grain[i]! * 0.08, 0.95];
  return { height, tone, contrast: 0.12, top };
}

/**
 * Gullies that rain has cut into flat land, as how deep each spot lies in one: 0 on the land between them, and 1 at the bottom of
 * the largest. Every spot sends its water to the one from which it was reached, counting from the lowest places up. So small
 * gullies join larger ones, as twigs do on a tree. Half as fine as the picture, which is enough for what is this large.
 */
function gullies(seed: number): Field {
  const size = SIZE / 2;
  const count = size * size;
  const start = rough(seed, [4, 3], 6, 0.6);
  const land = new Float32Array(count);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) land[i] = start[(y * SIZE + x) * 2]!;
  const sorted = Float32Array.from(land).sort();
  const [lowest, highest] = [sorted[Math.floor(count * 0.004)]!, sorted[count - 1]!];
  const [out, order, water] = [new Int32Array(count).fill(-2), new Int32Array(count), new Float32Array(count).fill(1)];
  // A queue for each height, the lowest first
  const steps = 2048;
  const [heads, tails, link] = [new Int32Array(steps).fill(-1), new Int32Array(steps), new Int32Array(count)];
  const wait = (i: number, step: number): void => {
    link[i] = -1;
    if (heads[step]! < 0) heads[step] = i;
    else link[tails[step]!] = i;
    tails[step] = i;
  };
  // The lowest places are where all water ends.
  for (let i = 0; i < count; i++) {
    if (land[i]! > lowest) continue;
    out[i] = -1;
    wait(i, 0);
  }
  const next = random(seed + 1);
  const besides = (i: number, k: number): number => (((i >> 9) + SHIFTS[k]![1]) & (size - 1)) * size + ((i + SHIFTS[k]![0]) & (size - 1));
  let last = 0;
  for (let step = 0; step < steps; step++) {
    while (heads[step]! >= 0) {
      const i = heads[step]!;
      heads[step] = link[i]!;
      order[last++] = i;
      for (let k = 0; k < 8; k++) {
        const other = besides(i, k);
        if (out[other] !== -2) continue;
        out[other] = i;
        // With a little chance in it, or they would run straight in eight directions.
        const rise = Math.floor(((land[other]! - lowest) / (highest - lowest)) * (steps - 1) + next() * 50);
        wait(other, Math.min(Math.max(rise, step), steps - 1));
      }
    }
  }
  for (let k = last - 1; k >= 0; k--) if (out[order[k]!]! >= 0) water[out[order[k]!]!]! += water[order[k]!]!;
  // Where enough comes together the ground is cut, and from there its sides rise evenly.
  const deep = Float32Array.from(water, (much) => clamp(Math.log(much / LEAST) / Math.log(12000 / LEAST)) ** 0.7);
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) deep[i] = Math.max(deep[i]!, deep[besides(i, k)]! - SIDE * (k > 1 ? Math.SQRT2 : 1));
    for (let i = count - 1; i >= 0; i--) for (let k = 4; k < 8; k++) deep[i] = Math.max(deep[i]!, deep[besides(i, k)]! - SIDE * (k < 6 ? Math.SQRT2 : 1));
  }
  return fieldOf((_, x, y) => {
    const [c, r] = [x >> 1, y >> 1];
    const at = (right: number, down: number): number => deep[((r + down) & (size - 1)) * size + ((c + right) & (size - 1))]!;
    return mix(mix(at(0, 0), at(1, 0), (x & 1) / 2), mix(at(0, 1), at(1, 1), (x & 1) / 2), (y & 1) / 2);
  });
}
/** All neighbors: first those that come before a spot when one reads row by row, and then those behind it. */
const SHIFTS: readonly Pair[] = [[-1, 0], [0, -1], [-1, -1], [1, -1], [1, 1], [-1, 1], [1, 0], [0, 1]];
/** The rain of how many spots begins a gully, and how much its sides rise from one spot to the next. */
const [LEAST, SIDE] = [240, 0.09];

/**
 * Grass as far as one can see, in soft patches. Rain has cut gullies into it that branch like trees, the balkas of the Don: flat
 * land above, sides in the sun or in the shade, and green below, where it is wet. `top`: low in the gullies, higher between them.
 */
function steppe(): Land {
  const [patches, tufts, grain] = [rough(42, [15, 9], 5, 0.6), rough(45, [97, -61], 2), noise(44, [251, 118])];
  const [bendX, bendY] = [rough(41, [31, 18], 2), rough(43, [27, -21], 2)];
  const straight = gullies(47);
  const deep = blur(fieldOf((i, x, y) => sample(straight, x + bendX[i]! * 9, y + bendY[i]! * 9)), 1);
  const soft = blur(patches, 3);
  return {
    height: fieldOf((i) => deep[i]! * -21 + soft[i]! * 3 + tufts[i]! * 0.6 + grain[i]! * 0.25),
    tone: level(fieldOf((i) => smooth(0.1, 0.75, deep[i]!) * -0.4 + smooth(-0.12, 0.16, patches[i]!) * 0.12 + tufts[i]! * 0.07 + grain[i]! * 0.04), 90),
    contrast: 0.09,
    top: fieldOf((i) => clamp(0.55 - deep[i]! * 0.5 + patches[i]! * 0.3)),
  };
}

/** Dry ground with thorny bushes that keep away from each other. `top`: from .5 on a bush, below that the ground. */
function scrub(): Land {
  const [ground, dense] = [rough(51, [19, 12], 4, 0.55), rough(52, [21, 13], 4, 0.6)];
  const [bushes, own] = [new Float32Array(COUNT), new Float32Array(COUNT)];
  const next = random(53);
  for (const { x, y, r } of scatter(54, 16000, (i, part) => (dense[i]! + part * 0.6 > 0.34 ? 2.4 + part ** 3 * 7 : 0), 0.62, 9.4)) {
    const tone = 0.6 + next() * 0.7;
    const heads = Math.round(1 + r * 0.9);
    // Several stems from one root, so no bush is round
    for (let k = 0; k < heads; k++) {
      const [far, turn, size] = [Math.sqrt(k / heads) * r * 1.05, k * 2.4 + tone * 20, r * (0.3 + next() * 0.32) + 0.9];
      stamp(bushes, own, tone + (next() - 0.5) * 0.3, x + Math.cos(turn) * far, y + Math.sin(turn) * far, size, (dx, dy) => {
        const flat = (dx * dx + dy * dy) / (size * size);
        return flat > 1 ? -1 : 0.6 + r * 0.32 * (1 - (far / r) ** 2) + size * 0.72 * Math.sqrt(1 - flat);
      });
    }
  }
  const [leaves, stones] = [noise(55, [201, 133]), rough(56, [90, 57], 2)];
  return {
    height: fieldOf((i) => (own[i]! > 0 ? 0.8 + bushes[i]! + leaves[i]! * 1.1 : ground[i]! * 5 + stones[i]! * 0.6)),
    tone: level(fieldOf((i) => (own[i]! > 0 ? -0.24 * own[i]! + leaves[i]! * 0.08 : 0.1 + ground[i]! * 0.22 + stones[i]! * 0.06)), 110, 0.8),
    contrast: 0.115,
    top: fieldOf((i) => (own[i]! > 0 ? clamp(0.55 + bushes[i]! * 0.05) : clamp(0.2 + ground[i]! * 0.25))),
  };
}

/**
 * Dunes: the wind builds a long, gentle side, and behind the crest the sand slides down steeply. Two trains of them go in
 * slightly different directions, so crests join and end like in a real desert. `top`: the height of the dune.
 */
function sand(): Land {
  const [bendA, bendB, wind, tall] = [noise(61, [3, 2]), noise(62, [2, -3]), rough(64, [9, 5], 2), rough(63, [7, 4], 2)];
  const train = (p: number, q: number, bend: Field, wide: number, by: number) => (i: number, x: number, y: number): number => {
    const phase = (p * x + q * y) / SIZE + bend[i]! * wide + wind[i]! * by;
    const part = phase - Math.floor(phase);
    // Up slowly, over a rounded back, and down behind a sharp edge
    return part < 0.76 ? 1 - Math.cos((part / 0.76) * Math.PI * 0.62) / 1.365 - 0.267 : Math.max(1 - (part - 0.76) / 0.24, 0) ** 1.25;
  };
  const [long, cross] = [train(12, 6, bendA, 1.1, 0.34), train(14, -1, bendB, 1.2, 0.32)];
  const dunes = fieldOf((i, x, y) => Math.max(long(i, x, y) * (0.8 + tall[i]! * 0.35), cross(i, x, y) * (0.6 - tall[i]! * 0.6), 0));
  const soft = blur(dunes, 1);
  // Ripples lie across the wind like the dunes, only much smaller.
  const [ripples, grains] = [noise(65, [66, 28], [-7, 17]), noise(66, [260, 171])];
  return {
    height: fieldOf((i) => soft[i]! * 25 + ripples[i]! * 1.3 + grains[i]! * 0.2),
    tone: level(fieldOf((i) => soft[i]! * 0.22 + ripples[i]! * 0.05 + grains[i]! * 0.03), 100, 0.9),
    contrast: 0.05,
    top: fieldOf((i) => clamp(soft[i]!)),
  };
}

/** Moss, lichen and stones, and here and there the cracks that frost makes. `top`: low in wet hollows, high on stones. */
function tundra(): Land {
  const [moss, wet, bend, where] = [rough(71, [11, 8], 6, 0.62), rough(72, [16, -11], 3), rough(73, [21, 13], 3), rough(74, [5, 6], 2)];
  const frost = areas(75, 26, fieldOf((i) => bend[i]! * 16), fieldOf((i) => bend[COUNT - 1 - i]! * 16));
  const crack = fieldOf((i) => smooth(2.6, 0.4, frost.border[i]!) * smooth(-0.1, 0.35, where[i]!));
  const hollow = fieldOf((i) => smooth(0.2, 0.3, wet[i]!));
  const [stones, own] = [new Float32Array(COUNT), new Float32Array(COUNT)];
  const next = random(76);
  for (const { x, y, r } of scatter(77, 5200, (i, part) => (moss[i]! > 0.02 ? 1.4 + part ** 4 * 4 : 0), 1.1, 6)) {
    const [turn, flat] = [next() * 3.2, 0.6 + next() * 0.4];
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    stamp(stones, own, 0.7 + next() * 0.6, x, y, r, (dx, dy) => {
      const far = Math.abs(dx * cos + dy * sin) + Math.abs(dy * cos - dx * sin) / flat;
      return far > r ? -1 : Math.min((r - far) * 1.3, r * 0.7) + 0.4;
    });
  }
  const fine = noise(78, [180, 119]);
  return {
    height: fieldOf((i) => moss[i]! * 4.5 + fine[i]! * 0.45 - crack[i]! * 1.8 - hollow[i]! * 2 + stones[i]!),
    tone: level(fieldOf((i) => (own[i]! > 0 ? 0.22 * own[i]! : smooth(-0.04, 0.1, moss[i]!) * 0.2 + fine[i]! * 0.06 - crack[i]! * 0.12 - hollow[i]! * 0.2)), 90, 0.9),
    contrast: 0.1,
    top: fieldOf((i) => clamp(0.45 + moss[i]! * 0.5 - hollow[i]! * 0.35 - crack[i]! * 0.15 + (own[i]! > 0 ? 0.3 : 0))),
  };
}

/** Reeds and sedge with winding water between them. `top`: below .12 open water, which is quite flat, above it how high the reeds are. */
function marsh(): Land {
  const [bendX, bendY] = [rough(81, [11, 7], 2), rough(82, [8, -9], 2)];
  const base = rough(83, [21, 13], 4, 0.5);
  const lie = fieldOf((i, x, y) => sample(base, x + bendX[i]! * 40, y + bendY[i]! * 40));
  const dry = fieldOf((i) => smooth(-0.16, -0.1, lie[i]!));
  const [tufts, reeds] = [rough(84, [103, 61], 2), combed(noise(85, [240, 107]), (i) => 1.1 + bendX[i]!, 4)];
  return {
    height: fieldOf((i) => dry[i]! * (1.8 + tufts[i]! * 1.8 + reeds[i]! * 3 + lie[i]! * 7)),
    tone: level(fieldOf((i) => mix(-0.3, 0.05 + tufts[i]! * 0.08 + reeds[i]! * 0.25 + smooth(0, 0.35, lie[i]!) * 0.14, dry[i]!)), 100, 0.85),
    contrast: 0.115,
    top: fieldOf((i) => dry[i]! * clamp(0.45 + tufts[i]! * 0.25 + reeds[i]! * 0.3 + lie[i]! * 0.5)),
  };
}

/** Crags: ridges that split again and again, with scree between them. `top`: high on ridges, where snow does not stay in the wind. */
function rock(): Land {
  const [bendX, bendY] = [rough(91, [7, 4], 3), rough(92, [5, -6], 3)];
  const sum = new Float32Array(COUNT);
  const weight = new Float32Array(COUNT).fill(1);
  for (let round = 0, [p, q, share] = [12, 7, 1]; round < 5; round++, [p, q, share] = [2 * p - q, p + 2 * q, share * 0.47]) {
    const part = noise(93 + round * 7, [p, q]);
    const bend = 30 / 2 ** round;
    for (let y = 0, i = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++, i++) {
        const at = round < 3 ? sample(part, x + bendX[i]! * bend, y + bendY[i]! * bend) : part[i]!;
        const ridge = 1 - Math.min(Math.abs(at) * 1.3, 1);
        sum[i] = sum[i]! + ridge * share * weight[i]!;
        // Hollows are full of scree, so they stay smoother than ridges.
        weight[i] = clamp(ridge * 1.35 - 0.1) * weight[i]!;
      }
    }
  }
  // Without this, one tall ridge would stand out wherever the picture repeats.
  const crest = level(sum, 40, 0.8);
  const fine = noise(99, [223, 150]);
  const around = blur(sum, 7);
  return {
    height: fieldOf((i) => crest[i]! * 35 + fine[i]! * 0.35),
    tone: fieldOf((i) => (sum[i]! - around[i]!) * 0.6 + fine[i]! * 0.04 + bendX[i]! * 0.06),
    contrast: 0.095,
    top: fieldOf((i) => clamp(0.42 + crest[i]! * 0.55)),
  };
}

/** Snow that the wind has packed: soft drifts with a sharper edge on one side. Quiet, because so much of the map is white in winter. `top`: the height of the drifts. */
function snow(): Land {
  const [way, drifts] = [rough(101, [2, -1], 2), rough(102, [14, 8], 4)];
  const grain = combed(noise(103, [120, 74]), (i) => -0.4 + way[i]! * 0.9, 4, 3);
  const ribs = fieldOf((i) => Math.max(grain[i]!, -0.03) * smooth(-0.25, 0.3, drifts[i]!));
  const fine = noise(104, [250, 173]);
  return {
    height: fieldOf((i) => drifts[i]! * 7 + ribs[i]! * 7 + fine[i]! * 0.15),
    tone: level(fieldOf((i) => drifts[i]! * 0.07 + ribs[i]! * 0.16 + fine[i]! * 0.015), 90),
    contrast: 0.02,
    top: fieldOf((i) => clamp(0.5 + drifts[i]! * 0.5 + ribs[i]!)),
  };
}

/** A town from the air: rows of houses with pitched roofs around yards. `top`: 0 in streets, up to .4 in yards and gardens, from .6 roofs. */
function town(): Land {
  const [bendX, bendY] = [rough(111, [5, 3], 2), rough(112, [3, -5], 2)];
  const blocks = areas(113, 11, fieldOf((i) => bendX[i]! * 24), fieldOf((i) => bendY[i]! * 24), 0.75);
  const [grain, trees] = [noise(114, [207, 131]), rough(115, [61, 37], 2)];
  const [height, tone, top] = [new Float32Array(COUNT), new Float32Array(COUNT), new Float32Array(COUNT)];
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const block = blocks.id[i]!;
      const [sx, sy] = blocks.spots[block]!;
      const wrap = (d: number): number => d - Math.round(d / SIZE) * SIZE;
      const turn = chance(block, 5, 3) * Math.PI;
      const [cos, sin, dx, dy] = [Math.cos(turn), Math.sin(turn), wrap(x - sx), wrap(y - sy)];
      const [u, v] = [dx * cos + dy * sin, dy * cos - dx * sin];
      const [row, rowEnd, rowMiddle, rowHalf] = pieceAt(v, 19, block * 31 + 5);
      const [house, houseEnd, houseMiddle, houseHalf] = pieceAt(u, 15 + 9 * chance(row, block, 4), block * 977 + row * 13);
      const border = blocks.border[i]!;
      const isRoof = border > 4.2 && rowEnd > 1.7 && houseEnd > 1.1 && chance(house, row * 57 + 9, block) < 0.76;
      if (isRoof) {
        const long = houseHalf > rowHalf;
        const [away, half] = long ? [Math.abs(v - rowMiddle), rowHalf] : [Math.abs(u - houseMiddle), houseHalf];
        const tall = 4 + 5 * chance(house, row, block + 77);
        height[i] = tall + (half - away) * 0.72;
        tone[i] = 0.06 + (chance(house, row * 91, block + 7) - 0.5) * 0.36 + grain[i]! * 0.04;
        top[i] = 0.62 + tall * 0.03;
      } else if (border > 3.4) {
        const leaf = smooth(0.08, 0.35, trees[i]!);
        height[i] = leaf * 4 + grain[i]! * 0.7;
        tone[i] = -0.17 - leaf * 0.12 + grain[i]! * 0.06;
        top[i] = 0.2 + leaf * 0.2;
      } else {
        tone[i] = 0.12;
      }
    }
  }
  return { height: fieldOf((i) => height[i]!), tone, contrast: 0.13, top };
}

const lands: Readonly<Record<LayerName, () => Land>> = { conifer, broadleaf, fields, steppe, scrub, sand, tundra, marsh, rock, snow, town };

/* ---------- Bytes for the graphics card ---------- */

/** Shifts and stretches a field so that its mean is neutral and its usual distance from it is `contrast`. */
function neutral(field: Field, contrast: number): Field {
  let [sum, squares] = [0, 0];
  for (const value of field) sum += value;
  const mean = sum / COUNT;
  for (const value of field) squares += (value - mean) ** 2;
  const stretch = contrast / Math.sqrt(squares / COUNT || 1);
  // What reaches the ends is cut off, which moves the mean again. Twice more is exact enough.
  let result = field;
  let shift = 0.5;
  for (let round = 0; round < 3; round++) {
    result = fieldOf((i) => Math.min(Math.max((field[i]! - mean) * stretch + shift, 0.02), 0.98));
    let own = 0;
    for (const value of result) own += value;
    shift += 0.5 - own / COUNT;
  }
  return result;
}

/** A number from -1 to 1 as a byte, with 128 for 0. `detailGlsl` has the way back. */
const signed = (value: number): number => Math.round(128 + 127 * value);

/** One layer: right and down of the normal, tone and height for each pixel. */
export function layerOf(name: LayerName): Uint8Array<ArrayBuffer> {
  const { height, tone, contrast, top } = lands[name]();
  const light = neutral(tone, contrast);
  const [right, down] = [new Float32Array(COUNT), new Float32Array(COUNT)];
  let [leanRight, leanDown] = [0, 0];
  for (let y = 0, i = 0; y < SIZE; y++) {
    const [row, above, below] = [y * SIZE, ((y - 1) & MASK) * SIZE, ((y + 1) & MASK) * SIZE];
    for (let x = 0; x < SIZE; x++, i++) {
      const across = (height[row + ((x + 1) & MASK)]! - height[row + ((x - 1) & MASK)]!) / 2;
      const along = (height[below + x]! - height[above + x]!) / 2;
      const long = Math.sqrt(across * across + along * along + 1);
      right[i] = -across / long;
      down[i] = -along / long;
      leanRight += right[i]! / COUNT;
      leanDown += down[i]! / COUNT;
    }
  }
  const bytes = new Uint8Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    // Dunes are steep on one side only. From far away, where one pixel has all of it, the ground would seem to lean.
    bytes[i * 4] = signed(Math.max(Math.min(right[i]! - leanRight, 1), -1));
    bytes[i * 4 + 1] = signed(Math.max(Math.min(down[i]! - leanDown, 1), -1));
    bytes[i * 4 + 2] = Math.round(light[i]! * 255);
    bytes[i * 4 + 3] = Math.round(top[i]! * 255);
  }
  return bytes;
}

/** The same picture half as large, the mean of each four pixels. Rounds up as often as down, or the tone would drift. */
export function halfOf(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const size = Math.sqrt(bytes.length / 4);
  const small = size >> 1;
  const half = new Uint8Array(small * small * 4);
  for (let y = 0; y < small; y++) {
    for (let x = 0; x < small; x++) {
      const [to, from] = [(y * small + x) * 4, (y * 2 * size + x * 2) * 4];
      for (let c = 0; c < 4; c++) {
        const sum = bytes[from + c]! + bytes[from + 4 + c]! + bytes[from + size * 4 + c]! + bytes[from + size * 4 + 4 + c]!;
        half[to + c] = (sum + 1 + ((x + y + c) & 1)) >> 2;
      }
    }
  }
  return half;
}

/* ---------- Noise, clouds and waves ---------- */

/** Moves the values so that all are equally common: a share x of the picture is below x. So a shader that asks for a third gets a third. */
function evenly(field: Field): Field {
  const steps = 4096;
  let least = Infinity;
  let most = -Infinity;
  for (const value of field) {
    least = Math.min(least, value);
    most = Math.max(most, value);
  }
  const stepOf = (value: number): number => ((value - least) / (most - least)) * (steps - 1);
  const below = new Float64Array(steps + 1);
  for (const value of field) below[Math.floor(stepOf(value)) + 1]!++;
  for (let i = 1; i <= steps; i++) below[i] = below[i]! + below[i - 1]!;
  return fieldOf((i) => {
    const at = stepOf(field[i]!);
    const step = Math.floor(at);
    return mix(below[step]!, below[step + 1]!, at - step) / COUNT;
  });
}

/** Heaps of clouds in groups: round on top, with creases where two meet. */
function heaps(): Field {
  const sum = new Float32Array(COUNT);
  for (let round = 0, [p, q, weight] = [7, 4, 1]; round < 5; round++, [p, q, weight] = [2 * p - q, p + 2 * q, weight * 0.58]) {
    const part = noise(201 + round, [p, q]);
    for (let i = 0; i < COUNT; i++) sum[i] = sum[i]! + (round === 0 ? part[i]! * 0.8 : Math.abs(part[i]!) * 1.5) * weight;
  }
  return sum;
}

/** The open sea: many waves of different lengths at once, most of them with the wind, which blows to the lower right. */
function sea(): Field {
  const next = random(211);
  const height = new Float32Array(COUNT);
  const turnOf = Float32Array.from({ length: SIZE }, (_, i) => Math.cos((i / SIZE) * Math.PI * 2));
  for (let wave = 0; wave < 110; wave++) {
    const long = 7 * 8 ** (wave / 109);
    // Around 45 degrees, and now and then against all others
    const way = Math.PI / 4 + (next() + next() + next() - 1.5) * 1.1;
    // Whole numbers of waves fit on each side, so there is no seam.
    const [p, q, start] = [Math.round(Math.cos(way) * long), Math.round(Math.sin(way) * long), Math.floor(next() * SIZE)];
    const tall = (0.7 + next() * 0.6) / (p * p + q * q) ** 0.8;
    for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) height[i] = height[i]! + turnOf[(p * x + q * y + start) & MASK]! * tall;
  }
  let squares = 0;
  for (const value of height) squares += value * value;
  const usual = Math.sqrt(squares / COUNT);
  // Crests are sharper than troughs.
  return fieldOf((i) => Math.exp((height[i]! / usual) * 0.22));
}

/** How steep the waves are, as the usual slope. A shader makes them flatter. */
const STEEP = 0.3;

/** One picture of `SIZE / 2` pixels: soft noise, clouds, and the normal of the waves. In the first two all values are equally common. */
export function noisePicture(): Uint8Array<ArrayBuffer> {
  const [spots, clouds, waves] = [evenly(rough(221, [7, 4], 6, 0.52)), evenly(heaps()), sea()];
  const across = fieldOf((_, x, y) => waves[y * SIZE + ((x + 1) & MASK)]! - waves[y * SIZE + ((x - 1) & MASK)]!);
  const down = fieldOf((_, x, y) => waves[((y + 1) & MASK) * SIZE + x]! - waves[((y - 1) & MASK) * SIZE + x]!);
  let squares = 0;
  for (let i = 0; i < COUNT; i++) squares += across[i]! ** 2 + down[i]! ** 2;
  const steep = STEEP / Math.sqrt(squares / COUNT);
  const bytes = new Uint8Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    const [right, below] = [across[i]! * steep, down[i]! * steep];
    const long = Math.sqrt(right * right + below * below + 1);
    bytes.set([Math.round(spots[i]! * 255), Math.round(clouds[i]! * 255), signed(-right / long), signed(-below / long)], i * 4);
  }
  return halfOf(bytes);
}

/* ---------- How shaders read all this ---------- */

/** Map units until the detail repeats. */
export const DETAIL_ACROSS = 160;

/**
 * For shaders. `at` is a place on the map of the whole world, in map units, so `vAt + uOrigin`.
 *
 * - `tiltOf(rg)`: the normal in a pixel of `uDetail` (`rg`) or `uNoise` (`ba`), as what goes beside a 1 upward, just like the
 *   negative slope of the land: `normalize(vec3(-slope * uRelief + tiltOf(...) * share, 1.0))`.
 * - `levelOf(uDetail, uTexel)`: which of the smaller pictures to read, the same for the whole map.
 * - `spotOf(uNoise, at)`: which piece of the picture lies here. Ask for it once, and hand it to every layer.
 * - `detailOf(uDetail, at, layer, spot, level)`: the tilt in `xy`, in `z` what the color is multiplied with in linear light (1 on
 *   average), and in `w` the height from 0 to 1. What it means in each layer stands above the function that makes the layer.
 *
 * The picture repeats every 160 units, and that would show. So the map is cut into spots that take it from different corners,
 * and where two of them meet, the higher ground of both wins: a crown is there or not, and never half. That takes two reads for
 * each layer. No derivatives are needed, so all of it may stand inside of an `if`.
 */
export const detailGlsl = `
vec2 tiltOf(vec2 v) { vec2 n = (v * 255.0 - 128.0) / 127.0; return n / sqrt(max(1.0 - dot(n, n), 0.05)); }
float levelOf(mediump sampler2DArray detail, float texel) { return log2(texel * float(textureSize(detail, 0).x) / ${DETAIL_ACROSS.toFixed(1)}); }
vec2 spotOf(sampler2D noise, vec2 at) {
  float place = textureLod(noise, at / 1730.0, 2.0).r * 9.0;
  return vec2(floor(place), fract(place));
}
vec4 detailOf(mediump sampler2DArray detail, vec2 at, float layer, vec2 spot, float level) {
  vec2 uv = at / ${DETAIL_ACROSS.toFixed(1)};
  vec4 a = textureLod(detail, vec3(uv + fract((spot.x + layer) * vec2(0.7549, 0.5698)), layer), level);
  vec4 b = textureLod(detail, vec3(uv + fract((spot.x + 1.0 + layer) * vec2(0.7549, 0.5698)), layer), level);
  // Where the height says what grows on a plot, the hedges of one side would stand across the plots of the other, so there is a line between them.
  vec2 seam = layer > 1.5 && layer < 3.5 ? vec2(0.035, 0.0) : vec2(0.07, 0.4);
  vec4 both = mix(a, b, smoothstep(-seam.x, seam.x, spot.y - 0.5 + (b.a - a.a) * seam.y));
  return vec4(tiltOf(both.rg), both.b * 2.0, both.a);
}
`;
