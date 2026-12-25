import { Buffer, BufferUsage, earcut, Geometry } from 'pixi.js';
import type { Point } from '../../core/hex';
import { boundsOf, isInside } from '../regionShapes';
import { meet } from '../layer';

/* Shapes and lines of the map as triangles. They are made once; colors, widths and what shows are up to the shaders. */

type Ring = readonly Point[];

/** Some closed lines with a number that the shader gets for everything inside them. */
export interface Area {
  readonly rings: readonly Ring[];
  readonly value: number;
}

/** Sorts closed lines into outlines with their holes. A line inside of another one is a hole in it. */
function outlines(rings: readonly Ring[]): { outer: Ring; holes: Ring[] }[] {
  if (rings.length === 1) return [{ outer: rings[0]!, holes: [] }];
  const parents = rings.map((ring) => rings.filter((other) => other !== ring && meet(boundsOf(other), boundsOf(ring)) && isInside([other], ring[0]!)));
  return rings.flatMap((outer, i) => (parents[i]!.length % 2 === 0
    ? [{ outer, holes: rings.filter((_, k) => parents[k]!.length === parents[i]!.length + 1 && parents[k]!.includes(outer)) }] : []));
}

const turnOf = (ring: Ring): number => ring.reduce((sum, { x, y }, i) => {
  const next = ring[i + 1] ?? ring[0]!;
  return sum + x * next.y - next.x * y;
}, 0);

/** Coasts as they come from the map: what goes around the other way is a sea inside of the land, such as the Caspian. */
export function landOf(rings: readonly Ring[]): Ring[][] {
  const turns = rings.map(turnOf);
  const main = Math.sign(turns.reduce((most, turn) => (Math.abs(turn) > Math.abs(most) ? turn : most), 0));
  const lands = rings.filter((_, i) => Math.sign(turns[i]!) === main).map((ring): Ring[] => [ring]);
  rings.forEach((hole, i) => {
    if (Math.sign(turns[i]!) === main) return;
    lands.find(([outer]) => meet(boundsOf(outer!), boundsOf(hole)) && isInside([outer!], hole[0]!))?.push(hole);
  });
  return lands;
}

/** Takes the edge off sharp corners, which would show close up. */
export function soften(ring: Ring): Ring {
  const soft: Point[] = [];
  ring.forEach((point, i) => {
    const [before, after] = [ring.at(i - 1)!, ring[i + 1] ?? ring[0]!];
    const [ax, ay, bx, by] = [before.x - point.x, before.y - point.y, after.x - point.x, after.y - point.y];
    const [a, b] = [Math.hypot(ax, ay) || 1, Math.hypot(bx, by) || 1];
    if ((ax * bx + ay * by) / (a * b) < -0.93) {
      soft.push(point);
      return;
    }
    const [p, q] = [Math.min(0.3, 5 / a), Math.min(0.3, 5 / b)];
    soft.push({ x: point.x + ax * p, y: point.y + ay * p }, { x: point.x + ((ax * p + bx * q) * 0.25), y: point.y + ((ay * p + by * q) * 0.25) }, { x: point.x + bx * q, y: point.y + by * q });
  });
  return soft;
}

const vertices = (data: Float32Array): Buffer => new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
const indices = (data: Uint32Array): Buffer => new Buffer({ data, usage: BufferUsage.INDEX | BufferUsage.COPY_DST });

/** Runs the steps of something at once. */
function finish<T>(steps: Generator<void, T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export const fills = (areas: Iterable<Area>): Parts => finish(fillSteps(areas));
export const ribbons = (lines: readonly Line[]): Parts => finish(ribbonSteps(lines));

/** One area after the other, so that others can have a turn in between. */
export function* fillSteps(areas: Iterable<Area>): Generator<void, Parts> {
  const points: number[] = [];
  const triangles: number[] = [];
  const spans: [number, number][] = [];
  for (const { rings, value } of areas) {
    const start = triangles.length;
    for (const { outer, holes } of outlines(rings)) {
      const flat: number[] = [];
      const starts: number[] = [];
      for (const ring of [outer, ...holes]) {
        if (ring !== outer) starts.push(flat.length / 2);
        for (const { x, y } of ring) flat.push(x, y);
      }
      const first = points.length / 3;
      for (let i = 0; i < flat.length; i += 2) points.push(flat[i]!, flat[i + 1]!, value);
      for (const corner of earcut(flat, starts)) triangles.push(first + corner);
      yield;
    }
    spans.push([start, triangles.length]);
  }
  const buffer = vertices(new Float32Array(points));
  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride: 12, offset: 0 },
      aValue: { buffer, format: 'float32', stride: 12, offset: 8 },
    },
    indexBuffer: indices(new Uint32Array(triangles)),
  });
  return { geometry, spans };
}

/** A line as a ribbon of triangles, which the shader makes as wide as it wants. */
export interface Line {
  readonly points: readonly Point[];
  readonly value?: number;
  readonly closed?: boolean;
}

/** How far a line turns away from another one that ends where it starts, from 0 for straight on to pi for back again. */
function bendOf(before: Ring, after: Ring): number {
  const [a, b, c, d] = [before.at(-2)!, before.at(-1)!, after[0]!, after[1]!];
  const turn = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(d.y - c.y, d.x - c.x));
  return Math.min(turn, 2 * Math.PI - turn);
}

/**
 * Joins lines that go on where another one ends, so that a front of many borders is one line without a seam. Where three meet,
 * the two that are the straightest go together. Lines may be turned around for that, unless their direction matters.
 */
