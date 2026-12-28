/**
 * Building blocks for the low-poly models. A model looks along +x, its right-hand side is +y, and +z is up.
 * One unit is a meter. Every block is a list of flat faces with a normal that points outward.
 */
import type { Mark } from './signs';

export type Vec = readonly [x: number, y: number, z: number];
export type Flat = readonly [number, number];
/** Red, green and blue from 0 to 255. */
export type Rgb = readonly [number, number, number];

export interface Paint {
  readonly color: Rgb;
  /** Patches of a second color over the first. */
  readonly patches?: Rgb;
  /** Shines by itself: fire and tracers. */
  readonly glow?: boolean;
}

export interface Face {
  readonly points: readonly Vec[];
  readonly normal: Vec;
  readonly paint: Paint;
  /** A sign over the paint. */
  readonly mark?: Mark;
}

export type Mesh = readonly Face[];

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function unit(a: Vec): Vec {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}

/** The normal of a flat polygon, on the side that `out` is on. Null when it has no surface. */
function face(points: readonly Vec[], out: Vec, paint: Paint): Face[] {
  let sum: Vec = [0, 0, 0];
  for (let i = 1; i < points.length - 1; i++) {
    const part = cross(minus(points[i]!, points[0]!), minus(points[i + 1]!, points[0]!));
    sum = [sum[0] + part[0], sum[1] + part[1], sum[2] + part[2]];
  }
  if (Math.hypot(...sum) < 1e-7) return [];
  const normal = unit(sum);
  return [{ points, paint, normal: dot(normal, out) < 0 ? [-normal[0], -normal[1], -normal[2]] : normal }];
}

