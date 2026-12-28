import type { SignLayer } from '../../../data/look';
import { dot, unit, type Face, type Flat, type Mesh, type Rgb, type Vec } from './mesh';
import { colorOf, layersFor } from './signs';

/*
 * Turns a model into a picture: a small renderer without WebGL, so it works in every browser and in tests.
 * It draws each face into a depth buffer, lights it, throws a shadow, inks the outline, and shrinks the result.
 */

/** How far the camera looks down on the map, in degrees. */
export const CAMERA = 32;
const [SIN, COS] = [Math.sin((CAMERA * Math.PI) / 180), Math.cos((CAMERA * Math.PI) / 180)];
/** Where the sun is: high on the left, a little behind. The trees and hills on the map have it there too. */
const SUN = unit([-0.46, -0.1, 0.88]);
const VIEW: Vec = [0, COS, SIN];
const INK: Rgb = [24, 26, 20];

export interface Picture {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and alpha, as canvas wants them. */
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  /** Where the middle of the model touches the ground. */
  readonly x: number;
  readonly y: number;
}

export interface BakeOptions {
  /** The way the model looks, in degrees on the screen: 0 is right, 90 is down. */
  readonly heading: number;
  /** Pixels for each meter. */
  readonly scale: number;
  /** How many points each pixel is mixed from, in each direction. */
  readonly fine?: number;
  readonly shadow?: boolean;
  /** Width of the outline in pixels. */
  readonly ink?: number;
  /** Makes all colors lighter, above 1. */
  readonly light?: number;
}

interface Buffer {
  readonly width: number;
  readonly height: number;
  readonly depth: Float32Array;
  /** Number of the face in front, from 1, or 0. */
  readonly index: Uint16Array;
}

/** Fills faces given as [across, down, toward the viewer] for each corner. */
function raster(faces: readonly (readonly Vec[])[], width: number, height: number): Buffer {
  const depth = new Float32Array(width * height).fill(-Infinity);
  const index = new Uint16Array(width * height);
  const cuts: number[] = [];
  faces.forEach((points, n) => {
    const [a] = points as [Vec];
    // The depth changes evenly over a flat face.
    let area = 0;
    let [dx, dy] = [0, 0];
    for (let i = 1; i < points.length - 1; i++) {
      const [b, c] = [points[i]!, points[i + 1]!];
      const size = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(size) <= Math.abs(area)) continue;
      area = size;
      dx = ((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / size;
      dy = ((c[2] - a[2]) * (b[0] - a[0]) - (b[2] - a[2]) * (c[0] - a[0])) / size;
    }
    if (Math.abs(area) < 1e-6) return;
    let [top, bottom] = [Infinity, -Infinity];
    for (const point of points) {
      top = Math.min(top, point[1]);
      bottom = Math.max(bottom, point[1]);
    }
    for (let row = Math.max(Math.ceil(top - 0.5), 0); row <= Math.min(bottom - 0.5, height - 1); row++) {
      const y = row + 0.5;
      cuts.length = 0;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [p, q] = [points[i]!, points[j]!];
        if (p[1] <= y !== q[1] <= y) cuts.push(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
      }
      cuts.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const last = Math.min(cuts[i + 1]! - 0.5, width - 1);
        for (let col = Math.max(Math.ceil(cuts[i]! - 0.5), 0); col <= last; col++) {
          const at = row * width + col;
          const z = a[2] + (col + 0.5 - a[0]) * dx + (y - a[1]) * dy;
          if (z > depth[at]!) {
            depth[at] = z;
            index[at] = n + 1;
          }
        }
      }
    }
  });
  return { width, height, depth, index };
}

/** Two directions across the light, to look at the model from the sun. */
const SUN_SIDE = unit([-SUN[1], SUN[0], 0]);
const SUN_DOWN: Vec = unit([
  SUN[1] * SUN_SIDE[2] - SUN[2] * SUN_SIDE[1], SUN[2] * SUN_SIDE[0] - SUN[0] * SUN_SIDE[2], SUN[0] * SUN_SIDE[1] - SUN[1] * SUN_SIDE[0],
]);

