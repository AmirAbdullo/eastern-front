// PixiJS brings it along. All of PixiJS would be too much for a worker.
import earcut from 'earcut';
import type { Point } from '../../core/hex';
import { meet } from '../layer';
import { boundsOf, isInside } from '../outline';
import { lazily } from './steps';

/*
 * Shapes and lines as triangles, in plain rows of numbers. gl/geometry.ts hands them to the graphics card, and
 * gl/triangleWorker.ts makes the large ones away from the page.
 */

type Ring = readonly Point[];

/** Some closed lines with a number that the shader gets for everything inside them. */
export interface Area {
  readonly rings: readonly Ring[];
  readonly value: number;
}

/** A line as a ribbon of triangles, which the shader makes as wide as it wants. */
export interface Line {
  readonly points: readonly Point[];
  readonly value?: number;
  readonly closed?: boolean;
  /** It begins thin, as a river does at its source: `aShare` goes from 0 at its first point to 1 at its last one. On all other lines it is 1. */
  readonly grows?: boolean;
}

/** Areas or lines as rows of numbers. A million points as objects would take longer to send to a worker than to work on here. */
export interface Packed {
  /** Left out for areas. */
  readonly lines?: { readonly closed: Uint8Array<ArrayBuffer>; readonly grows: Uint8Array<ArrayBuffer> };
  /** x and y of all points, exactly as they are. */
  readonly points: Float64Array<ArrayBuffer>;
  /** How many points each ring or line has. */
  readonly lengths: Uint32Array<ArrayBuffer>;
  /** How many rings each area has. */
  readonly rings: Uint32Array<ArrayBuffer>;
  readonly values: Float64Array<ArrayBuffer>;
  /** Lines also get triangles for far away. */
  readonly far?: boolean;
}

/** Numbers for the corners, and which three of them make a triangle. */
export interface Triangles {
  readonly corners: Float32Array<ArrayBuffer>;
  readonly triangles: Uint32Array<ArrayBuffer>;
  /** Where in `triangles` each line or area ends. The next one begins there. */
  readonly ends: Uint32Array<ArrayBuffer>;
  /** The same lines with the same corners, but only those of them that matter from far away, and where each line ends there. */
  readonly far?: { readonly triangles: Uint32Array<ArrayBuffer>; readonly ends: Uint32Array<ArrayBuffer> };
}

/** Numbers for each corner of an area: x, y and the value. */
export const AREA_CORNER = 3;
/** Numbers for each corner of a line. What they are is in `lineParts` of gl/geometry.ts. */
export const LINE_CORNER = 8;

/** One area after the other, so whoever only makes them now has room for others in between as well. */
export function* packAreas(areas: Iterable<Area>): Generator<void, Packed> {
  const [points, lengths, counts, values]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (const { rings, value } of areas) {
    counts.push(rings.length);
    values.push(value);
    for (const ring of rings) {
      lengths.push(ring.length);
      for (const { x, y } of ring) points.push(x, y);
    }
    yield;
  }
  return { points: new Float64Array(points), lengths: new Uint32Array(lengths), rings: new Uint32Array(counts), values: new Float64Array(values) };
}

export function* packLines(lines: Iterable<Line>): Generator<void, Packed> {
  const [closed, grows]: [number[], number[]] = [[], []];
  const packed = yield* packAreas(lazily(lines, (line) => {
    closed.push(Number(line.closed ?? false));
    grows.push(Number(line.grows ?? false));
    return { rings: [line.points], value: line.value ?? 1 };
  }));
  return { ...packed, lines: { closed: new Uint8Array(closed), grows: new Uint8Array(grows) } };
}

/** Sorts closed lines into outlines with their holes. A line inside of another one is a hole in it. */
function outlines(rings: readonly Ring[]): { outer: Ring; holes: Ring[] }[] {
  const parents = rings.map((ring) => rings.filter((other) => other !== ring && meet(boundsOf(other), boundsOf(ring)) && isInside([other], ring[0]!)));
  return rings.flatMap((outer, i) => (parents[i]!.length % 2 === 0
    ? [{ outer, holes: rings.filter((_, k) => parents[k]!.length === parents[i]!.length + 1 && parents[k]!.includes(outer)) }] : []));
}

