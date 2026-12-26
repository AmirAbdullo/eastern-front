import { Buffer, BufferUsage, Geometry } from 'pixi.js';
import type { Point } from '../../core/hex';
import { meet } from '../layer';
import { boundsOf, isInside } from '../outline';
import { rounded } from './curves';
import { finish, type Step } from './steps';
import { AREA_CORNER, LINE_CORNER, packAreas, packLines, trianglesFor, type Area, type Line, type Packed, type Triangles } from './triangles';

export type { Area, Line };

/* Shapes and lines of the map as triangles. They are made once; colors, widths and what shows are up to the shaders. */

type Ring = readonly Point[];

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

const vertices = (data: Float32Array): Buffer => new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
const indices = (data: Uint32Array): Buffer => new Buffer({ data, usage: BufferUsage.INDEX | BufferUsage.COPY_DST });

/** Which triangles belong to each line or area, so that others of the same can show without making them again. */
export interface Parts {
  readonly geometry: Geometry;
  /** Where in the triangles each of them ends, and the next one begins. */
  readonly ends: Uint32Array;
  /** The same for the lines from far away. */
  readonly farEnds?: Uint32Array;
}

const twins = new WeakMap<Geometry, Geometry>();
/** Of lines from `ribbonSteps`: the same ones with fewer triangles for far away, or of those the ones for close up. Both have the same corners. */
export const twinOf = (geometry: Geometry): Geometry | undefined => twins.get(geometry);
function pair(geometry: Geometry, triangles: Uint32Array): void {
  const twin = new Geometry({ attributes: geometry.attributes, indexBuffer: indices(triangles) });
  twins.set(geometry, twin).set(twin, geometry);
}

/** The first two numbers of a corner are `aPosition` (map units), and the last one of an area is `aValue`. */
function areaParts({ corners, triangles, ends }: Triangles): Parts {
  const [buffer, stride] = [vertices(corners), AREA_CORNER * 4];
  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride, offset: 0 },
      aValue: { buffer, format: 'float32', stride, offset: 8 },
    },
    indexBuffer: indices(triangles),
  });
  return { geometry, ends };
}

/**
 * `aPosition` and `aOffset` (map units), `aSide` (-1 or 1), `aAlong` (map units from the first point), `aValue` (what the line
 * came with) and `aShare` (see `grows`). A program only names the ones it needs.
 */
function lineParts({ corners, triangles, ends, far }: Triangles): Parts {
  const [buffer, stride] = [vertices(corners), LINE_CORNER * 4];
  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride, offset: 0 },
      aOffset: { buffer, format: 'float32x2', stride, offset: 8 },
      aSide: { buffer, format: 'float32', stride, offset: 16 },
      aAlong: { buffer, format: 'float32', stride, offset: 20 },
      aValue: { buffer, format: 'float32', stride, offset: 24 },
      aShare: { buffer, format: 'float32', stride, offset: 28 },
    },
    indexBuffer: indices(triangles),
  });
  if (!far) return { geometry, ends };
  pair(geometry, far.triangles);
  return { geometry, ends, farEnds: far.ends };
}

/** At once, for the few that change while somebody plays. */
export const fills = (areas: Iterable<Area>): Parts => areaParts(finish(trianglesFor(finish(packAreas(areas)))));
export const ribbons = (lines: Iterable<Line>): Parts => lineParts(finish(trianglesFor(finish(packLines(lines)))));

/* ---------- Away from the page ---------- */

let worker: Worker | null = null;
let isBroken = false;
/** Who waits for an answer, by the number of the order. Null: there will be none. */
const waiting = new Map<number, (made: Triangles | null) => void>();
let orders = 0;

function broke(): void {
  isBroken = true;
  worker?.terminate();
  worker = null;
  for (const tell of waiting.values()) tell(null);
  waiting.clear();
}

