import type { Point } from '../../core/hex';
import { hash } from './random';

/* Small buildings with real corners: each is a box with a roof, turned any way, seen from above at a slant. */

type Tint = readonly [number, number, number];

export interface House {
  readonly at: Point;
  /** The way its ridge runs, in radians. */
  readonly angle: number;
  readonly long: number;
  readonly deep: number;
  readonly high: number;
  readonly roof: number;
  readonly walls: Tint;
  readonly tiles: Tint;
  readonly kind: 'house' | 'church' | 'works';
}

/** How much of a step away from the viewer, and of a step up, shows on the screen. */
const AWAY = 0.62;
const UP = 0.84;
const WALLS: readonly Tint[] = [[233, 222, 195], [222, 199, 154], [220, 216, 205], [188, 128, 99], [236, 226, 206]];
const TILES: readonly Tint[] = [[184, 92, 62], [160, 76, 56], [138, 92, 66], [112, 118, 124], [196, 108, 70]];

const css = ([r, g, b]: Tint, light: number): string => `rgb(${Math.min(r * light, 255) | 0}, ${Math.min(g * light, 255) | 0}, ${Math.min(b * light, 255) | 0})`;

export function houseOf(at: Point, angle: number, n: number, size = 1): House {
  const roll = (k: number) => hash(n, k, 40);
  return {
    at, angle, kind: 'house',
    long: (7.6 + 4.6 * roll(1)) * size,
    deep: (5.2 + 1.8 * roll(2)) * size,
    high: (3.4 + 2.6 * roll(3)) * size,
    roof: (2.6 + 1.2 * roll(4)) * size,
    walls: WALLS[Math.floor(roll(5) * WALLS.length)]!,
    tiles: TILES[Math.floor(roll(6) * TILES.length)]!,
  };
}

export const churchOf = (at: Point, angle: number): House =>
  ({ at, angle, kind: 'church', long: 12, deep: 6.6, high: 6, roof: 4.4, walls: [236, 228, 208], tiles: [112, 116, 124] });

export const worksOf = (at: Point, angle: number): House =>
  ({ at, angle, kind: 'works', long: 15, deep: 8.4, high: 5.4, roof: 1.6, walls: [170, 112, 88], tiles: [118, 118, 114] });

/** The same house with snow on its roof */
export const inSnow = (house: House): House =>
  ({ ...house, tiles: house.tiles.map((value, i) => value + ([226, 232, 240][i]! - value) * 0.8) as unknown as Tint });

type Spot = readonly [x: number, y: number, z: number];

function shape(ctx: CanvasRenderingContext2D, at: Point, color: string, ...spots: readonly Spot[]): void {
  ctx.beginPath();
  for (const [x, y, z] of spots) ctx.lineTo(at.x + x, at.y + y * AWAY - z * UP);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();
}

/** A shadow in the shape of the house, to the lower right. */
export function drawHouseShade(ctx: CanvasRenderingContext2D, { at, angle, long, deep, high, roof, kind }: House): void {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const throwBy = (high + roof * 0.7) * 0.9 * (kind === 'church' ? 1.25 : 1);
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => ({
    x: at.x + (a! * long * cos - b! * deep * sin) / 2, y: at.y + ((a! * long * sin + b! * deep * cos) / 2) * AWAY,
  }));
  ctx.beginPath();
  // Its footprint, dragged along the shadow
  for (let step = 0; step <= 3; step++) {
    const [dx, dy] = [(throwBy * step) / 3, (throwBy * 0.42 * step) / 3];
    corners.forEach((corner, i) => (i ? ctx.lineTo(corner.x + dx, corner.y + dy) : ctx.moveTo(corner.x + dx, corner.y + dy)));
    ctx.closePath();
  }
  ctx.fill('nonzero');
}

