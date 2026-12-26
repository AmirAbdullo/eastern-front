/*
 * Water wears mountains down: every spot sends its rain to a lower one beside it, and the more water comes together, the deeper
 * it cuts. Out of soft heights that makes ridges and valleys that join each other, as in life. All of it is worked out on plain
 * lists of numbers, row by row, because there are 34 million spots.
 */

interface Size { readonly width: number; readonly height: number }

/** Land as lists with a number for every spot, row by row. */
export interface Land extends Size {
  /** In meters. This is what the water changes. */
  readonly heights: Float32Array;
  /** What they are held to: seen from further away, the land stays as high as it really is. */
  readonly base: Float32Array;
  /** 1 where the sea or a lake is. */
  readonly wet: Uint8Array;
  /** How many meters wide and high a spot is, for each row. */
  readonly across: ArrayLike<number>;
  readonly down: ArrayLike<number>;
}

export interface Weather {
  readonly rounds: number;
  /** How deep the water of a single spot cuts in a round, and how much more it is where a lot comes together. */
  readonly cut: number;
  readonly power: number;
  /** Only what is smaller than about this many spots may change, and how much of what is missing comes back in a round. */
  readonly hold: number;
  readonly lift: number;
  /** How much stones roll down by themselves. */
  readonly creep: number;
  readonly seed: number;
  tell?(round: number): void;
}

/** The neighbors of a spot, to the right and down: first the straight ones, then those across a corner. */
const around: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

/** Always the same numbers for the same seed, from 0 to 1. */
function dice(seed: number): () => number {
  let state = seed | 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
}

/** The mean of the spots up to `far` steps away, three times, which is close to a bell curve. Changes `values` and needs `spare` of the same size. */
export function soften(values: Float32Array, { width, height }: Size, far: number, spare = new Float32Array(values.length)): Float32Array {
  const size = 2 * far + 1;
  let [from, to]: [Float32Array, Float32Array] = [values, spare];
  for (let round = 0; round < 3; round++) {
    for (let y = 0; y < height; y++) {
      const start = y * width;
      let sum = from[start]! * far;
      for (let x = 0; x <= far; x++) sum += from[start + Math.min(x, width - 1)]!;
      for (let x = 0; x < width; x++) {
        to[start + x] = sum / size;
        sum += from[start + Math.min(x + far + 1, width - 1)]! - from[start + Math.max(x - far, 0)]!;
      }
    }
    [from, to] = [to, from];
    // Whole rows at once: column by column, the memory would be read all over the place.
    const sums = new Float64Array(width);
    for (let y = -far; y <= far; y++) for (let x = 0; x < width; x++) sums[x]! += from[Math.min(Math.max(y, 0), height - 1) * width + x]!;
    for (let y = 0; y < height; y++) {
      const [row, enter, leave] = [y, Math.min(y + far + 1, height - 1), Math.max(y - far, 0)].map((line) => line * width) as [number, number, number];
      for (let x = 0; x < width; x++) {
        to[row + x] = sums[x]! / size;
        sums[x]! += from[enter + x]! - from[leave + x]!;
      }
    }
    [from, to] = [to, from];
  }
  if (from !== values) values.set(from);
  return values;
}

/** Meters from one step of the queue to the next. Finer ones cost memory and change nothing that shows. */
const STEP = 0.25;
/** Below this the queue has no steps: the shore of the Caspian. */
const LOWEST = -40;

/**
 * Finds the way to the sea for every spot. Water rises in each hollow until it spills over, as if it rained for long: `level` is
 * how high it stands then, and `out` the neighbor it comes from. The sea, lakes and the rim are where all ways end.
 */
function flood({ heights, wet, width, height }: Land, level: Float32Array, out: Int32Array, next: Int32Array): void {
  let top = 0;
  for (const value of heights) top = Math.max(top, value);
  const heads = new Int32Array(Math.ceil((top - LOWEST) / STEP) + 64).fill(-1);
  const tails = new Int32Array(heads.length);
  const push = (spot: number, step: number): void => {
    next[spot] = -1;
    if (heads[step]! < 0) heads[step] = spot;
    else next[tails[step]!] = spot;
    tails[step] = spot;
  };
  const stepOf = (value: number): number => Math.min(Math.max(Math.floor((value - LOWEST) / STEP), 0), heads.length - 1);
  out.fill(-2);
  for (let y = 0, spot = 0; y < height; y++) {
    for (let x = 0; x < width; x++, spot++) {
      if (!wet[spot] && x > 0 && y > 0 && x < width - 1 && y < height - 1) continue;
      out[spot] = -1;
      level[spot] = heights[spot]!;
      push(spot, stepOf(heights[spot]!));
    }
  }
  const ways = around.map(([dx, dy]) => dy * width + dx);
  for (let step = 0; step < heads.length; step++) {
    while (heads[step]! >= 0) {
      const spot = heads[step]!;
      heads[step] = next[spot]!;
      const [x, high] = [spot % width, level[spot]! + 0.001];
      for (let i = 0; i < 8; i++) {
        const other = spot + ways[i]!;
        if (other < 0 || other >= out.length || out[other] !== -2 || (x === 0 && around[i]![0] < 0) || (x === width - 1 && around[i]![0] > 0)) continue;
        out[other] = spot;
        level[other] = Math.max(heights[other]!, high);
        push(other, Math.max(stepOf(level[other]!), step));
      }
    }
  }
}