export function chain(lines: readonly Ring[], turns = true): Ring[] {
  const keyOf = ({ x, y }: Point) => `${x} ${y}`;
  const left = new Set(lines.filter(({ length }) => length > 1));
  const ends = new Map<string, Set<Ring>>();
  for (const line of left) for (const end of [keyOf(line[0]!), keyOf(line.at(-1)!)]) ends.set(end, (ends.get(end) ?? new Set()).add(line));
  const take = (line: Ring) => {
    left.delete(line);
    for (const end of [line[0]!, line.at(-1)!]) ends.get(keyOf(end))!.delete(line);
  };
  /** Goes on from the last point for as long as there are lines. */
  const extend = (path: Point[], backward: boolean): Point[] => {
    for (;;) {
      const end = keyOf(path.at(-1)!);
      const ways = [...ends.get(end)!].flatMap((line) => [
        ...(keyOf(line[0]!) === end && (turns || !backward) ? [{ line, way: line }] : []),
        ...(keyOf(line.at(-1)!) === end && (turns || backward) ? [{ line, way: line.toReversed() }] : []),
      ]).toSorted((one, other) => bendOf(path, one.way) - bendOf(path, other.way));
      const [next, ...others] = ways;
      if (!next || others.some(({ way }) => bendOf(next.way.slice(0, 2).toReversed(), way) < bendOf(path, next.way))) return path;
      take(next.line);
      for (const point of next.way.slice(1)) path.push(point);
    }
  };
  return lines.flatMap((start) => {
    if (!left.has(start)) return [];
    take(start);
    return [extend(extend([...start], false).toReversed(), true).toReversed()];
  });
}

/** Which triangles belong to each line or area, so that others of the same can show without making them again. */
export interface Parts {
  readonly geometry: Geometry;
  readonly spans: readonly (readonly [from: number, to: number])[];
}

/** Corners sharper than this would stick out far. */
const LONGEST_MITER = 1.8;

export function* ribbonSteps(lines: readonly Line[]): Generator<void, Parts> {
  const data: number[] = [];
  const triangles: number[] = [];
  const spans: [number, number][] = [];
  for (const { points, value = 1, closed = false } of lines) {
    const start = triangles.length;
    const path = points.filter(({ x, y }, i) => i === 0 || x !== points[i - 1]!.x || y !== points[i - 1]!.y);
    if (closed && path.length > 2) path.push(path[0]!);
    const first = data.length / 7;
    let along = 0;
    const normal = (i: number): Point | null => {
      const [a, b] = [path[i], path[i + 1]];
      if (!a || !b) return null;
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: -(b.y - a.y) / long, y: (b.x - a.x) / long };
    };
    path.forEach((point, i) => {
      if (i > 0) along += Math.hypot(point.x - path[i - 1]!.x, point.y - path[i - 1]!.y);
      const [before, after] = closed && (i === 0 || i === path.length - 1) ? [normal(path.length - 2), normal(0)] : [normal(i - 1), normal(i)];
      const [a, b] = [before ?? after ?? { x: 0, y: 0 }, after ?? before ?? { x: 0, y: 0 }];
      const middle = { x: a.x + b.x, y: a.y + b.y };
      const long = Math.hypot(middle.x, middle.y) || 1;
      const [nx, ny] = [middle.x / long, middle.y / long];
      const miter = Math.min(1 / Math.max(nx * a.x + ny * a.y, 0.2), LONGEST_MITER);
      for (const side of [-1, 1]) data.push(point.x, point.y, nx * miter, ny * miter, side, along, value);
      if (i > 0) {
        const at = first + i * 2;
        triangles.push(at - 2, at - 1, at, at - 1, at + 1, at);
      }
    });
    spans.push([start, triangles.length]);
    yield;
  }
  const buffer = vertices(new Float32Array(data));
  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride: 28, offset: 0 },
      aOffset: { buffer, format: 'float32x2', stride: 28, offset: 8 },
      aSide: { buffer, format: 'float32', stride: 28, offset: 16 },
      aAlong: { buffer, format: 'float32', stride: 28, offset: 20 },
      aValue: { buffer, format: 'float32', stride: 28, offset: 24 },
    },
    indexBuffer: indices(new Uint32Array(triangles)),
  });
  return { geometry, spans };
}

/** Some of the lines or areas, with the corners that are there already. */
export function someOf({ geometry }: Parts): Geometry {
  return new Geometry({ attributes: geometry.attributes, indexBuffer: indices(new Uint32Array(6)) });
}

/** Chooses which ones show. Without any, one triangle without a size stays. */
export function showSome(some: Geometry, { geometry, spans }: Parts, chosen: readonly number[]): void {
  const all = geometry.indexBuffer.data as Uint32Array;
  const next = new Uint32Array(Math.max(chosen.reduce((sum, i) => sum + spans[i]![1] - spans[i]![0], 0), 3));
  let at = 0;
  for (const i of chosen) {
    const [from, to] = spans[i]!;
    next.set(all.subarray(from, to), at);
    at += to - from;
  }
  some.indexBuffer.data = next;
}

export function quad(x: number, y: number, width: number, height: number): Geometry {
  return new Geometry({
    attributes: { aPosition: { buffer: vertices(new Float32Array([x, y, x + width, y, x + width, y + height, x, y + height])), format: 'float32x2' } },
    indexBuffer: indices(new Uint32Array([0, 1, 2, 0, 2, 3])),
  });
}
