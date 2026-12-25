import { terrainAt } from '../../core/battle';
import {
  allHexes, DIRECTIONS, hexDistance, hexKey, hexToPoint, inGrid, neighbors, toOffset, type GridSize, type Hex, type Point,
} from '../../core/hex';
import type { BattleState } from '../../core/types';
import { HEX_SIZE, mapBounds, type Rect } from '../camera';
import { hash, seedOf, valueNoise } from './random';

/*
 * What the ground of a battle has besides its hexes: where the river runs, and roads between the towns.
 * Roads are only for the eye. The rules do not know them, so they never cross water where a unit would have to swim.
 */

type Ground = Pick<BattleState, 'map' | 'objectives'>;

export interface Layout {
  readonly seed: number;
  /** Middle lines, joined into as few as possible. */
  readonly rivers: readonly (readonly Point[])[];
  readonly roads: readonly (readonly Point[])[];
  readonly bridges: readonly Bridge[];
}

export interface Bridge {
  readonly at: Point;
  /** The way the road goes over it, in radians. */
  readonly angle: number;
}

/** Half the width of a river, in map units. */
export const RIVER = 10.5;
/** How far the ground goes on beyond the last hexes, and how wide the wood around it is. */
export const RIM = 9;
export const FRAME = 12;

const grow = ({ x, y, width, height }: Rect, by: number): Rect => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by });
/** The ground that is painted. */
export const groundArea = (grid: GridSize): Rect => grow(mapBounds(grid), RIM);
/** The ground with the tray it lies in. */
export const trayArea = (grid: GridSize): Rect => grow(mapBounds(grid), RIM + FRAME);
/** What the camera keeps on the screen. The outer edge of the tray may go into its margin. */
export const cameraArea = (grid: GridSize): Rect => grow(mapBounds(grid), 5);

/** Moves points a little, so that nothing runs in a straight line. The same point always goes to the same place. */
function wander({ x, y }: Point, seed: number, by: number): Point {
  const [u, v] = [x / 34, y / 34];
  return { x: x + (valueNoise(u, v, seed) - 0.5) * 2 * by, y: y + (valueNoise(u, v, seed + 5) - 0.5) * 2 * by };
}

/** The sides through which water leaves a hex. A city between two rivers has water below its bridge. */
export function waterSides(state: Ground, hex: Hex): number[] {
  const at = (other: Hex) => terrainAt(state as BattleState, other);
  const here = at(hex);
  if (here !== 'river' && here !== 'city') return [];
  const around = neighbors(hex).map(at);
  const where = (test: (id: string | undefined) => boolean) => DIRECTIONS.flatMap((_, i) => (test(around[i]) ? [i] : []));
  const sides = where((id) => id === 'river');
  if (here === 'city') {
    // Water on one side only runs past it.
    return sides.filter((i) => !sides.includes((i + 1) % 6)).length < 2 ? [] : sides;
  }
  // Flow on under a neighboring city or into the sea, and off the edge of the map.
  if (sides.length < 2) sides.push(...where((id) => id === 'city' || id === 'sea'));
  const only = sides.length === 1 ? sides[0]! : -1;
  const exit = [3, 2, 4].map((turn) => (only + turn) % 6).find((i) => around[i] === undefined);
  if (only >= 0 && exit !== undefined) sides.push(exit);
  return sides;
}

function edgePoint(center: Point, side: number, share = 0.5): Point {
  const to = hexToPoint(DIRECTIONS[side]!, HEX_SIZE);
  return { x: center.x + to.x * share, y: center.y + to.y * share };
}

const near = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

/** Joins lines that end where another one starts. */
function chain(lines: Point[][]): Point[][] {
  const left = [...lines];
  const done: Point[][] = [];
  while (left.length > 0) {
    let line = left.pop()!;
    for (let found = true; found;) {
      found = false;
      for (const [i, other] of left.entries()) {
        const [head, tail, start, end] = [line[0]!, line.at(-1)!, other[0]!, other.at(-1)!];
        const joined = near(tail, start) ? [...line, ...other.slice(1)]
          : near(tail, end) ? [...line, ...other.toReversed().slice(1)]
            : near(head, end) ? [...other, ...line.slice(1)]
              : near(head, start) ? [...other.toReversed(), ...line.slice(1)] : null;
        if (!joined) continue;
        line = joined;
        left.splice(i, 1);
        found = true;
        break;
      }
    }
    done.push(line);
  }
  return done;
}

function riversOf(state: Ground, seed: number): Point[][] {
  const curves: Point[][] = [];
  for (const hex of allHexes(state.map)) {
    const sides = waterSides(state, hex);
    const center = hexToPoint(hex, HEX_SIZE);
    const sea = sides.map((i) => terrainAt(state as BattleState, neighbors(hex)[i]!));
    if (sides.length === 0) continue;
    const pairs = sides.length === 1 ? [[0, 0]] : sides.length === 2 ? [[0, 1]] : sides.map((_, i) => [i, (i + 1) % sides.length]);
    for (const [a, b] of pairs as [number, number][]) {
      // Out of the map or into the sea it goes on a little, so that the end does not show.
      const reach = (i: number) => (sea[i] === undefined || sea[i] === 'sea' ? 1.3 : 0.5);
      const from = edgePoint(center, sides[a]!, reach(a));
      const to = a === b ? center : edgePoint(center, sides[b]!, reach(b));
      curves.push(Array.from({ length: 9 }, (_, i) => {
        const p = i / 8;
        const [u, v, w] = [(1 - p) ** 2, 2 * p * (1 - p), p ** 2];
        return { x: u * from.x + v * center.x + w * to.x, y: u * from.y + v * center.y + w * to.y };
      }));
    }
  }
  return chain(curves).map((line) => line.map((point) => wander(point, seed, 5)));
}

