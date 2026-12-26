import type { Point } from '../../core/hex';

/* What lies close to a spot: rivers, rails and coasts. Asked for each house once, and written into pictures for the shaders. (Package D.) */

/** A line that something can be close to. */
export interface Way {
  readonly points: readonly Point[];
  /** From its middle to its edge, in map units. */
  readonly half: number;
  /** On which side of it there is land: 1 where the way turns clockwise as seen from a spot, -1 on the other one. 0 on both. */
  readonly land?: number;
}

export interface Found {
  /** How far away it is, from its middle. */
  readonly far: number;
  readonly at: Point;
  readonly half: number;
  /** Whether the spot is on the side with the land. */
  readonly isDry: boolean;
}

export interface Nearby {
  /** The closest one of them, if there is any within `reach`, which is 32 at most. */
  closest(spot: Point, reach: number): Found | null;
}

const SQUARE = 32;
const keyOf = (column: number, row: number): number => (row + 64) * 4096 + column + 64;

/** Puts all stretches of the ways into squares, with room for others in between. */
export function* createNearby(ways: Iterable<Way>): Generator<void, Nearby> {
  /** Four numbers for each stretch, and two more for its way. */
  const [ends, looks]: [number[], number[]] = [[], []];
  const squares = new Map<number, number[]>();
  let count = 0;
  for (const { points, half, land = 0 } of ways) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      ends.push(a.x, a.y, b.x, b.y);
      looks.push(half, land);
      const [left, right] = [Math.floor(Math.min(a.x, b.x) / SQUARE), Math.floor(Math.max(a.x, b.x) / SQUARE)];
      const [top, bottom] = [Math.floor(Math.min(a.y, b.y) / SQUARE), Math.floor(Math.max(a.y, b.y) / SQUARE)];
      for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
          const square = squares.get(keyOf(column, row));
          if (square) square.push(count);
          else squares.set(keyOf(column, row), [count]);
        }
      }
      count++;
    }
    yield;
  }
  return {
    closest({ x, y }, reach) {
      let [best, found, bx, by, side] = [reach * reach, -1, 0, 0, 0];
      for (let row = Math.floor((y - reach) / SQUARE); row <= Math.floor((y + reach) / SQUARE); row++) {
        for (let column = Math.floor((x - reach) / SQUARE); column <= Math.floor((x + reach) / SQUARE); column++) {
          for (const i of squares.get(keyOf(column, row)) ?? []) {
            const [ax, ay] = [ends[i * 4]!, ends[i * 4 + 1]!];
            const [dx, dy] = [ends[i * 4 + 2]! - ax, ends[i * 4 + 3]! - ay];
            const share = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
            const [px, py] = [ax + dx * share, ay + dy * share];
            const far = (x - px) ** 2 + (y - py) ** 2;
            if (far > best + 1e-6) continue;
            // At a corner, two stretches are as close. Only the one that is seen less from its end knows which side the spot is on.
            const turned = Math.abs(dx * (y - ay) - dy * (x - ax)) / Math.sqrt(dx * dx + dy * dy || 1);
            if (far < best - 1e-6 || turned > side) [best, found, bx, by, side] = [far, i, px, py, turned];
          }
        }
      }
      if (found < 0) return null;
      const [ax, ay, ex, ey] = [ends[found * 4]!, ends[found * 4 + 1]!, ends[found * 4 + 2]!, ends[found * 4 + 3]!];
      const land = looks[found * 2 + 1]!;
      return { far: Math.sqrt(best), at: { x: bx, y: by }, half: looks[found * 2]!, isDry: land === 0 || ((ex - ax) * (y - ay) - (ey - ay) * (x - ax)) * land > 0 };
    },
  };
}

/* ---------- The same as pictures ---------- */