/** Hands an order to the worker. Returns where the answer will be: null as long as there is none. */
function send(packed: Packed): { made: Triangles | 'none' | null } {
  const answer: ReturnType<typeof send> = { made: null };
  try {
    if (isBroken) throw new Error('No worker');
    if (!worker) {
      worker = new Worker(new URL('./triangleWorker.ts', import.meta.url), { type: 'module' });
      worker.addEventListener('message', ({ data: { id, made } }: MessageEvent<{ id: number; made: Triangles }>) => {
        waiting.get(id)?.(made);
        waiting.delete(id);
      });
      worker.addEventListener('error', broke);
    }
    waiting.set(++orders, (made) => { answer.made = made ?? 'none'; });
    // A copy, because the page needs it itself if the worker fails. It takes well under a millisecond.
    worker.postMessage({ id: orders, packed });
  } catch {
    broke();
    answer.made = 'none';
  }
  return answer;
}

/** The land of the world takes a third of a second as triangles, so a worker makes them. When there is none, the page does, step by step. */
function* away(packing: Generator<void, Packed>): Generator<Step, Triangles> {
  const packed = yield* packing;
  const answer = send(packed);
  while (answer.made === null) yield 'wait';
  return answer.made === 'none' ? yield* trianglesFor(packed) : answer.made;
}

export function* fillSteps(areas: Iterable<Area>): Generator<Step, Parts> {
  return areaParts(yield* away(packAreas(areas)));
}

function* packFar(lines: Iterable<Line>): Generator<void, Packed> {
  return { ...(yield* packLines(lines)), far: true };
}

/** They have a twin for far away, see `twinOf`. */
export function* ribbonSteps(lines: Iterable<Line>): Generator<Step, Parts> {
  return lineParts(yield* away(packFar(lines)));
}

/* ---------- Lines that go on in others ---------- */

/** How far a line turns away from another one that ends where it starts, from 0 for straight on to pi for back again. */
function bendOf(before: Ring, after: Ring): number {
  const [a, b, c, d] = [before.at(-2)!, before.at(-1)!, after[0]!, after[1]!];
  const turn = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(d.y - c.y, d.x - c.x));
  return Math.min(turn, 2 * Math.PI - turn);
}

/**
 * Joins lines that go on where another one ends, so that a front of many borders is one line without a seam. Where three meet,
 * the two that are the straightest go together. Lines may be turned around for that, unless their direction matters. The corners
 * where they meet become curves, which goes no farther from the borders than half the width of a front.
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
    return [rounded(extend(extend([...start], false).toReversed(), true).toReversed())];
  });
}

/* ---------- Some of them ---------- */

/** Some of the lines or areas, with the corners that are there already. */
export function someOf({ geometry }: Parts): Geometry {
  const some = new Geometry({ attributes: geometry.attributes, indexBuffer: indices(new Uint32Array(6)) });
  if (twinOf(geometry)) pair(some, new Uint32Array(6));
  return some;
}

function choose(some: Geometry, geometry: Geometry, ends: Uint32Array, chosen: readonly number[]): void {
  const all = geometry.indexBuffer.data as Uint32Array;
  const startOf = (i: number): number => ends[i - 1] ?? 0;
  const next = new Uint32Array(Math.max(chosen.reduce((sum, i) => sum + ends[i]! - startOf(i), 0), 3));
  let at = 0;
  for (const i of chosen) {
    const [from, to] = [startOf(i), ends[i]!];
    next.set(all.subarray(from, to), at);
    at += to - from;
  }
  some.indexBuffer.data = next;
}

/** Chooses which ones show. Without any, one triangle without a size stays. */
export function showSome(some: Geometry, { geometry, ends, farEnds }: Parts, chosen: readonly number[]): void {
  choose(some, geometry, ends, chosen);
  const [someFar, far] = [twinOf(some), twinOf(geometry)];
  if (someFar && far && farEnds) choose(someFar, far, farEnds, chosen);
}

export function quad(x: number, y: number, width: number, height: number): Geometry {
  return new Geometry({
    attributes: { aPosition: { buffer: vertices(new Float32Array([x, y, x + width, y, x + width, y + height, x, y + height])), format: 'float32x2' } },
    indexBuffer: indices(new Uint32Array([0, 1, 2, 0, 2, 3])),
  });
}