/** What a road costs to build over a hex. */
const COST: Readonly<Record<string, number>> = { plains: 1, city: 0.7, forest: 2.4, hills: 2.2 };

/** The cheapest way from one hex to any that `there` accepts. */
export function wayBetween(state: Ground, from: Hex, there: (hex: Hex) => boolean, seed: number): Hex[] | null {
  const best = new Map([[hexKey(from), { hex: from, cost: 0, back: null as string | null }]]);
  const open = new Set([hexKey(from)]);
  while (open.size > 0) {
    let key = '';
    for (const other of open) if (key === '' || best.get(other)!.cost < best.get(key)!.cost) key = other;
    open.delete(key);
    const { hex, cost } = best.get(key)!;
    if (there(hex)) {
      const way: Hex[] = [];
      for (let at: string | null = key; at !== null; at = best.get(at)!.back) way.push(best.get(at)!.hex);
      return way.reverse();
    }
    for (const next of neighbors(hex)) {
      const step = COST[terrainAt(state as BattleState, next) ?? ''];
      if (step === undefined) continue;
      const total = cost + step * (0.85 + 0.5 * hash(next.q, next.r, seed));
      if (total >= (best.get(hexKey(next))?.cost ?? Infinity)) continue;
      best.set(hexKey(next), { hex: next, cost: total, back: key });
      open.add(hexKey(next));
    }
  }
  return null;
}

/** Roads join the towns and flags, and lead off the map to where each side came from. */
function roadsOf(state: Ground, seed: number): Hex[][] {
  const towns = allHexes(state.map).filter((hex) => terrainAt(state as BattleState, hex) === 'city');
  const places = new Map([...state.objectives.map(({ hex }) => hex), ...towns]
    .filter((hex) => COST[terrainAt(state as BattleState, hex) ?? ''] !== undefined)
    .map((hex) => [hexKey(hex), hex]));
  const net = new Set<string>();
  const roads: Hex[][] = [];
  const build = (way: Hex[] | null): void => {
    if (!way) return;
    way.forEach((hex) => net.add(hexKey(hex)));
    if (way.length > 1) roads.push(way);
  };
  const open = [...places.values()].toSorted((a, b) => toOffset(a).col - toOffset(b).col);
  const { cols } = state.map;
  for (const hex of open) {
    if (net.has(hexKey(hex))) continue;
    if (net.size === 0) net.add(hexKey(hex));
    // To the road that is already there, or without a way to it, off the map
    else build(wayBetween(state, hex, (other) => net.has(hexKey(other)), seed) ?? wayBetween(state, hex, (other) => [0, cols - 1].includes(toOffset(other).col), seed));
  }
  if (open.length > 0) {
    build(wayBetween(state, open[0]!, (hex) => toOffset(hex).col === 0, seed));
    build(wayBetween(state, open.at(-1)!, (hex) => toOffset(hex).col === cols - 1, seed));
  }
  return roads;
}

/** A soft line through all points. */
export function smoothLine(points: readonly Point[], steps = 6): Point[] {
  const line: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[Math.max(i - 1, 0)]!, points[i]!, points[i + 1]!, points[Math.min(i + 2, points.length - 1)]!];
    const axis = (k: 'x' | 'y', t: number): number =>
      0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    for (let s = 0; s < steps; s++) line.push({ x: axis('x', s / steps), y: axis('y', s / steps) });
  }
  line.push(points.at(-1)!);
  return line;
}

function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y];
  const cross = ux * vy - uy * vx;
  if (Math.abs(cross) < 1e-6) return null;
  const s = ((c.x - a.x) * vy - (c.y - a.y) * vx) / cross;
  const t = ((c.x - a.x) * uy - (c.y - a.y) * ux) / cross;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? { x: a.x + ux * s, y: a.y + uy * s } : null;
}

export function layoutOf(state: Ground): Layout {
  const seed = seedOf(state.map.terrain.join());
  const rivers = riversOf(state, seed);
  const roads = roadsOf(state, seed).map((way) => {
    const points = way.map((hex) => hexToPoint(hex, HEX_SIZE));
    // A road that ends in the last hexes goes on to the edge.
    const last = way.at(-1)!;
    const side = [0, 3].find((i) => !inGrid(state.map, neighbors(last)[i]!));
    if (side !== undefined && way.length > 1 && hexDistance(way[0]!, last) > 0) points.push(edgePoint(points.at(-1)!, side, 1.1));
    return smoothLine(points).map((point) => wander(point, seed + 9, 5));
  });
  const bridges: Bridge[] = [];
  for (const road of roads) {
    for (let i = 0; i < road.length - 1; i++) {
      for (const river of rivers) {
        for (let j = 0; j < river.length - 1; j++) {
          const at = crossing(road[i]!, road[i + 1]!, river[j]!, river[j + 1]!);
          if (at && !bridges.some((bridge) => Math.hypot(bridge.at.x - at.x, bridge.at.y - at.y) < 2 * RIVER)) {
            bridges.push({ at, angle: Math.atan2(road[i + 1]!.y - road[i]!.y, road[i + 1]!.x - road[i]!.x) });
          }
        }
      }
    }
  }
  return { seed, rivers, roads, bridges };
}
