import type { SignLayer } from '../../../data/look';
import { dot, rgb, type Flat, type Mesh, type Rgb, type Vec } from './mesh';

/*
 * Signs painted on a model. They are no parts of their own: each face knows where on the sign its corners lie, and the renderer asks
 * for the color of every point. So a sign bends with the wing, turns with the plane and is lit like the paint around it.
 */

/** The part of a sign that lies on one face. */
export interface Mark {
  /** The same for all faces under the sign. */
  readonly sign: { readonly layers: readonly SignLayer[] };
  /** For each corner of the face how far right and up it is on the sign, which reaches from -1 to 1. */
  readonly at: readonly Flat[];
  /** Whether the middle of the sign is here, or right beside it. */
  readonly middle: boolean;
}

export interface SignSpot {
  /** The middle of the sign. Only its place across the two directions counts. */
  readonly at: Vec;
  /** The ways to the right and up, for somebody who looks at it. */
  readonly right: Vec;
  readonly up: Vec;
  /** The side it is on. Faces that look elsewhere stay as they are. */
  readonly out: Vec;
  /** Half its width in meters. */
  readonly half: number;
}

/** Paints a sign on all faces of a model that lie under it. */
export function sign(mesh: Mesh, layers: readonly SignLayer[], { at, right, up, out, half }: SignSpot): Mesh {
  const place = (way: Vec) => (point: Vec): number => (dot(point, way) - dot(at, way)) / half;
  const [across, high] = [place(right), place(up)];
  const own = { layers };
  return mesh.map((face) => {
    if (dot(face.normal, out) < 0.4) return face;
    const corners = face.points.map((point): Flat => [across(point), high(point)]);
    const beyond = (edge: number): boolean =>
      [0, 1].some((axis) => corners.every((corner) => corner[axis]! <= -edge) || corners.every((corner) => corner[axis]! >= edge));
    return beyond(1) ? face : { ...face, mark: { sign: own, at: corners, middle: !beyond(0) } };
  });
}

/** From so many pixels on, where it looks narrowest, a sign can be made out. */
const LEAST: Readonly<Record<SignLayer['shape'], number>> = { disc: 3, square: 4, checks: 4.5, star: 4.5, cross: 4, saltire: 4.5 };
/**
 * The same for thin lines, and for crosses that lie so flat that they are less than SLANTED as high as wide. Smaller, those would be
 * smudges that could be any sign.
 */
const [SHARP, SLANTED] = [8, 0.37];

/** What is left of a sign that is so many pixels wide where it looks narrowest, and so many where it looks widest. */
export function layersFor(layers: readonly SignLayer[], narrow: number, wide = narrow): readonly SignLayer[] {
  if (layers.some(({ shape }) => narrow < LEAST[shape])) return [];
  if (narrow >= SHARP) return layers;
  const isFlat = narrow < wide * SLANTED && layers.some(({ shape }) => shape === 'cross' || shape === 'saltire');
  return isFlat ? [] : layers.filter(({ fine }) => !fine);
}

const FIVE = 0.382;

function covers({ shape, size, thick = 0, points = 5, inner = FIVE }: SignLayer, x: number, y: number): boolean {
  const [wide, high] = [Math.abs(x), Math.abs(y)];
  switch (shape) {
    case 'disc': return x * x + y * y <= size * size;
    case 'square': return wide <= size && high <= size;
    case 'checks': return wide <= size && high <= size && x * y < 0;
    // The arms end where the sign does, without a line across.
    case 'cross': return (wide <= thick && high <= size) || (high <= thick && wide <= size);
    case 'saltire': return wide <= size && high <= size && Math.abs(wide - high) <= thick * Math.SQRT2;
    case 'star': {
      const half = Math.PI / points;
      const angle = Math.abs((((Math.atan2(x, y) + half) % (2 * half)) + 2 * half) % (2 * half) - half);
      const away = Math.hypot(x, y);
      const [tipX, tipY] = [size * inner * Math.cos(half) - size, size * inner * Math.sin(half)];
      return tipX * away * Math.sin(angle) - tipY * (away * Math.cos(angle) - size) >= 0;
    }
    default: return false;
  }
}

const colors = new Map<string, Rgb>();
/** The color of a sign at a point, or null where the paint of the model shows. */
export function colorOf(layers: readonly SignLayer[], x: number, y: number): Rgb | null {
  const top = layers.findLast((layer) => covers(layer, x, y));
  if (!top) return null;
  let color = colors.get(top.color);
  if (!color) colors.set(top.color, color = rgb(top.color));
  return color;
}
