import { place, rgb, shade, type Mesh, type Move, type Paint, type Rgb, type Vec } from './mesh';

/** A unit ready to be drawn. Poses are steps while it moves; the first one is how it stands. */
export interface Model {
  readonly poses: readonly Mesh[];
  /** The same with fewer and larger parts, for pictures the size of a fingernail. */
  readonly small?: readonly Mesh[];
  readonly wreck: Mesh;
  /** Where the fire comes out. */
  readonly muzzles: readonly Vec[];
}

export const plain = (color: string): Paint => ({ color: rgb(color) });
export const tint = (paint: Paint, by: number): Paint => ({ ...paint, color: shade(paint.color, by) });

export const RUBBER = plain('#3a3833');
export const TRACK = plain('#4a463e');
export const STEEL = plain('#5b5d5a');
export const BLACK = plain('#2b2a27');
export const WOOD = plain('#7d5a36');
export const SKIN = plain('#d3a07a');
export const LEATHER = plain('#5a4632');
export const GLASS = plain('#a9c4cf');

const CHAR: Rgb = [48, 44, 40];
const RUST: Rgb = [84, 62, 48];

/** The same thing after a fire, which leaves nothing of its signs. */
export function burn(mesh: Mesh): Mesh {
  const cache = new Map<Paint, Paint>();
  const burnt = (paint: Paint): Paint => {
    const found = cache.get(paint);
    if (found) return found;
    const color = paint.color.map((part, i) => Math.round(part * 0.22 + CHAR[i]! * 0.78)) as unknown as Rgb;
    const result: Paint = { color, patches: RUST };
    cache.set(paint, result);
    return result;
  };
  return mesh.map(({ points, normal, paint }) => ({ points, normal, paint: burnt(paint) }));
}

/** Where a point of a part goes when the part is placed. */
export function movePoint(point: Vec, move: Move): Vec {
  return place([{ points: [point], normal: [0, 0, 1], paint: STEEL }], move)[0]!.points[0]!;
}
