import type { Point } from '../../core/hex';
import type { River, WorldShapes } from '../regionShapes';
import { evenly, softened } from './curves';

/*
 * How wide each river is, from its source to its mouth. The map has a river in pieces that end where another one joins, and only
 * says how important each piece is. Drawn like that, every piece would be a band of one width, and a river would get wider in
 * steps. So the widths are worked out for the places where pieces meet, and each piece goes from one to the next. The same places
 * hold the pieces together when their corners are rounded.
 */

export interface Stream {
  /** Width at the first and at the last point, in the units of the ribbons: from about 0.3 to 6. */
  readonly from: number;
  readonly to: number;
}

/** The bigger a river, the wider. */
const wideAs = (rank: number): number => Math.max(5.4 - rank * 0.55, 1);
/** After so many map units, also counting all that flow into it, a river is as wide as its rank allows. */
const LONG = 2600;
/** How wide a river is where it begins, as a share of that. */
const SPRING = 0.22;

const keyOf = ({ x, y }: { x: number; y: number }): string => `${x} ${y}`;

const lengthOf = ({ line }: River): number => {
  let long = 0;
  for (let i = 1; i < line.length; i++) long += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
  return long;
};

/** How wide each of the rivers is, in their order. */
export function streamsOf(rivers: readonly River[]): readonly Stream[] {
  const ends = rivers.map(({ line }) => ({ from: keyOf(line[0]!), to: keyOf(line.at(-1)!) }));
  const lengths = rivers.map(lengthOf);
  const into = new Map<string, number[]>();
  ends.forEach(({ to }, i) => into.set(to, [...(into.get(to) ?? []), i]));

  /** How much river lies above the end of a piece, with the piece itself. */
  const drain = (last: number): number => {
    // Not a function that calls itself: some rivers have a hundred pieces. Two that run in a circle are only counted once.
    const seen = new Set([last]);
    let sum = 0;
    for (const i of seen) {
      sum += lengths[i]!;
      for (const above of into.get(ends[i]!.from) ?? []) seen.add(above);
    }
    return sum;
  };
  const full = rivers.map(({ rank }, i) => wideAs(rank) * (0.62 + 0.45 * Math.min(Math.sqrt(drain(i) / LONG), 1)));
  return rivers.map(({ source }, i) => {
    const to = full[i]!;
    // It goes on from the widest that ends where it begins. An arm of a delta is not wider than its own rank allows.
    const above = into.get(ends[i]!.from) ?? [];
    if (above.length === 0) return { from: source ? to * SPRING : to * 0.8, to };
    return { from: Math.min(Math.max(...above.map((other) => full[other]!)), to), to };
  });
}

/** Both widths in one number, because a corner of a ribbon only has room for one. `streamGlsl` takes them apart again. */
export const packed = ({ from, to }: Stream): number => Math.floor(to * 64) + from / 8;
export const streamGlsl = `
vec2 streamOf(float value) { return vec2(fract(value) * 8.0, floor(value) / 64.0); }
`;

/* ---------- The way they take ---------- */

/** How far apart the points of a river are, in map units, and over how many of them a corner is rounded. */
const [APART, REACH] = [1.5, 3];
/** How far a river winds to each side, in map units, and how long its bends are, as shares of 2 pi for each map unit. */
const [WINDS, BENDS] = [1.05, 0.34];
/** So many map units before its ends a river winds less and less, so that pieces meet where they did. */
const SETTLES = 9;
/** The same as squares of this size along borders: many of those run down a river, and the two have to stay together. */
const SQUARE = 4;

/** Always the same at the same place, so that both sides of the world and all campaigns have the same rivers. */
const windAt = (x: number, y: number): number => (
  Math.sin(x * BENDS + 2.1 * Math.sin(y * BENDS * 0.43)) + Math.sin(y * BENDS * 1.13 + 1.9 * Math.sin(x * BENDS * 0.37) + 1.3)
) * 0.5;

/** Says whether a border is close to a spot: in the same square or in one next to it. */
type NearBorder = (spot: Point) => boolean;

/** Rivers begin and end a little outside of the part that shows. */
const RIM = 80;

function* nearBorders(borders: Iterable<readonly Point[]>, width: number, height: number): Generator<void, NearBorder> {
  const [across, down] = [width, height].map((length) => Math.ceil((length + 2 * RIM) / SQUARE) + 2) as [number, number];
  const squares = new Uint8Array(across * down);
  // Whatever is outside goes into the squares at the rim.
  const at = (x: number, y: number): number => {
    const [col, row] = [Math.floor((x + RIM) / SQUARE), Math.floor((y + RIM) / SQUARE)];
    return Math.min(Math.max(row, 1), down - 2) * across + Math.min(Math.max(col, 1), across - 2);
  };
  let count = 0;
  for (const line of borders) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const steps = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / SQUARE) || 1;
      for (let k = 0; k < steps; k++) squares[at(a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps)] = 1;
    }
    if (++count % 800 === 0) yield;
  }
  return ({ x, y }) => {
    const middle = at(x, y);
    for (const row of [middle - across, middle, middle + across]) if (squares[row - 1] || squares[row] || squares[row + 1]) return true;
    return false;
  };
}

