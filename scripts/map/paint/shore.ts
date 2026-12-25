import type { Drawing } from '../../../data/map/index.ts';
import { decodeLine } from '../../../data/map/lines.ts';
import { mapEdges, project, UNIT } from '../../../data/map/projection.ts';
import { soften } from '../../../src/render/soften.ts';

/*
 * Where water ends and land begins, from the very lines that the game draws: land and lakes of drawing.json with their corners
 * taken off. All in map units of the whole world.
 */

type Point = { readonly x: number; readonly y: number };
type Ring = readonly Point[];

export const WIDTH = (mapEdges.east - mapEdges.west) * UNIT;
export const HEIGHT = project([0, mapEdges.south])[1];

const areaOf = (ring: Ring): number => ring.reduce((sum, { x, y }, i) => {
  const next = ring[i + 1] ?? ring[0]!;
  return sum + x * next.y - next.x * y;
}, 0);

/** A stretch of coast, with what is on it: 1 for land and its inner seas, and for lakes 2 and up, each with a number of its own. */
interface Edge { readonly ax: number; readonly ay: number; readonly bx: number; readonly by: number; readonly of: number }

export interface Shore {
  /** The true coast, four numbers for each stretch: from x, y to x, y. */
  readonly lines: Float64Array;
  /** 0 on land, 1 in the open sea, and from 2 up in the waters that lie in land: lakes and the Caspian. */
  waterAt(x: number, y: number): number;
  /** Where lines cross a row, from left to right. Between two of them it is all land or all water. */
  crossings(y: number): number[];
  /** Map units to the coast, up to `far`: positive on land. Exact, but slow. */
  distance(x: number, y: number, far: number): number;
}

/** Lines sorted by the rows and columns of a coarse grid, so that few have to be looked at. */
const CELL = 16;

