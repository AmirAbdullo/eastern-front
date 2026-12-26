import type { Point } from '../core/hex';

/* Closed lines and what lies inside of them. Workers use this too, so it must not know the map or the page. */

interface Box extends Point {
  readonly width: number;
  readonly height: number;
}

/** The rectangle around several closed lines. */
export function boxAround(rings: readonly (readonly Point[])[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of rings) {
    for (const { x, y } of ring) {
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const boxes = new WeakMap<object, Box>();

/** The rectangle around some points. */
export function boundsOf(points: readonly Point[]): Box {
  let box = boxes.get(points);
  if (!box) boxes.set(points, (box = boxAround([points])));
  return box;
}

/** Whether a point is inside of closed lines. Inside of two of them is outside again. */
export function isInside(rings: readonly (readonly Point[])[], { x, y }: Point): boolean {
  let inside = false;
  for (const ring of rings) {
    const box = boundsOf(ring);
    if (y < box.y || y > box.y + box.height || x > box.x + box.width) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[i + 1] ?? ring[0]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}