export function drawHouse(ctx: CanvasRenderingContext2D, house: House, n: number): void {
  const { at, angle, long, deep, high, roof, walls, tiles, kind } = house;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const spot = (a: number, b: number, z: number): Spot => [a * cos - b * sin, a * sin + b * cos, z];
  /** How bright a side is that looks along a direction on the ground. */
  const lit = (nx: number, ny: number): number => 0.8 + 0.27 * (-nx * 0.86 - ny * 0.3);
  ctx.strokeStyle = 'rgba(38, 28, 20, 0.6)';
  ctx.lineWidth = 0.4;

  const box = (a: number, b: number, half: number, deepHalf: number, top: number): void => {
    for (const [na, nb] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const [nx, ny] = [na * cos - nb * sin, na * sin + nb * cos];
      if (ny <= 0.02) continue;
      const [u, v] = na ? [na * half, deepHalf] : [half, nb * deepHalf];
      const ends = na ? [spot(a + u, b - v, 0), spot(a + u, b + v, 0), spot(a + u, b + v, top), spot(a + u, b - v, top)] : [spot(a - u, b + v, 0), spot(a + u, b + v, 0), spot(a + u, b + v, top), spot(a - u, b + v, top)];
      shape(ctx, at, css(walls, lit(nx, ny)), ...ends);
      // Windows on the long sides
      if (na) continue;
      ctx.fillStyle = 'rgba(44, 38, 34, 0.72)';
      const count = Math.floor((2 * half) / 2.5);
      for (let level = 0; level < (top > 4.6 ? 2 : 1); level++) {
        for (let i = 0; i < count; i++) {
          const [x, y, z] = spot(a - half + ((i + 0.5) * 2 * half) / count, b + v, level ? top - 1.4 : top * (top > 4.6 ? 0.3 : 0.46));
          ctx.fillRect(at.x + x - 0.42, at.y + y * AWAY - z * UP - 0.6, 0.84, 1.1);
        }
      }
    }
  };
  const pitched = (a: number, half: number, deepHalf: number, top: number, up: number): void => {
    const over = 0.6;
    const slope = (side: 1 | -1): void => {
      const [nx, ny] = [-side * sin, side * cos];
      const eave = top - 0.5;
      const corners = [
        spot(a - half - over, side * (deepHalf + over), eave), spot(a + half + over, side * (deepHalf + over), eave),
        spot(a + half + over, 0, top + up), spot(a - half - over, 0, top + up),
      ] as const;
      shape(ctx, at, css(tiles, 0.93 + 0.3 * (-nx * 0.7 - ny * 0.55)), ...corners);
      // Rows of tiles
      ctx.beginPath();
      for (const p of [0.36, 0.68]) {
        const [from, to] = [[corners[0], corners[3]], [corners[1], corners[2]]].map(([low, peak]) => low!.map((value, i) => value + (peak![i]! - value) * p) as unknown as Spot);
        ctx.moveTo(at.x + from![0], at.y + from![1] * AWAY - from![2] * UP);
        ctx.lineTo(at.x + to![0], at.y + to![1] * AWAY - to![2] * UP);
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 16, 10, 0.2)';
      ctx.stroke();
      ctx.restore();
    };
    const front = cos >= 0 ? 1 : -1;
    slope(front === 1 ? -1 : 1);
    box(a, 0, half, deepHalf, top);
    for (const end of [1, -1] as const) {
      const [nx, ny] = [end * cos, end * sin];
      if (ny > 0.02) shape(ctx, at, css(walls, lit(nx, ny)), spot(a + end * half, -deepHalf, top), spot(a + end * half, deepHalf, top), spot(a + end * half, 0, top + up));
    }
    slope(front);
  };

  if (kind === 'church') {
    const tower = (): void => {
      const [w, tall] = [2.5, 13];
      box(-long / 2 - 1, 0, w, w, tall);
      const peak = spot(-long / 2 - 1, 0, tall + 9);
      const ring = [spot(-long / 2 - 1 - w - 0.4, -w - 0.4, tall), spot(-long / 2 - 1 + w + 0.4, -w - 0.4, tall), spot(-long / 2 - 1 + w + 0.4, w + 0.4, tall), spot(-long / 2 - 1 - w - 0.4, w + 0.4, tall)];
      const mids = ring.map((corner, i) => ({ corner, next: ring[(i + 1) % 4]!, y: corner[1] + ring[(i + 1) % 4]![1], x: corner[0] + ring[(i + 1) % 4]![0] })).toSorted((p, q) => p.y - q.y);
      for (const { corner, next, x } of mids) shape(ctx, at, css([92, 100, 108], x < 2 * peak[0] ? 1.2 : 0.78), corner, next, peak);
    };
    // Whichever is further away first
    if (sin >= 0) tower();
    pitched(0, long / 2, deep / 2, high, roof);
    if (sin < 0) tower();
    return;
  }
  pitched(0, long / 2, deep / 2, high, roof);
  if (kind === 'works') {
    const [x, y] = spot(long / 2 + 1.6, 0, 0);
    const [left, foot, top] = [at.x + x, at.y + y * AWAY, at.y + y * AWAY - 15];
    ctx.beginPath();
    ctx.moveTo(left - 1.3, foot);
    ctx.lineTo(left - 0.9, top);
    ctx.lineTo(left + 0.9, top);
    ctx.lineTo(left + 1.3, foot);
    ctx.closePath();
    ctx.fillStyle = '#a4654d';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(40, 20, 14, 0.35)';
    ctx.fillRect(left + 0.1, top, 0.8, 15);
    ctx.fillStyle = '#d8cbb0';
    ctx.fillRect(left - 1.1, top - 0.4, 2.2, 1.2);
    return;
  }
  if (hash(n, 9, 41) > 0.4) {
    const [x, y, z] = spot(long * 0.24, 0, high + roof - 0.2);
    ctx.fillStyle = '#8b5a47';
    ctx.fillRect(at.x + x - 0.6, at.y + y * AWAY - z * UP - 1.6, 1.2, 2);
  }
}