/** `drawing` is what drawing.json holds. */
export function readShore(drawing: Drawing): Shore {
  const [land, lakes] = [drawing.land, drawing.lakes].map((lines) => lines.map((line): Ring => soften(decodeLine(line)))) as [Ring[], Ring[]];
  const areas = land.map(areaOf);
  // As in `landOf` of gl/geometry.ts: what goes around the other way than the largest piece is a sea inside of the land.
  const main = Math.sign(areas.reduce((most, area) => (Math.abs(area) > Math.abs(most) ? area : most), 0));
  const inner = land.filter((_, i) => Math.sign(areas[i]!) !== main);
  const edgesOf = (ring: Ring, of: number): Edge[] => ring.map((a, i) => {
    const b = ring[i + 1] ?? ring[0]!;
    return { ax: a.x, ay: a.y, bx: b.x, by: b.y, of };
  });
  const edges = [...land.flatMap((ring) => edgesOf(ring, 1)), ...lakes.flatMap((ring, i) => edgesOf(ring, 2 + inner.length + i))];
  // Once more with a number of its own, to know in which inner sea a spot is.
  const seas = inner.flatMap((ring, i) => edgesOf(ring, 2 + i));

  const rowsOf = (list: readonly Edge[]): Edge[][] => {
    const rows = Array.from({ length: Math.ceil(HEIGHT / CELL) + 3 }, (): Edge[] => []);
    for (const edge of list) {
      const [from, to] = [Math.min(edge.ay, edge.by), Math.max(edge.ay, edge.by)].map((y) => Math.floor(y / CELL) + 1) as [number, number];
      for (let row = Math.max(from, 0); row <= Math.min(to, rows.length - 1); row++) rows[row]!.push(edge);
    }
    return rows;
  };
  const [rows, seaRows] = [rowsOf(edges), rowsOf(seas)];

  function waterAt(x: number, y: number): number {
    const row = Math.min(Math.max(Math.floor(y / CELL) + 1, 0), rows.length - 1);
    /** How often each closed line goes around the spot. */
    const turns = new Map<number, number>();
    const count = (list: readonly Edge[]): void => {
      for (const { ax, ay, bx, by, of } of list) {
        if (ay > y === by > y || x >= ((bx - ax) * (y - ay)) / (by - ay) + ax) continue;
        turns.set(of, (turns.get(of) ?? 0) + (by > ay ? 1 : -1));
      }
    };
    count(rows[row]!);
    const around = turns.get(1) ?? 0;
    turns.delete(1);
    for (const [of, times] of turns) if (times !== 0) return of;
    // A line around the land counts as one way or the other, by how the source turns it.
    if (around * insideOf > 0) return 0;
    count(seaRows[row]!);
    for (const [of, times] of turns) if (times !== 0) return of;
    return 1;
  }
  // Which way the lines around land count: seen from the middle of Asia
  let insideOf = 1;
  const [mx, my] = project([90, 50]);
  if (waterAt(mx, my) !== 0) insideOf = -1;

  function crossings(y: number): number[] {
    const row = Math.min(Math.max(Math.floor(y / CELL) + 1, 0), rows.length - 1);
    return rows[row]!.filter(({ ay, by }) => ay > y !== by > y).map(({ ax, ay, bx, by }) => ((bx - ax) * (y - ay)) / (by - ay) + ax).sort((a, b) => a - b);
  }

  /** Where two lakes touch, or a lake and a sea, there is no coast between them. */
  function trueParts(ax: number, ay: number, bx: number, by: number, keep: number[]): void {
    const long = Math.hypot(bx - ax, by - ay);
    if (long === 0) return;
    const [nx, ny] = [(-(by - ay) / long) * 0.02, ((bx - ax) / long) * 0.02];
    const is = [0.03, 0.5, 0.97].map((t) => {
      const [x, y] = [ax + (bx - ax) * t, ay + (by - ay) * t];
      return (waterAt(x + nx, y + ny) === 0) !== (waterAt(x - nx, y - ny) === 0);
    });
    if (is.every((coast) => coast)) keep.push(ax, ay, bx, by);
    else if (is.some((coast) => coast) && long > 0.4) {
      const [x, y] = [(ax + bx) / 2, (ay + by) / 2];
      trueParts(ax, ay, x, y, keep);
      trueParts(x, y, bx, by, keep);
    }
  }
  const kept: number[] = [];
  for (const { ax, ay, bx, by } of edges) trueParts(ax, ay, bx, by, kept);
  const lines = Float64Array.from(kept);

  /** Lines may begin left of the map and above it. */
  const keyOf = (col: number, row: number): number => (row + 1000) * 10_000 + col + 2000;
  const cells = new Map<number, number[]>();
  for (let i = 0; i < lines.length; i += 4) {
    const spots = [0, 1, 2, 3].map((k) => Math.floor(lines[i + k]! / CELL));
    for (let row = Math.min(spots[1]!, spots[3]!); row <= Math.max(spots[1]!, spots[3]!); row++) {
      for (let col = Math.min(spots[0]!, spots[2]!); col <= Math.max(spots[0]!, spots[2]!); col++) {
        const key = keyOf(col, row);
        const there = cells.get(key);
        if (there) there.push(i);
        else cells.set(key, [i]);
      }
    }
  }
  return {
    lines,
    waterAt,
    crossings,
    distance(x, y, far) {
      let least = far ** 2;
      const [left, right, up, down] = [x - far, x + far, y - far, y + far].map((v) => Math.floor(v / CELL)) as [number, number, number, number];
      for (let row = up; row <= down; row++) {
        for (let col = left; col <= right; col++) for (const i of cells.get(keyOf(col, row)) ?? []) least = Math.min(least, squareTo(lines, i, x, y));
      }
      return Math.sqrt(least) * (waterAt(x, y) === 0 ? 1 : -1);
    },
  };
}

/** The square of the way from a spot to a stretch of coast. */
export function squareTo(lines: Float64Array, i: number, x: number, y: number): number {
  const [ax, ay] = [lines[i]!, lines[i + 1]!];
  const [dx, dy] = [lines[i + 2]! - ax, lines[i + 3]! - ay];
  const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0), 1);
  return (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
}