/** Soft blobs, always the same ones for a place on the model. */
function blobs(x: number, y: number, z: number): number {
  return Math.sin(x * 2.1 + Math.sin(y * 1.7 + z) * 1.3) + Math.sin(y * 2.6 + z * 1.9 + Math.sin(x * 1.3) * 1.6);
}

/** How far a model has to be turned so that it points a way on the screen, in radians. */
const turnFor = (heading: number): number => Math.atan2(Math.sin((heading * Math.PI) / 180) / SIN, Math.cos((heading * Math.PI) / 180));

/** Where a point of a model is on the screen, in meters from where it stands. */
export function onScreen([x, y, z]: Vec, heading: number): readonly [number, number] {
  const angle = turnFor(heading);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return [x * cos - y * sin, (x * sin + y * cos) * SIN - z * COS];
}

export function bake(model: Mesh, { heading, scale, fine = 3, shadow = true, ink = 1, light: gain = 1 }: BakeOptions): Picture {
  // The map does not get shorter toward the top as the models do. So that a tank points the way it goes on
  // the screen, it has to turn a little further.
  const angle = turnFor(heading);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const turn = ([x, y, z]: Vec): Vec => [x * cos - y * sin, x * sin + y * cos, z];
  const faces: Face[] = model.map((face) => ({ ...face, normal: turn(face.normal), points: face.points.map(turn) }));

  // The view from the sun
  const near = faces.flatMap(({ points }) => points.map((p): Flat3 => [dot(p, SUN_SIDE), dot(p, SUN_DOWN), dot(p, SUN)]));
  const sunBox = boxOf(near);
  const grain = Math.min(scale * 1.5, 220 / Math.max(sunBox.width, sunBox.height));
  const lit = raster(
    faces.map(({ points }) => points.map((p) => [
      (dot(p, SUN_SIDE) - sunBox.x) * grain + 1, (dot(p, SUN_DOWN) - sunBox.y) * grain + 1, dot(p, SUN),
    ])),
    Math.ceil(sunBox.width * grain) + 2, Math.ceil(sunBox.height * grain) + 2,
  );
  const inShade = (x: number, y: number, z: number, slack: number): boolean => {
    const col = Math.floor((x * SUN_SIDE[0] + y * SUN_SIDE[1] + z * SUN_SIDE[2] - sunBox.x) * grain + 1);
    const row = Math.floor((x * SUN_DOWN[0] + y * SUN_DOWN[1] + z * SUN_DOWN[2] - sunBox.y) * grain + 1);
    if (col < 0 || row < 0 || col >= lit.width || row >= lit.height) return false;
    return lit.depth[row * lit.width + col]! > x * SUN[0] + y * SUN[1] + z * SUN[2] + slack;
  };

  // The view from the camera, with room for the outline and the shadow
  const seen = faces.flatMap(({ points }) => points.flatMap(([x, y, z]): Flat3[] => {
    const own: Flat3 = [x, y * SIN - z * COS, 0];
    return shadow ? [own, [x - (SUN[0] / SUN[2]) * z, (y - (SUN[1] / SUN[2]) * z) * SIN, 0]] : [own];
  }));
  const frame = boxOf(seen);
  const rim = Math.ceil(ink) + 1;
  const width = Math.ceil(frame.width * scale) + 2 * rim;
  const height = Math.ceil(frame.height * scale) + 2 * rim;
  const zoom = scale * fine;
  const [left, top] = [frame.x - rim / scale, frame.y - rim / scale];
  const flat = faces.map(({ points }) => points.map(([x, y, z]): Vec => [(x - left) * zoom, (y * SIN - z * COS - top) * zoom, y * COS + z * SIN]));
  const front = raster(flat, width * fine, height * fine);
  const signs = signsOn(faces, flat, fine);

  const light = faces.map(({ normal }) => ({
    // Some light from the sky and from the ground, so that no side is black
    plain: 0.6 + 0.14 * normal[2] + 0.12 * Math.max(dot(normal, VIEW), 0),
    sun: 0.52 * Math.max(dot(normal, SUN), 0),
  }));
  const wide = width * fine;
  const color = new Float32Array(wide * height * fine * 3);
  for (let at = 0, row = 0; row < height * fine; row++) {
    const down = (row + 0.5) / zoom + top;
    for (let col = 0; col < wide; col++, at++) {
      const n = front.index[at]!;
      if (n === 0) continue;
      const { paint: { color: base, patches, glow }, normal } = faces[n - 1]!;
      const depth = front.depth[at]!;
      const x = (col + 0.5) / zoom + left;
      const [y, z] = [down * SIN + depth * COS, depth * SIN - down * COS];
      let bright = 1;
      if (!glow) {
        const { plain, sun } = light[n - 1]!;
        bright = gain * plain + (sun > 0 && !inShade(x, y, z, 0.09) ? sun : 0);
        // Dirt and dark near the ground
        bright *= 0.86 + 0.14 * Math.min(Math.max(z, 0) / 0.9, 1);
        bright *= line(front, at, col, row, normal, faces);
      }
      const paint = patches && blobs(x * cos + y * sin, y * cos - x * sin, z) > 0.35 ? patches : base;
      const own = signs[n - 1]?.(col, row, paint) ?? paint;
      color[at * 3] = own[0] * bright;
      color[at * 3 + 1] = own[1] * bright;
      color[at * 3 + 2] = own[2] * bright;
    }
  }

  const inked = outline(front, ink * fine);
  const data = new Uint8ClampedArray(width * height * 4);
  const parts = fine * fine;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      let [r, g, b, solid, edge] = [0, 0, 0, 0, 0];
      for (let i = 0; i < fine; i++) {
        for (let j = 0, at = (row * fine + i) * wide + col * fine; j < fine; j++, at++) {
          if (front.index[at]! > 0) {
            solid++;
            r += Math.min(color[at * 3]!, 255);
            g += Math.min(color[at * 3 + 1]!, 255);
            b += Math.min(color[at * 3 + 2]!, 255);
          } else if (inked[at]) edge++;
        }
      }
      const out = (row * width + col) * 4;
      let shaded = 0;
      if (shadow && solid + edge < parts) {
        // How much of the ground here the model keeps the sun from
        for (const [dx, dy] of [[0.2, 0.2], [0.8, 0.3], [0.3, 0.8], [0.7, 0.7]] as const) {
          if (inShade((col + dx) / scale + left, ((row + dy) / scale + top) / SIN, 0, 0.01)) shaded += 0.25;
        }
        shaded *= 0.4 * (1 - (solid + edge) / parts);
      }
      const alpha = (solid + edge * 0.9) / parts + shaded;
      if (alpha === 0) continue;
      const mix = (part: number, dark: number) => (part + dark * edge * 0.9 + dark * shaded * parts) / parts / alpha;
      data[out] = mix(r, INK[0]);
      data[out + 1] = mix(g, INK[1]);
      data[out + 2] = mix(b, INK[2]);
      data[out + 3] = alpha * 255;
    }
  }
  return { width, height, data, x: -left * scale, y: -top * scale };
}