/** Goes on after some of many, so that there is room for others in between. */
function* few<From, To>(items: readonly From[], work: (item: From, i: number) => To): Generator<void, To[]> {
  const done: To[] = [];
  for (const [i, item] of items.entries()) {
    done.push(work(item, i));
    if (i % 200 === 199) yield;
  }
  return done;
}

/** Whether a line that goes on in another one turns back there. That is no bend, and a curve through it would be far from both. */
function turnsBack(before: readonly Point[], after: readonly Point[]): boolean {
  const [a, b, c] = [before.at(-REACH - 1) ?? before[0]!, after[0]!, after[REACH] ?? after.at(-1)!];
  return (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0;
}

/**
 * The rivers without the corners of the map data, and with small bends of their own. They still begin, end and meet each other at the
 * same places, or less than a map unit from there, and wind only where no border runs beside them.
 */
export function* windingRivers(
  { rivers, width, height }: Pick<WorldShapes, 'rivers' | 'width' | 'height'>, streams: readonly Stream[], borders: Iterable<readonly Point[]>,
): Generator<void, readonly (readonly Point[])[]> {
  const isNearBorder = yield* nearBorders(borders, width, height);
  yield;
  const lines = yield* few(rivers, ({ line }) => evenly(line, APART));
  yield;
  // Where a river goes on in another piece, both know how, and there is no corner between them. It is the widest that goes on.
  const [into, from] = [new Map<string, number>(), new Map<string, number>()];
  rivers.forEach(({ line }, i) => {
    const [start, end] = [keyOf(line[0]!), keyOf(line.at(-1)!)];
    const [above, below] = [into.get(end), from.get(start)];
    if (above === undefined || streams[i]!.to > streams[above]!.to) into.set(end, i);
    if (below === undefined || streams[i]!.to > streams[below]!.to) from.set(start, i);
  });
  /** Where the pieces that go on in each other pass the places where others join them. */
  const meets = new Map<string, Point>();
  const soft = yield* few(lines, (points, i) => {
    const [start, end] = [keyOf(points[0]!), keyOf(points.at(-1)!)];
    const [above, below] = [into.get(start), from.get(end)];
    const before = above !== undefined && above !== i && from.get(start) === i && !turnsBack(lines[above]!, points) ? lines[above]! : null;
    const after = below !== undefined && below !== i && into.get(end) === i && !turnsBack(points, lines[below]!) ? lines[below]! : null;
    const round = softened(points, REACH, before?.slice(-REACH - 1, -1), after?.slice(1, REACH + 1));
    if (before) meets.set(start, round[0]!);
    if (after && !meets.has(end)) meets.set(end, round.at(-1)!);
    return round;
  });
  yield;
  return yield* few(soft, (points, i) => {
    const line = lines[i]!;
    const last = points.length - 1;
    const ends = [line[0]!, line[last]!].map((end, k) => {
      const [to, at] = [meets.get(keyOf(end)) ?? end, points[k * last]!];
      return { x: to.x - at.x, y: to.y - at.y };
    }) as [Point, Point];
    const together = Math.min(4, last);
    // How much it winds at each point: slowly more and slowly less
    const [much, most] = [new Float32Array(last + 1), APART / SETTLES];
    for (let k = 1; k <= last; k++) much[k] = isNearBorder(points[k]!) ? 0 : Math.min(much[k - 1]! + most, 1);
    much[last] = 0;
    for (let k = last - 1; k >= 0; k--) much[k] = Math.min(much[k]!, much[k + 1]! + most);
    return points.map(({ x, y }, k) => {
      const [a, b] = [points[Math.max(k - 1, 0)]!, points[Math.min(k + 1, last)]!];
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const share = much[k]!;
      const wind = share === 0 ? 0 : (windAt(x, y) * WINDS * share * share * (3 - 2 * share)) / long;
      // What an end has to move, the first and the last few points do together, but never the other end.
      const [first, final] = [Math.max(1 - k / together, 0), Math.max(1 - (last - k) / together, 0)];
      return {
        x: x - (b.y - a.y) * wind + ends[0].x * first + ends[1].x * final,
        y: y + (b.x - a.x) * wind + ends[0].y * first + ends[1].y * final,
      };
    });
  });
}