const middle = (points: readonly Vec[]): Vec => {
  const sum = points.reduce<Vec>((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
  return [sum[0] / points.length, sum[1] / points.length, sum[2] / points.length];
};

/** Joins two outlines with the same number of corners. The solid between them has to be convex, or close to it. */
export function loft(from: readonly Vec[], to: readonly Vec[], paint: Paint, ends: 'both' | 'none' = 'both'): Mesh {
  const center = middle([...from, ...to]);
  const sides = from.flatMap((point, i) => {
    const next = (i + 1) % from.length;
    // Two triangles, because the four corners need not lie in one plane.
    const [a, b, c, d] = [point, from[next]!, to[next]!, to[i]!];
    const out = minus(middle([a, b, c, d]), center);
    return [...face([a, b, c], out, paint), ...face([a, c, d], out, paint)];
  });
  if (ends === 'none') return sides;
  return [...sides, ...face(from, minus(middle(from), center), paint), ...face(to, minus(middle(to), center), paint)];
}

/** Seen from above: an outline at one height, and the same or another one higher up. */
export function slab(bottom: readonly Flat[], low: number, high: number, paint: Paint, top: readonly Flat[] = bottom): Mesh {
  return loft(bottom.map(([x, y]) => [x, y, low]), top.map(([x, y]) => [x, y, high]), paint);
}

/** Seen from the side: an outline of [forward, up] that is so many meters wide around y. */
export function profile(outline: readonly Flat[], y: number, width: number, paint: Paint, narrow = 1): Mesh {
  const [near, far] = [y - width / 2, y + width / 2];
  const center = outline.reduce((sum, [, z]) => sum + z, 0) / outline.length;
  const at = (side: number): Vec[] => outline.map(([x, z]) => [x, z > center ? y + (side - y) * narrow : side, z]);
  return loft(at(near), at(far), paint);
}

/** A block that stands on z, centered on x and y. `top` makes its roof smaller, `shift` moves the roof forward. */
export function box(
  [x, y, z]: Vec, [length, width, height]: Vec, paint: Paint, { top = [1, 1], shift = 0 }: { top?: Flat; shift?: number } = {},
): Mesh {
  const ring = (l: number, w: number, move: number): Flat[] =>
    [[x - l / 2 + move, y - w / 2], [x + l / 2 + move, y - w / 2], [x + l / 2 + move, y + w / 2], [x - l / 2 + move, y + w / 2]];
  return slab(ring(length, width, 0), z, z + height, paint, ring(length * top[0], width * top[1], shift));
}

/** A round bar between two points. */
export function tube(from: Vec, to: Vec, radius: number, paint: Paint, end = radius, corners = 8): Mesh {
  const axis = unit(minus(to, from));
  const side = unit(cross(axis, Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  const up = cross(side, axis);
  const ring = (at: Vec, r: number): Vec[] => Array.from({ length: corners }, (_, i) => {
    const angle = ((i + 0.5) / corners) * Math.PI * 2;
    const [a, b] = [Math.cos(angle) * r, Math.sin(angle) * r];
    return [at[0] + side[0] * a + up[0] * b, at[1] + side[1] * a + up[1] * b, at[2] + side[2] * a + up[2] * b];
  });
  return loft(ring(from, radius), ring(to, end), paint);
}

/** A wheel that rolls forward, with a hub in another color. */
export function wheel(x: number, y: number, z: number, radius: number, width: number, paint: Paint, hub?: Paint, corners = 10): Mesh {
  const out = Math.sign(y) || 1;
  return [
    ...tube([x, y - width / 2, z], [x, y + width / 2, z], radius, paint, radius, corners),
    ...(hub ? tube([x, y, z], [x, y + out * (width / 2 + 0.03), z], radius * 0.62, hub, radius * 0.55, corners) : []),
  ];
}

/** A ball, or an egg with three different radii. `from` cuts off what is below that share of its height. */
export function ball([x, y, z]: Vec, [rx, ry, rz]: Vec, paint: Paint, { from = -1, corners = 8, rings = 4 } = {}): Mesh {
  const start = Math.asin(from);
  const ring = (n: number): Vec[] => {
    const lift = start + ((Math.PI / 2 - start) * n) / rings;
    const r = Math.max(Math.cos(lift), 0.02);
    return Array.from({ length: corners }, (_, i) => {
      const angle = ((i + 0.5) / corners) * Math.PI * 2;
      return [x + Math.cos(angle) * r * rx, y + Math.sin(angle) * r * ry, z + Math.sin(lift) * rz];
    });
  };
  const faces: Face[] = [];
  for (let n = 0; n < rings; n++) {
    const [low, high] = [ring(n), ring(n + 1)];
    for (let i = 0; i < corners; i++) {
      const next = (i + 1) % corners;
      const points = [low[i]!, low[next]!, high[next]!, high[i]!];
      faces.push(...face(points, minus(middle(points), [x, y, z]), paint));
    }
  }
  if (from > -1) faces.push(...face(ring(0), [0, 0, -1], paint));
  return faces;
}

export interface Move {
  readonly to?: Vec;
  /** Degrees around the vertical, clockwise as seen from above. */
  readonly turn?: number;
  /** Degrees that the front goes up. */
  readonly pitch?: number;
  /** Degrees that the right side goes down. */
  readonly roll?: number;
  readonly scale?: number;
}

/** Turns a model around its own origin, then moves it. */
export function place(mesh: Mesh, { to = [0, 0, 0], turn = 0, pitch = 0, roll = 0, scale = 1 }: Move): Mesh {
  const [t, p, r] = [turn, pitch, roll].map((degrees) => (degrees * Math.PI) / 180) as [number, number, number];
  const spin = ([x, y, z]: Vec): Vec => {
    const [y1, z1] = [y * Math.cos(r) + z * Math.sin(r), z * Math.cos(r) - y * Math.sin(r)];
    const [x2, z2] = [x * Math.cos(p) - z1 * Math.sin(p), z1 * Math.cos(p) + x * Math.sin(p)];
    return [x2 * Math.cos(t) - y1 * Math.sin(t), x2 * Math.sin(t) + y1 * Math.cos(t), z2];
  };
  return mesh.map(({ points, normal, ...rest }) => ({
    ...rest,
    normal: spin(normal),
    points: points.map((point) => {
      const [x, y, z] = spin(point);
      return [x * scale + to[0], y * scale + to[1], z * scale + to[2]] as Vec;
    }),
  }));
}

/** The same thing on both sides. */
export const both = (build: (side: 1 | -1) => Mesh): Mesh => [...build(-1), ...build(1)];

export function rgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

/** Lighter with a positive number, darker with a negative one, from -1 to 1. */
export function shade(color: Rgb, by: number): Rgb {
  const goal = by > 0 ? 255 : 0;
  return color.map((part) => Math.round(part + (goal - part) * Math.abs(by))) as unknown as Rgb;
}

/** A round body along x, such as a fuselage: at each [forward, up] its half width and half height. */
export function body(sections: readonly (readonly [x: number, z: number, wide: number, high: number])[], paint: Paint, corners = 10): Mesh {
  const ring = ([x, z, wide, high]: readonly [number, number, number, number]): Vec[] => Array.from({ length: corners }, (_, i) => {
    const angle = ((i + 0.5) / corners) * Math.PI * 2;
    return [x, Math.cos(angle) * wide, z + Math.sin(angle) * high];
  });
  return sections.slice(1).flatMap((section, i) => loft(ring(sections[i]!), ring(section), paint));
}

/** Both halves of a wing, from the middle out: at each distance its front and back edge and its height. */
export function wings(stations: readonly (readonly [y: number, front: number, back: number, z: number])[], thick: number, paint: Paint): Mesh {
  return both((side) => stations.slice(1).flatMap((station, i) => {
    const ring = ([y, front, back, z]: readonly [number, number, number, number], t: number): Vec[] => [
      [front, side * y, z], [front + (back - front) * 0.3, side * y, z + t / 2], [back, side * y, z], [front + (back - front) * 0.3, side * y, z - t / 2],
    ];
    const taper = (n: number) => thick * (1 - (0.6 * n) / (stations.length - 1));
    return loft(ring(stations[i]!, taper(i)), ring(station, taper(i + 1)), paint);
  }));
}