type SignPoint = (col: number, row: number, paint: Rgb) => Rgb;

/** For each face with a sign what color a point of the picture has there, over the paint. `corners` is where the faces are in the picture. */
function signsOn(faces: readonly Face[], corners: readonly (readonly Vec[])[], fine: number): (SignPoint | null)[] {
  // The faces are flat and nothing gets smaller with distance, so three corners say where all points are.
  const spots = faces.map(({ mark }, n) => {
    if (!mark) return null;
    const [a, b, c] = corners[n] as [Vec, Vec, Vec];
    const [p, q, r] = mark.at as [Flat, Flat, Flat];
    const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]];
    const area = bx * cy - cx * by;
    if (Math.abs(area) < 1e-6) return null;
    const along = (axis: 0 | 1): Flat => {
      const [second, third] = [q[axis] - p[axis], r[axis] - p[axis]];
      return [(second * cy - third * by) / area, (third * bx - second * cx) / area];
    };
    return { sign: mark.sign, middle: mark.middle, area: Math.abs(area), a, p, right: along(0), up: along(1) };
  });
  // The face in its middle decides for the whole sign how much of it can be seen, or its parts would not fit together.
  const seen = new Map<object, { readonly area: number; readonly layers: readonly SignLayer[] }>();
  for (const spot of spots) {
    if (!spot?.middle || spot.area <= (seen.get(spot.sign)?.area ?? 0)) continue;
    const { right: [a, b], up: [c, d] } = spot;
    // How far the sign changes for a step in the picture, in the direction where it is squeezed the most and in the one where it is the least
    const [sum, turn] = [(a * a + b * b + c * c + d * d) / 2, a * d - b * c];
    const steep = Math.sqrt(sum + Math.sqrt(Math.max(sum * sum - turn * turn, 0)));
    seen.set(spot.sign, { area: spot.area, layers: layersFor(spot.sign.layers, 2 / steep / fine, (2 * steep) / Math.abs(turn) / fine) });
  }
  return spots.map((spot) => {
    if (!spot) return null;
    const { sign, a, p, right, up } = spot;
    const layers = seen.get(sign)?.layers;
    if (!layers?.length) return null;
    // Signs have finer lines than anything else, so each point is mixed from nine.
    return (col, row, paint) => {
      let [red, green, blue] = [0, 0, 0];
      for (let i = 0; i < 9; i++) {
        const [x, y] = [col + ((i % 3) + 0.5) / 3 - a[0], row + (Math.floor(i / 3) + 0.5) / 3 - a[1]];
        const color = colorOf(layers, p[0] + x * right[0] + y * right[1], p[1] + x * up[0] + y * up[1]) ?? paint;
        red += color[0];
        green += color[1];
        blue += color[2];
      }
      return [red / 9, green / 9, blue / 9];
    };
  });
}

