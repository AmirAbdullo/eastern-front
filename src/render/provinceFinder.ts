import type { Point } from '../core/hex';
import type { WorldShapes } from './regionShapes';

/*
 * Which province a spot is in. The cursor asks this all the time and a stroke over the map many times for each step, so nothing
 * here may go through all provinces, or around the whole coast of a continent.
 */

type Rings = readonly (readonly Point[])[];

/** Height of the rows that lines are sorted into, in map units. */
const ROW = 12;
/** Size of the squares that say what is near them. */
const SQUARE = 48;

/** Tells whether a spot is inside of closed lines. Inside of two of them is outside again. */
function insideOf(rings: Rings): (spot: Point) => boolean {
  let rows: Map<number, number[]> | null = null;
  /** Each row knows the lines that go through it, as two points in a list of numbers. Sorted when somebody first asks. */
  const sort = (): Map<number, number[]> => {
    const sorted = new Map<number, number[]>();
    for (const ring of rings) ring.forEach((a, i) => {
      const b = ring[i + 1] ?? ring[0]!;
      if (a.y === b.y) return;
      const last = Math.floor(Math.max(a.y, b.y) / ROW);
      for (let row = Math.floor(Math.min(a.y, b.y) / ROW); row <= last; row++) {
        const lines = sorted.get(row);
        if (lines) lines.push(a.x, a.y, b.x, b.y);
        else sorted.set(row, [a.x, a.y, b.x, b.y]);
      }
    });
    return sorted;
  };
  return ({ x, y }) => {
    const lines = (rows ??= sort()).get(Math.floor(y / ROW)) ?? [];
    let inside = false;
    for (let i = 0; i < lines.length; i += 4) {
      const [ax, ay, bx, by] = [lines[i]!, lines[i + 1]!, lines[i + 2]!, lines[i + 3]!];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  };
}

/** Finds the first of some shapes that a spot is in. */
function finderOf<T>(shapes: Iterable<readonly [T, Rings]>): (spot: Point) => T | null {
  const squares = new Map<string, { readonly what: T; readonly holds: (spot: Point) => boolean }[]>();
  for (const [what, rings] of shapes) {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of rings) for (const { x, y } of ring) {
      [left, right] = [Math.min(left, x), Math.max(right, x)];
      [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
    }
    const shape = { what, holds: insideOf(rings) };
    for (let col = Math.floor(left / SQUARE); col <= Math.floor(right / SQUARE); col++) {
      for (let row = Math.floor(top / SQUARE); row <= Math.floor(bottom / SQUARE); row++) {
        const key = `${col} ${row}`;
        const near = squares.get(key);
        if (near) near.push(shape);
        else squares.set(key, [shape]);
      }
    }
  }
  return (spot) => squares.get(`${Math.floor(spot.x / SQUARE)} ${Math.floor(spot.y / SQUARE)}`)?.find(({ holds }) => holds(spot))?.what ?? null;
}

type Finder = (spot: Point, reach: number) => string | null;

const known = new WeakMap<WorldShapes, Finder>();

function* createFinder(shapes: WorldShapes): Generator<void, Finder> {
  const provinceAt = finderOf([...shapes.provinces].map(([id, { outline }]) => [id, outline] as const));
  yield;
  // Provinces go some way out to sea. What lies on top decides, so lakes come before the land they are in.
  const surfaceAt = finderOf(shapes.layers.toReversed().flatMap(({ is, shapes: parts }) => parts.map((part) => [is, [part]] as const)));
  yield;
  const isLand = (spot: Point) => surfaceAt(spot) === 'land';
  // Islands are hard to hit, and so is the land around a lake or a fjord, where the army stands in the middle of the water.
  const small = [...shapes.provinces].filter(([, { center, borders }]) => !borders.some(({ to, dry }) => dry && to !== null) || !isLand(center));
  return (spot, reach) => {
    const id = isLand(spot) ? provinceAt(spot) : null;
    if (id !== null) return id;
    let best: { id: string | null; away: number } = { id: null, away: reach };
    for (const [other, { center }] of small) {
      const away = Math.hypot(center.x - spot.x, center.y - spot.y);
      if (away <= best.away) best = { id: other, away };
    }
    return best.id;
  };
}

/** Sorts the outlines in small steps. Otherwise the first search has to wait for all of it. */
export function* prepareFinder(shapes: WorldShapes): Generator<void> {
  if (!known.has(shapes)) known.set(shapes, yield* createFinder(shapes));
}

/**
 * The province at a spot of the map, or null at sea and in lands that are not in the war. Next to a small island, as far as
 * `reach` away, is close enough.
 */
export function provinceAtSpot(shapes: WorldShapes, spot: Point, reach = 0): string | null {
  for (const _ of prepareFinder(shapes));
  return known.get(shapes)!(spot, reach);
}