/** Wears `heights` down in place, and gives them back. */
export function erode(land: Land, { rounds, cut, power, hold, lift, creep, seed, tell }: Weather): Float32Array {
  const { heights, base, wet, width, height, across, down } = land;
  const count = width * height;
  const [level, spare, missing] = [new Float32Array(count), new Float32Array(count), new Float32Array(count)];
  const [out, next] = [new Int32Array(count), new Int32Array(count)];
  const waits = new Uint8Array(count);
  const random = dice(seed);
  const ways = around.map(([dx, dy]) => dy * width + dx);
  const falls = new Float64Array(8);
  for (let round = 0; round < rounds; round++) {
    flood(land, level, out, next);

    /* ---------- Where the rain runs ---------- */

    // Not always to the lowest neighbor: there are only eight, and valleys would run straight in eight directions. By chance, the
    // steeper the more likely, they come to run in all.
    waits.fill(0);
    for (let y = 1, spot = width; y < height - 1; y++) {
      const [w, h] = [across[y]!, down[y]!];
      const far = [w, w, h, h, Math.hypot(w, h), Math.hypot(w, h), Math.hypot(w, h), Math.hypot(w, h)];
      for (let x = 0; x < width; x++, spot++) {
        if (out[spot]! < 0) continue;
        let sum = 0;
        for (let i = 0; i < 8; i++) {
          const fall = (level[spot]! - level[spot + ways[i]!]!) / far[i]!;
          falls[i] = fall > 0 ? fall * fall : 0;
          sum += falls[i]!;
        }
        // In a hollow full of water it goes to where the water spills over.
        if (sum > 0 && level[spot]! <= heights[spot]!) {
          let pick = random() * sum;
          let i = 0;
          while (i < 7 && (pick -= falls[i]!) > 0) i++;
          while (falls[i] === 0) i--;
          out[spot] = spot + ways[i]!;
        }
      }
    }
    for (let spot = 0; spot < count; spot++) if (out[spot]! >= 0) waits[out[spot]!]!++;

    /* ---------- How much comes together, from the ridges down ---------- */

    // `next` holds the spots in that order, and `spare` how many of them send their rain through each one.
    let last = 0;
    for (let spot = 0; spot < count; spot++) {
      spare[spot] = 1;
      if (waits[spot] === 0) next[last++] = spot;
    }
    for (let first = 0; first < last; first++) {
      const to = out[next[first]!]!;
      if (to < 0) continue;
      spare[to]! += spare[next[first]!]!;
      if (--waits[to]! === 0) next[last++] = to;
    }

    /* ---------- Cutting, from the sea up ---------- */

    for (let i = last - 1; i >= 0; i--) {
      const spot = next[i]!;
      const to = out[spot]!;
      if (to < 0) continue;
      const [high, low] = [heights[spot]!, heights[to]!];
      if (high <= low) {
        // What the water brings along fills hollows.
        heights[spot] = high + (low + 0.01 - high) * 0.5;
        continue;
      }
      // The way to a corner is longer, so there it falls less.
      const slower = to === spot + 1 || to === spot - 1 || to === spot + width || to === spot - width ? 1 : Math.SQRT1_2;
      const much = cut * slower * spare[spot]! ** power;
      heights[spot] = (high + much * low) / (1 + much);
    }

    /* ---------- And the land stays as high as it is ---------- */

    for (let spot = 0; spot < count; spot++) missing[spot] = wet[spot] ? 0 : base[spot]! - heights[spot]!;
    soften(missing, { width, height }, hold, spare);
    for (let spot = 0; spot < count; spot++) if (!wet[spot]) heights[spot]! += missing[spot]! * lift;
    // Stones roll down, so no ridge stays a wall.
    if (creep > 0) {
      spare.set(heights);
      for (let y = 1; y < height - 1; y++) {
        for (let spot = y * width + 1; spot < (y + 1) * width - 1; spot++) {
          if (!wet[spot]) heights[spot]! += creep * ((spare[spot - 1]! + spare[spot + 1]! + spare[spot - width]! + spare[spot + width]!) / 4 - spare[spot]!);
        }
      }
    }
    tell?.(round);
  }
  return heights;
}