type Flat3 = readonly [number, number, number];

function boxOf(points: readonly Flat3[]): { x: number; y: number; width: number; height: number } {
  let [x, y, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [px, py] of points) {
    x = Math.min(x, px);
    y = Math.min(y, py);
    right = Math.max(right, px);
    bottom = Math.max(bottom, py);
  }
  return { x, y, width: right - x, height: bottom - y };
}

/** Dark lines where one part stands in front of another, and light ones along edges that catch the sun. */
function line({ width, height, depth, index }: Buffer, at: number, col: number, row: number, normal: Vec, faces: readonly Face[]): number {
  let bright = 1;
  for (const next of [col + 1 < width ? at + 1 : at, col > 0 ? at - 1 : at, row + 1 < height ? at + width : at, row > 0 ? at - width : at]) {
    const other = index[next]!;
    if (other === 0 || other === index[at]) continue;
    if (depth[next]! - depth[at]! > 0.16) return 0.5;
    if (next === at - width && normal[1] > 0.3 && dot(normal, faces[other - 1]!.normal) < 0.6 && depth[at]! >= depth[next]! - 0.02) bright = 1.22;
  }
  return bright;
}

/** Points outside the model, but no further from it than `reach`. */
function outline({ width, height, index }: Buffer, reach: number): Uint8Array {
  const found = new Uint8Array(width * height);
  const whole = Math.ceil(reach);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const at = row * width + col;
      if (index[at] === 0) continue;
      if (index[at - 1] && index[at + 1] && index[at - width] && index[at + width]) continue;
      for (let dy = -whole; dy <= whole; dy++) {
        for (let dx = -whole; dx <= whole; dx++) {
          if (dx * dx + dy * dy > reach * reach || row + dy < 0 || row + dy >= height || col + dx < 0 || col + dx >= width) continue;
          found[at + dy * width + dx] = 1;
        }
      }
    }
  }
  return found;
}
