import type { Point } from '../../core/hex';

/* Where a name can be repeated over a very large country. Close up, one name over all of Russia has letters as large as the screen. */

export interface Room {
  /** Spots all over the land, on a grid. */
  readonly points: readonly Point[];
  /** From one spot to the next. */
  readonly step: number;
  readonly has: (at: Point) => boolean;
}

/** The land is cut into fields of this size in map units, with one name in each. At the zoom of the front, a field is about a third of a large screen. */
const FIELD = { x: 1300, y: 950 };
/** A field needs so much land of the country, as a share of it. */
const LEAST = 0.3;

/** The middle of a name of this size in each field where it lies on the land from end to end, as close to the middle of that land as it can be. */
export function spreadOver({ points, step, has }: Room, width: number, height: number): Point[] {
  const fields = new Map<string, Point[]>();
  for (const at of points) {
    const key = `${Math.floor(at.x / FIELD.x)} ${Math.floor(at.y / FIELD.y)}`;
    const field = fields.get(key);
    if (field) field.push(at);
    else fields.set(key, [at]);
  }
  /** Looks at the whole name and not only at its ends, because a sea may lie in between. */
  const fits = ({ x, y }: Point): boolean => {
    const parts = Math.max(Math.ceil(width / step), 8);
    for (let i = 0; i <= parts; i++) for (const up of [-0.5, 0, 0.5]) if (!has({ x: x + width * (i / parts - 0.5), y: y + up * height })) return false;
    return true;
  };
  const found: Point[] = [];
  for (const field of fields.values()) {
    if (field.length * step * step < LEAST * FIELD.x * FIELD.y) continue;
    const [mx, my] = [field.reduce((sum, { x }) => sum + x, 0) / field.length, field.reduce((sum, { y }) => sum + y, 0) / field.length];
    const far = ({ x, y }: Point): number => (x - mx) ** 2 + (y - my) ** 2;
    const spot = field.toSorted((a, b) => far(a) - far(b)).find(fits);
    // Two names close to each other would look like a mistake.
    if (spot && found.every(({ x, y }) => Math.abs(x - spot.x) > Math.max(width * 1.3, FIELD.x * 0.5) || Math.abs(y - spot.y) > FIELD.y * 0.5)) found.push(spot);
  }
  return found;
}