/** The triangles for what was packed, one outline or line after the other, so that others can have a turn in between. */
export const trianglesFor = (packed: Packed): Generator<void, Triangles> => (packed.lines ? ribbonsOf(packed, packed.lines, packed.far ?? false) : areasOf(packed));

function* areasOf({ points, lengths, rings, values }: Packed): Generator<void, Triangles> {
  const count = points.length / 2;
  const corners = new Float32Array(count * AREA_CORNER);
  // Each hole costs two more triangles than its points.
  const triangles = new Uint32Array((count + lengths.length * 2) * 3);
  const ends = new Uint32Array(values.length);
  let [ring, from, corner, used] = [0, 0, 0, 0];

  /** A shape without holes, or with those that begin at `starts`. */
  function fill(flat: Float64Array | readonly number[], starts: readonly number[], value: number): void {
    const first = corner;
    for (let i = 0; i < flat.length; i += 2, corner++) {
      corners[corner * AREA_CORNER] = flat[i]!;
      corners[corner * AREA_CORNER + 1] = flat[i + 1]!;
      corners[corner * AREA_CORNER + 2] = value;
    }
    for (const at of earcut(flat, starts)) triangles[used++] = first + at;
  }

  for (const [area, value] of values.entries()) {
    if (rings[area] === 1) {
      const to = from + lengths[ring++]! * 2;
      fill(points.subarray(from, to), [], value);
      from = to;
      yield;
    } else {
      const own = Array.from({ length: rings[area]! }, () => Array.from({ length: lengths[ring++]! }, (): Point => ({ x: points[from++]!, y: points[from++]! })));
      for (const { outer, holes } of outlines(own)) {
        const [flat, starts]: [number[], number[]] = [[], []];
        for (const line of [outer, ...holes]) {
          if (line !== outer) starts.push(flat.length / 2);
          for (const { x, y } of line) flat.push(x, y);
        }
        fill(flat, starts, value);
        yield;
      }
    }
    ends[area] = used;
  }
  return { corners: fitted(corners, corner * AREA_CORNER), triangles: fitted(triangles, used), ends };
}

/** Lines for far away may be this many map units off. `FAR_TEXEL` of gl/view.ts makes sure that it is a quarter of a pixel at most. */
export const FAR_OFF = 0.8;

/**
 * Which points of a line matter from far away: all others are closer than `FAR_OFF` to the line without them (Douglas-Peucker).
 * A closed line keeps the point that is the farthest from its first one as well, or a small island would be nothing at all.
 */
function pointsFromFar(xs: Float64Array, ys: Float64Array, length: number, isClosed: boolean, keep: Uint8Array): void {
  keep.fill(0, 0, length);
  if (length === 0) return;
  keep[0] = keep[length - 1] = 1;
  const open: [from: number, to: number, always: boolean][] = [[0, length - 1, isClosed]];
  while (open.length > 0) {
    const [from, to, always] = open.pop()!;
    const [ax, ay] = [xs[from]!, ys[from]!];
    const [wx, wy] = [xs[to]! - ax, ys[to]! - ay];
    const long = wx * wx + wy * wy;
    let [most, at] = [-1, -1];
    for (let i = from + 1; i < to; i++) {
      const [x, y] = [xs[i]! - ax, ys[i]! - ay];
      const share = long > 0 ? Math.min(Math.max((x * wx + y * wy) / long, 0), 1) : 0;
      const off = (x - share * wx) ** 2 + (y - share * wy) ** 2;
      if (off > most) [most, at] = [off, i];
    }
    if (at < 0 || (!always && most <= FAR_OFF * FAR_OFF)) continue;
    keep[at] = 1;
    open.push([from, at, false], [at, to, false]);
  }
}

/** Corners sharper than this would stick out far. */
const LONGEST_MITER = 1.8;