/** Pictures of bytes with four numbers for each square of the map. */
export interface NearPictures {
  readonly width: number;
  readonly height: number;
  /** The way from the middle of each square to the closest river, and to the closest rail. */
  readonly lines: Uint8Array<ArrayBuffer>;
  /** The way to the closest town, its size (32 map units are 1), and how wide the closest river is (5 are 1). */
  readonly towns: Uint8Array<ArrayBuffer>;
}

export interface Clearing {
  readonly at: Point;
  readonly reach: number;
}

const byte = (value: number): number => Math.min(Math.max(Math.round(value), 0), 255);

/** How each square is written is explained at `near` in shaders/scenery.ts. Towns are known from farther away than lines, because the largest are wider than that. */
export function* drawNear(size: { readonly width: number; readonly height: number }, square: number, reach: number, townReach: number, rivers: readonly Way[], rails: readonly Way[], clearings: readonly Clearing[]): Generator<void, NearPictures> {
  const [width, height] = [Math.ceil(size.width / square), Math.ceil(size.height / square)];
  // "Nothing near": as far to the right as can be written
  const [lines, towns] = [new Uint8Array(width * height * 4), new Uint8Array(width * height * 4)];
  for (let i = 0; i < lines.length; i += 4) {
    lines[i] = lines[i + 2] = towns[i] = 255;
    lines[i + 1] = lines[i + 3] = towns[i + 1] = 128;
  }
  yield;
  const signed = (value: number, most: number): number => byte(128 + (value / most) * 127);

  function* write(ways: readonly Way[], channel: 0 | 2): Generator<void> {
    const best = new Float32Array(width * height).fill(reach * reach);
    for (const { points, half } of ways) {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1]!, points[i]!];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const long = dx * dx + dy * dy || 1;
        const [left, right] = [Math.max(Math.floor((Math.min(a.x, b.x) - reach) / square), 0), Math.min(Math.floor((Math.max(a.x, b.x) + reach) / square), width - 1)];
        const [top, bottom] = [Math.max(Math.floor((Math.min(a.y, b.y) - reach) / square), 0), Math.min(Math.floor((Math.max(a.y, b.y) + reach) / square), height - 1)];
        for (let row = top; row <= bottom; row++) {
          for (let column = left; column <= right; column++) {
            const [x, y] = [(column + 0.5) * square, (row + 0.5) * square];
            const share = Math.min(Math.max(((x - a.x) * dx + (y - a.y) * dy) / long, 0), 1);
            const [wx, wy] = [a.x + dx * share - x, a.y + dy * share - y];
            const far = wx * wx + wy * wy;
            const at = row * width + column;
            if (far >= best[at]!) continue;
            best[at] = far;
            lines[at * 4 + channel] = signed(wx, reach);
            lines[at * 4 + channel + 1] = signed(wy, reach);
            if (channel === 0) towns[at * 4 + 3] = byte((half * 2 * 255) / 5);
          }
        }
      }
      yield;
    }
  }
  yield* write(rivers, 0);
  yield* write(rails, 2);

  const best = new Float32Array(width * height).fill(Infinity);
  for (const { at: { x: cx, y: cy }, reach: own } of clearings) {
    const far = Math.min(own + square * 1.5, townReach);
    for (let row = Math.max(Math.floor((cy - far) / square), 0); row <= Math.min(Math.floor((cy + far) / square), height - 1); row++) {
      for (let column = Math.max(Math.floor((cx - far) / square), 0); column <= Math.min(Math.floor((cx + far) / square), width - 1); column++) {
        const [wx, wy] = [cx - (column + 0.5) * square, cy - (row + 0.5) * square];
        const at = row * width + column;
        // The one whose edge is closest, and not whose middle is
        const edge = Math.hypot(wx, wy) - own;
        if (edge >= best[at]! || Math.max(Math.abs(wx), Math.abs(wy)) > townReach) continue;
        best[at] = edge;
        towns[at * 4] = signed(wx, townReach);
        towns[at * 4 + 1] = signed(wy, townReach);
        towns[at * 4 + 2] = byte((own * 255) / 32);
      }
    }
    yield;
  }
  return { width, height, lines, towns };
}