function* ribbonsOf({ points, lengths, values }: Packed, { closed, grows }: NonNullable<Packed['lines']>, isFar: boolean): Generator<void, Triangles> {
  const most = points.length / 2 + lengths.length;
  const corners = new Float32Array(most * 2 * LINE_CORNER);
  const triangles = new Uint32Array(most * 6);
  const ends = new Uint32Array(values.length);
  const longest = lengths.reduce((a, b) => Math.max(a, b), 0) + 1;
  const [farTriangles, farEnds, keep] = [new Uint32Array(isFar ? most * 6 : 0), new Uint32Array(isFar ? values.length : 0), new Uint8Array(isFar ? longest : 0)];
  let farUsed = 0;
  // The line that is worked on: its points, and the way to the left of each stretch between two of them
  const [xs, ys, lefts, ups] = Array.from({ length: 4 }, () => new Float64Array(longest)) as [Float64Array, Float64Array, Float64Array, Float64Array];
  let [from, corner, used] = [0, 0, 0];
  for (const [line, value] of values.entries()) {
    const isClosed = closed[line] === 1;
    let length = 0;
    for (const to = from + lengths[line]! * 2; from < to; from += 2) {
      const [x, y] = [points[from]!, points[from + 1]!];
      if (length > 0 && x === xs[length - 1] && y === ys[length - 1]) continue;
      xs[length] = x;
      ys[length++] = y;
    }
    if (isClosed && length > 2) {
      xs[length] = xs[0]!;
      ys[length++] = ys[0]!;
    }
    const last = length - 1;
    const first = corner;
    let whole = 0;
    for (let i = 0; i < last; i++) {
      const [x, y] = [xs[i + 1]! - xs[i]!, ys[i + 1]! - ys[i]!];
      const long = Math.hypot(x, y);
      whole += long;
      lefts[i] = -y / (long || 1);
      ups[i] = x / (long || 1);
    }
    let along = 0;
    for (let i = 0; i < length; i++) {
      if (i > 0) along += Math.hypot(xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!);
      // The stretches before and after this point. At the ends of an open line both are the same one.
      const isEnd = i === 0 || i === last;
      const before = isEnd && isClosed ? last - 1 : Math.max(i - 1, 0);
      const after = isEnd && isClosed ? 0 : Math.min(i, last - 1);
      const [ax, ay, bx, by] = last > 0 ? [lefts[before]!, ups[before]!, lefts[after]!, ups[after]!] : [0, 0, 0, 0];
      const long = Math.hypot(ax + bx, ay + by) || 1;
      const [nx, ny] = [(ax + bx) / long, (ay + by) / long];
      const miter = Math.min(1 / Math.max(nx * ax + ny * ay, 0.2), LONGEST_MITER);
      const share = grows[line] === 1 && whole > 0 ? along / whole : 1;
      for (let side = -1; side <= 1; side += 2, corner++) {
        const at = corner * LINE_CORNER;
        corners[at] = xs[i]!;
        corners[at + 1] = ys[i]!;
        corners[at + 2] = nx * miter;
        corners[at + 3] = ny * miter;
        corners[at + 4] = side;
        corners[at + 5] = along;
        corners[at + 6] = value;
        corners[at + 7] = share;
      }
      if (i === 0) continue;
      // Two on each side of the stretch that ends here
      const at = corner - 2;
      triangles[used++] = at - 2;
      triangles[used++] = at - 1;
      triangles[used++] = at;
      triangles[used++] = at - 1;
      triangles[used++] = at + 1;
      triangles[used++] = at;
    }
    ends[line] = used;
    if (isFar) {
      pointsFromFar(xs, ys, length, isClosed, keep);
      for (let i = 1, before = first; i < length; i++) {
        if (keep[i] === 0) continue;
        const at = first + i * 2;
        farTriangles.set([before, before + 1, at, before + 1, at + 1, at], farUsed);
        farUsed += 6;
        before = at;
      }
      farEnds[line] = farUsed;
    }
    yield;
  }
  return { corners: fitted(corners, corner * LINE_CORNER), triangles: fitted(triangles, used), ends, ...(isFar && { far: { triangles: fitted(farTriangles, farUsed), ends: farEnds } }) };
}

/** Without the room that was not needed. */
const fitted = <Row extends Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>>(row: Row, length: number): Row => (row.length === length ? row : row.slice(0, length) as Row);
